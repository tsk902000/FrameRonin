import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Flex, Tabs, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { CharacterHandoff } from '../lib/characterHandoff'
import { DEFAULT_DIRECTION_OPTIONS, planPasses, type DirectionOptions } from '../lib/perfectDirections'
import {
  alignViews, DEFAULT_COMPLEX, requiredViews, viewSizeValid, VIEWS_LIMIT_BYTES,
  type AlignedViews, type ComplexSettings, type ComplexView,
} from '../lib/perfectDirectionsComplex'
import { fromDirectionRecord, type DirectionRecord, type DirectionResult } from '../lib/perfectDirectionsHistory'
import { readDirectionSource, reducedSize, type DirectionSource } from '../lib/perfectDirectionsSource'
import { drawRandomDescription } from '../lib/randomCharacter'
import { errorText, IMAGE_TYPES, loadCanvas } from '../lib/spriteCanvas'
import RandomCharacterDialog from './RandomCharacterDialog'
import { useCharacterDesigner } from './templateJobHooks'
import ComplexPanel from './perfectDirections/ComplexPanel'
import { fill, PERFECT_COPY } from './perfectDirections/copy'
import DirectionOptionsPanel from './perfectDirections/DirectionOptionsPanel'
import HistoryPanel from './perfectDirections/HistoryPanel'
import ResultPanel from './perfectDirections/ResultPanel'
import { useDirectionGeneration } from './perfectDirections/useDirectionGeneration'
import { useDirectionHistory } from './perfectDirections/useDirectionHistory'

interface PerfectDirectionsProps {
  onBack: () => void
  backLabel?: string
  initialReference?: File
  onFollowUp?: CharacterHandoff
}

