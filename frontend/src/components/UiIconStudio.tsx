import { useState, type ReactNode } from 'react'
import { Button } from 'antd'
import { AppstoreOutlined, ArrowLeftOutlined, ScissorOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { describeUiIconError, uiIconCopy, uiIconPresets, type UiIconCopy } from '../i18n/uiIconStudio'
import { useActionLock } from '../hooks/useActionLock'
import { useUiIconDrafts } from '../hooks/useUiIconDrafts'
import { useUiIconJobs } from '../hooks/useUiIconJobs'
import { useUiIconResultActions } from '../hooks/useUiIconResultActions'
import { useUiIconRunner } from '../hooks/useUiIconRunner'
import type { UiIconMode } from '../lib/uiIconStudio'
import UiIconEditor from './UiIconEditor'
import UiIconResults from './UiIconResults'
import UiIconRunPanel from './UiIconRunPanel'
import './UiIconStudio.css'

interface UiIconTabsProps {
  copy: UiIconCopy
  mode: UiIconMode
  disabled: boolean
  onSelect: (mode: UiIconMode) => void
}

function UiIconTabs({ copy, mode, disabled, onSelect }: UiIconTabsProps) {
  const tabs: { key: UiIconMode; icon: ReactNode; title: string; hint: string }[] = [
    { key: 'extract', icon: <ScissorOutlined aria-hidden="true" />, title: copy.extractTab, hint: copy.extractTabHint },
    { key: 'icon', icon: <AppstoreOutlined aria-hidden="true" />, title: copy.iconTab, hint: copy.iconTabHint },
  ]
  return <div className="ui-icon-tabs" role="tablist" aria-label={copy.tablist}>
    {tabs.map(tab => <button key={tab.key} id={`ui-icon-${tab.key}-tab`} type="button" role="tab" className="ui-icon-tab"
      aria-selected={mode === tab.key} aria-controls="ui-icon-workspace" disabled={disabled} onClick={() => onSelect(tab.key)}>
      {tab.icon}<span><strong>{tab.title}</strong><small>{tab.hint}</small></span>
    </button>)}
  </div>
}

interface UiIconStudioProps {
  onBack: () => void
}

export default function UiIconStudio({ onBack }: UiIconStudioProps) {
  const { lang, t } = useLanguage()
  const copy = uiIconCopy[lang]
  const describe = (error: unknown) => describeUiIconError(copy, error)
  const [mode, setMode] = useState<UiIconMode>('extract')
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const lock = useActionLock()
  const jobs = useUiIconJobs(describe)
  const drafts = useUiIconDrafts({ mode, lock, describe, setError })
  const runner = useUiIconRunner({ mode, draft: drafts.draft, jobs, lock, dialogTitle: copy.title, describe, setError, select: setSelectedId })
  const results = useUiIconResultActions({ jobs, lock, copy, describe })
  const modeJobs = jobs.jobs.filter(job => job.mode === mode)
  const job = modeJobs.find(item => item.id === selectedId) ?? modeJobs[0]
  const busy = runner.working || drafts.reading || results.matting
  const ready = !!drafts.draft.prompt.trim() && (mode === 'icon' || !!drafts.draft.reference)

  function switchMode(next: UiIconMode) {
    if (busy) return
    setMode(next)
    setSelectedId('')
    setError('')
  }

  return <main className="ui-icon-studio">
    <header className="ui-icon-header">
      <div>
        <h2>{copy.title} <span className="ui-icon-note">{copy.debugNote}</span></h2>
        <p>{copy.subtitle}</p>
      </div>
      <Button icon={<ArrowLeftOutlined />} onClick={onBack} disabled={runner.working}>{t('backToHome')}</Button>
    </header>
    <UiIconTabs copy={copy} mode={mode} disabled={busy} onSelect={switchMode} />
    <div className="ui-icon-layout" id="ui-icon-workspace" role="tabpanel" aria-labelledby={`ui-icon-${mode}-tab`}>
      <div className="ui-icon-column">
        <UiIconEditor mode={mode} draft={drafts.draft} copy={copy} presets={uiIconPresets[lang][mode]} disabled={busy} reading={drafts.reading}
          onReference={file => void drafts.pickReference(file)} onRemoveReference={drafts.removeReference} onChange={drafts.update} />
        <UiIconRunPanel copy={copy} mode={mode} ready={ready} generating={runner.generating} disabled={busy}
          error={error} onGenerate={() => void runner.generate()} onOpenDialog={runner.openDialog} />
      </div>
      <UiIconResults mode={mode} copy={copy} jobs={modeJobs} job={job} busy={busy} matting={results.matting}
        onSelect={setSelectedId} onReread={item => void runner.reread(item)}
        onMatte={(item, kind, tolerance) => void results.matte(item, kind, tolerance)}
        onRestore={jobs.restore} onDownload={results.download} onStash={results.stash} />
    </div>
  </main>
}
