import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, App, Button, Card, Flex, Tag, Typography } from 'antd'
import { DownloadOutlined, PlusOutlined } from '@ant-design/icons'
import type { TemplateHistoryAsset, TemplateHistoryEntry } from '../agentImage/templateHistory'
import { useLanguage } from '../i18n/context'
import type { ApiTemplate } from '../lib/templateCatalog'
import { TEMPLATE_PROCESSORS, processorInputCount } from '../lib/templateWorkflows'
import { useImageStash } from '../stash/context'
import { templateText, type TemplateText } from './templateUiText'

export interface TemplateResult {
  entry: TemplateHistoryEntry
  status: 'idle' | 'processing' | 'done' | 'error'
  error?: string
  saved: 'pending' | 'saved' | 'failed'
}

interface TemplateResultListProps {
  template: ApiTemplate
  results: readonly TemplateResult[]
  /** `partnerId` is the result whose sheet feeds image 2 of a two-sheet preset; omitted, this sheet fills both. */
  onProcess: (id: string, processorId: string, partnerId?: string) => void
  onRetrySave: (id: string) => void
  /** Template-specific actions on each result card, e.g. 续战八 on a One Image Pro sheet. */
  extra?: (result: TemplateResult) => ReactNode
}

interface ResultChoice {
  id: string
  number: number
}

function AssetView({ asset, label, text, size }: { asset: TemplateHistoryAsset; label: string; text: TemplateText; size: number }) {
  const { t } = useLanguage()
  const { addImage } = useImageStash()
  const { message } = App.useApp()
  const image = useRef<HTMLImageElement>(null)
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(asset.blob)
    if (image.current) image.current.src = url
    if (link.current) link.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [asset.blob])
  return (
    <Flex vertical gap={4} align="start" data-template-asset={label}>
      <Typography.Text type="secondary">{label}</Typography.Text>
      <img ref={image} alt={`${label}: ${asset.name}`} style={{ maxWidth: size, maxHeight: size, objectFit: 'contain', imageRendering: 'pixelated', background: 'repeating-conic-gradient(#e8e8e8 0 25%, #fff 0 50%) 0 0 / 16px 16px' }} />
      <Flex gap={6} wrap>
        <a ref={link} download={asset.name}><DownloadOutlined aria-hidden="true" /> {text.download} {asset.name}</a>
        <Button size="small" icon={<PlusOutlined />} onClick={() => {
          addImage(URL.createObjectURL(asset.blob), asset.name)
          void message.success(t('agentImageStashed'))
        }}>{t('agentImageStash')}</Button>
      </Flex>
    </Flex>
  )
}

/** Number of sheets the chosen preset reads; 1 until its definition has loaded. */
function useProcessorInputCount(processorId: string): number {
  const [known, setKnown] = useState<{ id: string; count: number }>()
  useEffect(() => {
    if (!processorId) return
    const controller = new AbortController()
    processorInputCount(processorId, controller.signal).then(
      count => { if (!controller.signal.aborted) setKnown({ id: processorId, count }) },
      // A preset that cannot be loaded reports its error when processing runs.
      () => { if (!controller.signal.aborted) setKnown({ id: processorId, count: 1 }) },
    )
    return () => controller.abort()
  }, [processorId])
  return known?.id === processorId ? known.count : 1
}

