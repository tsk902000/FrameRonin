import { useEffect, useRef, useState, type ReactNode } from 'react'
import { App, Button } from 'antd'
import { AppstoreOutlined, ArrowLeftOutlined, ScissorOutlined } from '@ant-design/icons'
import { generateAgentImage } from '../api'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { describeUiIconError, uiIconCopy, uiIconPresets } from '../i18n/uiIconStudio'
import { useImageStash } from '../stash/context'
import { useUiIconJobs, type UiIconJob, type UiIconMatte } from '../hooks/useUiIconJobs'
import { readReference } from '../lib/uiIconAlpha'
import { buildUiIconPrompt, emptyUiIconDraft, uiIconFilename, type UiIconDraft, type UiIconMode } from '../lib/uiIconStudio'
import UiIconEditor, { type UiIconDraftUpdate } from './UiIconEditor'
import UiIconResults from './UiIconResults'
import UiIconRunPanel from './UiIconRunPanel'
import './UiIconStudio.css'

type Drafts = Record<UiIconMode, UiIconDraft>

export default function UiIconStudio({ onBack }: { onBack: () => void }) {
  const { lang, t } = useLanguage()
  const copy = uiIconCopy[lang]
  const describe = (error: unknown) => describeUiIconError(copy, error)
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const { openGenerator } = useAgentImageGenerator()
  const { provider, connection } = useAgentImageSession()
  const jobs = useUiIconJobs(describe)
  const [mode, setMode] = useState<UiIconMode>('extract')
  const [drafts, setDrafts] = useState<Drafts>(() => ({ extract: emptyUiIconDraft(), icon: emptyUiIconDraft() }))
  const [selectedId, setSelectedId] = useState('')
  const [generating, setGenerating] = useState(false)
  const [reading, setReading] = useState(false)
  const [matting, setMatting] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const request = useRef<AbortController | null>(null)
  const referenceUrls = useRef(new Set<string>())
  const draft = drafts[mode]
  const modeJobs = jobs.jobs.filter(job => job.mode === mode)
  const job = modeJobs.find(item => item.id === selectedId) ?? modeJobs[0]
  const working = generating || jobs.jobs.some(item => item.status === 'generating' || item.status === 'loading')
  const busy = working || reading || matting
  const ready = !!draft.prompt.trim() && (mode === 'icon' || !!draft.reference)

  useEffect(() => {
    const owned = referenceUrls.current
    return () => {
      request.current?.abort()
      owned.forEach(url => URL.revokeObjectURL(url))
      owned.clear()
    }
  }, [])

  useEffect(() => {
    if (!working) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [working])

  function update(target: UiIconMode, change: Partial<UiIconDraft>) {
    setDrafts(all => ({ ...all, [target]: { ...all[target], ...change } }))
    setError('')
  }

  function dropReference(url: string | undefined) {
    if (!url) return
    URL.revokeObjectURL(url)
    referenceUrls.current.delete(url)
  }

  async function pickReference(file: File) {
    if (lock.current) return
    lock.current = true
    const target = mode
    const previous = drafts[target].reference?.url
    setReading(true)
    setError('')
    try {
      const reference = await readReference(file)
      const url = URL.createObjectURL(file)
      referenceUrls.current.add(url)
      update(target, { reference: { ...reference, url } })
      dropReference(previous)
    } catch (reason) {
      setError(describe(reason))
    } finally {
      lock.current = false
      setReading(false)
    }
  }

  function removeReference() {
    dropReference(draft.reference?.url)
    update(mode, { reference: null })
  }

  function promptOrReport(): string | null {
    try {
      return buildUiIconPrompt({ mode, description: draft.prompt, hasReference: !!draft.reference,
        aspectRatio: draft.aspectRatio, quality: draft.quality })
    } catch (reason) {
      setError(describe(reason))
      return null
    }
  }

  async function generate() {
    if (lock.current) return
    const prompt = promptOrReport()
    if (!prompt) return
    lock.current = true
    const controller = new AbortController()
    request.current = controller
    setGenerating(true)
    setError('')
    const id = jobs.start(mode, draft.prompt.trim(), 'generating')
    setSelectedId(id)
    try {
      const references = draft.reference ? [draft.reference.file] : undefined
      const raw = await generateAgentImage(provider, prompt, connection.token.trim(), controller.signal, references)
      await jobs.load(id, raw)
    } catch (reason) {
      if (!controller.signal.aborted) jobs.fail(id, reason)
    } finally {
      lock.current = false
      request.current = null
      setGenerating(false)
    }
  }

  function openDialog() {
    const prompt = promptOrReport()
    if (!prompt) return
    const target = mode, text = draft.prompt.trim()
    openGenerator({
      title: copy.title, initialPrompt: prompt,
      referenceImages: draft.reference ? [draft.reference.file] : undefined,
      onUseImage: async file => {
        const id = jobs.start(target, text, 'loading')
        setSelectedId(id)
        await jobs.load(id, file)
        return true
      },
    })
  }

  async function reread(item: UiIconJob) {
    if (lock.current || !item.raw) return
    lock.current = true
    setGenerating(true)
    try { await jobs.load(item.id, item.raw) } finally {
      lock.current = false
      setGenerating(false)
    }
  }

  async function matte(item: UiIconJob, kind: UiIconMatte, tolerance: number) {
    if (lock.current) return
    lock.current = true
    setMatting(true)
    try { await jobs.matte(item, kind, tolerance) } catch (reason) {
      void message.error(describe(reason))
    } finally {
      lock.current = false
      setMatting(false)
    }
  }

  function download(item: UiIconJob) {
    if (!item.image) return
    const link = document.createElement('a')
    link.href = item.image.url
    link.download = uiIconFilename(item.mode, item.id, 'download')
    link.click()
  }

  function stash(item: UiIconJob) {
    if (!item.image) return
    addImage(URL.createObjectURL(item.image.blob), uiIconFilename(item.mode, item.id, 'stash'))
    void message.success(copy.stashed)
  }

  function switchMode(next: UiIconMode) {
    if (busy) return
    setMode(next)
    setSelectedId('')
    setError('')
  }

  const tabs: { key: UiIconMode; icon: ReactNode; title: string; hint: string }[] = [
    { key: 'extract', icon: <ScissorOutlined aria-hidden="true" />, title: copy.extractTab, hint: copy.extractTabHint },
    { key: 'icon', icon: <AppstoreOutlined aria-hidden="true" />, title: copy.iconTab, hint: copy.iconTabHint },
  ]
  return <main className="ui-icon-studio">
    <header className="ui-icon-header">
      <div>
        <h2>{copy.title} <span className="ui-icon-note">{copy.debugNote}</span></h2>
        <p>{copy.subtitle}</p>
      </div>
      <Button icon={<ArrowLeftOutlined />} onClick={onBack} disabled={working}>{t('backToHome')}</Button>
    </header>
    <div className="ui-icon-tabs" role="tablist" aria-label={copy.tablist}>
      {tabs.map(tab => <button key={tab.key} id={`ui-icon-${tab.key}-tab`} type="button" role="tab" className="ui-icon-tab"
        aria-selected={mode === tab.key} aria-controls="ui-icon-workspace" disabled={busy} onClick={() => switchMode(tab.key)}>
        {tab.icon}<span><strong>{tab.title}</strong><small>{tab.hint}</small></span>
      </button>)}
    </div>
    <div className="ui-icon-layout" id="ui-icon-workspace" role="tabpanel" aria-labelledby={`ui-icon-${mode}-tab`}>
      <div className="ui-icon-column">
        <UiIconEditor mode={mode} draft={draft} copy={copy} presets={uiIconPresets[lang][mode]} disabled={busy} reading={reading}
          onReference={file => void pickReference(file)} onRemoveReference={removeReference}
          onChange={(change: UiIconDraftUpdate) => update(mode, change)} />
        <UiIconRunPanel copy={copy} mode={mode} ready={ready} generating={generating} disabled={reading || matting || working}
          error={error} onGenerate={() => void generate()} onOpenDialog={openDialog} />
      </div>
      <UiIconResults mode={mode} copy={copy} jobs={modeJobs} job={job} busy={busy} matting={matting}
        onSelect={setSelectedId} onReread={item => void reread(item)} onMatte={(item, kind, tolerance) => void matte(item, kind, tolerance)}
        onRestore={jobs.restore} onDownload={download} onStash={stash} />
    </div>
  </main>
}