function SourcePreview({ source, label }: { source: DirectionSource; label: string }) {
  return <img src={source.canvas.toDataURL('image/png')} alt={label}
    style={{ maxWidth: 160, maxHeight: 160, imageRendering: 'pixelated', objectFit: 'contain', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 12px 12px' }} />
}

/** Perfect Eight Directions: a 3×3 direction grid around the original, or the missing 45° views of existing sheets. */
export default function PerfectDirections({ onBack, backLabel, initialReference, onFollowUp }: PerfectDirectionsProps) {
  const { t, lang } = useLanguage()
  const copy = PERFECT_COPY[lang]
  const designer = useCharacterDesigner()
  const [complex, setComplex] = useState(false)
  const [source, setSource] = useState<DirectionSource | null>(null)
  const [options, setOptions] = useState<DirectionOptions>(DEFAULT_DIRECTION_OPTIONS)
  const [complexSettings, setComplexSettings] = useState<ComplexSettings>(DEFAULT_COMPLEX)
  const [views, setViews] = useState<Partial<Record<ComplexView, File>>>({})
  const [preview, setPreview] = useState<AlignedViews | null>(null)
  const [result, setResult] = useState<DirectionResult | null>(null)
  const [tab, setTab] = useState('result')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const history = useDirectionHistory(useCallback(kind => setNotice(PERFECT_COPY[lang][kind === 'read' ? 'historyReadFailed' : kind === 'delete' ? 'historyDeleteFailed' : 'historySaveFailed']), [lang]))
  const { save } = history
  const onResult = useCallback((next: DirectionResult) => {
    setResult(next)
    setTab('result')
    setError('')
    void save(next)
  }, [save])
  const { generateBasic, generateComplex } = useDirectionGeneration({ title: t('sequenceTurnaroundTitle'), lang, copy, onResult })

  const selectSource = useCallback(async (file: File) => {
    setBusy(true)
    setError('')
    try { setSource(await readDirectionSource(file)) } catch { setError(PERFECT_COPY[lang].readError) } finally { setBusy(false) }
  }, [lang])
  const initial = useRef(initialReference)
  useEffect(() => {
    if (initial.current) void selectSource(initial.current)
    initial.current = undefined
  }, [selectSource])

  async function uploadView(view: ComplexView, file: File) {
    setPreview(null)
    setError('')
    try {
      if (!IMAGE_TYPES.includes(file.type)) throw new Error(copy.readError)
      const canvas = await loadCanvas(file, VIEWS_LIMIT_BYTES, 512 * 512)
      const next = { ...views, [view]: file }
      const total = requiredViews(complexSettings.side).reduce((sum, key) => sum + (next[key]?.size ?? 0), 0)
      if (!viewSizeValid(canvas.width, canvas.height) || total > VIEWS_LIMIT_BYTES) throw new Error(copy.limits)
      setViews(next)
    } catch (cause) { setError(cause instanceof Error && cause.message === copy.limits ? copy.limits : copy.readError) }
  }

  async function alignment(): Promise<AlignedViews> {
    const needed = requiredViews(complexSettings.side)
    const canvases = Object.fromEntries(await Promise.all(needed.map(async view => [view, await loadCanvas(views[view]!)] as const)))
    return alignViews(canvases, complexSettings)
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }

  function generate() {
    void run(async () => {
      if (complex) {
        const aligned = preview ?? await alignment()
        setPreview(aligned)
        await generateComplex(aligned, complexSettings, options)
        return
      }
      let next = options
      if (options.finishedStyle && options.randomEachDraw) {
        next = { ...options, characterPrompt: drawRandomDescription(designer.design, lang) }
        setOptions(next)
      }
      await generateBasic(next, source)
    })
  }

  const passes = planPasses(options.count, !options.finishedStyle && !!source?.wide, options.finishedStyle)
  const canGenerate = complex ? !!preview && complexSettings.targets.length > 0 : !!source || options.finishedStyle
  const generateLabel = complex || options.finishedStyle ? copy.generateFinished : passes.length > 1 ? copy.generateWide : copy.generate
  const reduced = source?.oversized ? reducedSize(source.canvas.width, source.canvas.height) : null

  const sourceCard = <Card size="small" title={!complex && options.finishedStyle ? copy.appearance : copy.upload}>
    {complex ? <ComplexPanel lang={lang} copy={copy} settings={complexSettings} disabled={busy} views={views} preview={preview}
      onSettings={next => { setComplexSettings(next); setPreview(null) }} onUpload={(view, file) => void uploadView(view, file)}
      onPreview={() => void run(async () => setPreview(await alignment()))} /> : <Flex vertical gap={8} align="start">
      <Button icon={<PictureOutlined />} disabled={busy} onClick={() => fileInput.current?.click()}>{copy.choose}</Button>
      <input ref={fileInput} type="file" hidden aria-label={copy.choose} accept={IMAGE_TYPES.join(',')} onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void selectSource(file)
      }} />
      {!options.finishedStyle && <Typography.Text type="danger">{copy.uploadHint}</Typography.Text>}
      {source && <>
        <SourcePreview source={source} label={copy.upload} />
        <Typography.Text style={{ overflowWrap: 'anywhere' }}>{source.name}</Typography.Text>
        {source.opaque && <Alert type="warning" showIcon title={copy.cutoutWarning} />}
        {reduced && <Alert type="info" showIcon title={fill(copy.scaledNotice, reduced)} />}
        {source.wide && !options.finishedStyle && <Alert type="info" showIcon title={copy.wideNotice} />}
        <Button size="small" disabled={busy} onClick={() => setSource(null)}>{copy.remove}</Button>
      </>}
    </Flex>}
  </Card>

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={4} style={{ marginTop: 0 }}>{t('sequenceTurnaroundTitle')}</Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
    <Checkbox checked={complex} disabled={busy} onChange={event => { setComplex(event.target.checked); setError('') }}>{copy.complexMode}</Checkbox>
    <Flex gap={20} wrap="wrap" align="start" style={{ marginTop: 12 }}>
      <Flex vertical gap={16} style={{ flex: '1 1 320px', maxWidth: 560 }}>
        {sourceCard}
        <Card size="small" title={copy.settings}>
          <Flex vertical gap={12}>
            <DirectionOptionsPanel value={options} onChange={next => { setOptions(next); if (complex) setPreview(null) }} copy={copy}
              disabled={busy} complexMode={complex} onOpenRandom={() => designer.setOpen(true)} />
            <Button type="primary" block disabled={busy || !canGenerate} onClick={generate}>{generateLabel}</Button>
          </Flex>
        </Card>
        {error && <Alert type="error" showIcon title={error} />}
        {notice && <Alert type="warning" showIcon title={notice} closable={{ onClose: () => setNotice('') }} />}
      </Flex>
      <Card size="small" style={{ flex: '1 1 360px', minWidth: 0 }}>
        <Tabs activeKey={tab} onChange={setTab} items={[
          { key: 'result', label: copy.tabResult, children: result
            ? <ResultPanel key={result.id} lang={lang} copy={copy} result={result} busy={busy} onFollowUp={onFollowUp} />
            : <Typography.Text type="secondary">{!complex && options.finishedStyle ? copy.emptyFinished : copy.empty}</Typography.Text> },
          { key: 'history', label: copy.tabHistory, children: <HistoryPanel copy={copy} records={history.records} loading={history.loading} disabled={busy}
            onView={record => void run(async () => { setResult(await fromDirectionRecord(record)); setTab('result') })}
            onDelete={(record: DirectionRecord) => void history.remove(record).then(ok => {
              if (ok && result?.id === record.id) setResult(null)
            })} /> },
        ]} />
      </Card>
    </Flex>
    <RandomCharacterDialog open={designer.open} design={designer.design} onDesignChange={designer.changeDesign}
      onApply={(text, mode) => setOptions(current => ({ ...current, characterPrompt: mode === 'replace' ? text : [current.characterPrompt.trim(), text].filter(Boolean).join('; ') }))}
      onClose={() => designer.setOpen(false)} autoFill={designer.autoFill} onAutoFillChange={designer.setAutoFill} />
  </Card>
}