function SecondSheetField({ value, onChange, choices, disabled, text }: {
  value: string; onChange: (id: string) => void; choices: readonly ResultChoice[]; disabled: boolean; text: TemplateText
}) {
  return (
    <Flex vertical gap={4}>
      <label>{text.secondSheet} <select value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
        <option value="">{text.sameSheet}</option>
        {choices.map(choice => <option key={choice.id} value={choice.id}>#{choice.number}</option>)}
      </select></label>
      {!value && <Typography.Text type="warning">{text.sameSheetWarning}</Typography.Text>}
    </Flex>
  )
}

function ProcessControls({ result, template, others, onProcess, text }: {
  result: TemplateResult; template: ApiTemplate; others: readonly ResultChoice[]; onProcess: TemplateResultListProps['onProcess']; text: TemplateText
}) {
  const { lang, t } = useLanguage()
  const [processorId, setProcessorId] = useState(result.entry.processorId ?? template.workflow?.presetId ?? '')
  const [partnerId, setPartnerId] = useState('')
  const sheets = useProcessorInputCount(processorId)
  const partner = sheets > 1 && others.some(other => other.id === partnerId) ? partnerId : ''
  const busy = result.status === 'processing'
  return (
    <Flex vertical gap={6}>
      <Flex gap={8} wrap align="center">
        <label>{text.processWith} <select value={processorId} disabled={busy} onChange={e => setProcessorId(e.target.value)}>
          {!template.workflow && <option value="">—</option>}
          {TEMPLATE_PROCESSORS.map(processor => <option key={processor.id} value={processor.id}>{processor.label(lang, t)}</option>)}
        </select></label>
        <Button type={result.entry.processed.length ? 'default' : 'primary'} loading={busy} disabled={!processorId}
          onClick={() => onProcess(result.entry.id, processorId, partner || undefined)}>
          {result.entry.processed.length ? text.rerun : text.oneClick}
        </Button>
        {busy && <Typography.Text type="secondary" role="status">{text.processing}</Typography.Text>}
      </Flex>
      {sheets > 1 && <SecondSheetField value={partner} onChange={setPartnerId} choices={others} disabled={busy} text={text} />}
    </Flex>
  )
}

function ResultCard({ result, number, others, template, onProcess, onRetrySave, extra, text }: Omit<TemplateResultListProps, 'results'> & {
  result: TemplateResult; number: number; others: readonly ResultChoice[]; text: TemplateText
}) {
  const { lang } = useLanguage()
  const { entry } = result
  const processed = entry.processed
  const workflow = template.workflow
  const hideOriginal = Boolean(workflow?.hideGenerated && processed.length)
  const processedFirst = Boolean(workflow?.returnProcessed && processed.length)
  const original = !hideOriginal && <AssetView asset={entry.original} label={text.original} text={text} size={processedFirst ? 128 : 240} />
  const outputs = processed.map(asset => <AssetView key={asset.name} asset={asset} label={text.processed} text={text} size={240} />)
  return (
    <Card size="small" data-template-result={number} title={<Flex gap={8} align="center">
      <span>#{number}</span>
      <Typography.Text type="secondary">{new Date(entry.createdAt).toLocaleTimeString(lang)}</Typography.Text>
      {entry.provider === 'import' && <Tag>import</Tag>}
      {entry.provider === 'publisher-template' && <Tag>FrameRonin</Tag>}
    </Flex>}>
      <Flex vertical gap={10}>
        {entry.description && entry.settings.randomEachDraw && <Typography.Text type="secondary">{text.drawCharacter}: {entry.description}</Typography.Text>}
        <Flex gap={16} wrap align="start">{processedFirst ? <>{outputs}{original}</> : <>{original}{outputs}</>}</Flex>
        <ProcessControls result={result} template={template} others={others} onProcess={onProcess} text={text} />
        {extra?.(result)}
        {result.status === 'error' && <Alert type="error" showIcon title={text.processFailed + (result.error ?? '')} />}
        {result.saved === 'failed' && <Flex gap={8} align="center">
          <Typography.Text type="warning" role="alert">{text.saveFailed}</Typography.Text>
          <Button size="small" onClick={() => onRetrySave(entry.id)}>{text.retrySave}</Button>
        </Flex>}
      </Flex>
    </Card>
  )
}

export default function TemplateResultList({ template, results, onProcess, onRetrySave, extra }: TemplateResultListProps) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  if (!results.length) return null
  const choices: ResultChoice[] = results.map((result, index) => ({ id: result.entry.id, number: index + 1 }))
  return (
    <section aria-label={text.results} style={{ marginTop: 16 }}>
      <Typography.Title level={5}>{text.results}</Typography.Title>
      <Flex vertical gap={12}>
        {results.map((result, index) => <ResultCard key={result.entry.id} result={result} number={index + 1} template={template}
          others={choices.filter(choice => choice.id !== result.entry.id)} onProcess={onProcess} onRetrySave={onRetrySave} extra={extra} text={text} />)}
      </Flex>
    </section>
  )
}
