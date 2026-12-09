import { useRef } from 'react'
import { Button, Tag, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import type { StudioSettings } from '../../lib/assetStudio/settings'
import type { StudioKind } from '../../lib/assetStudio/types'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { downloadBlob } from '../../lib/imageFileInput'
import { errorText } from '../../lib/spriteCanvas'
import { useFileUrl } from '../mapStitch/useFileUrl'
import { batchReferences, type AssetBatch, type AssetBatchState } from './assetStudioRun'

interface Props {
  kind: StudioKind
  entry: AssetBatch
  state?: AssetBatchState
  settings: StudioSettings
  disabled: boolean
  onGenerate: () => void
  onImport: (file: File) => void
}

/** The cleaned frames of a finished sheet, and the generated image it came from. */
function BatchPreview({ file, raw, title, dark }: { file: File; raw?: File; title: string; dark: boolean }) {
  const { lang } = useLanguage()
  const shared = CUSTOM_COPY[lang]
  const url = useFileUrl(file)
  return <div className={`ca-job-preview as-preview${dark ? ' as-on-dark' : ''}`}>
    {url && <img src={url} alt={fill(shared.batchFrames, { title })} />}
    {raw && <Button size="small" type="link" onClick={() => downloadBlob(raw, raw.name)}>{shared.originalImage}</Button>}
  </div>
}

/** One generated sheet: its state, the ways to fill it (generate or import) and what its clean-up found. */
export default function AssetStudioBatch({ kind, entry, state, settings, disabled, onGenerate, onImport }: Props) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const input = useRef<HTMLInputElement>(null)
  const { plan } = entry
  const status = state?.status ?? 'pending'
  const title = fill(shared.jobSummary, { index: entry.index + 1, rows: plan.lines, columns: plan.columns })
  const importLabel = fill(shared.importPng, { index: entry.index + 1 })
  const missing = [...new Set(state?.report?.missing.map(cell => plan.rows[cell.row]!.names[lang]))]
  const full = { flexBasis: '100%' }
  const downloadGuide = () => batchReferences(kind, plan, { ...settings, guide: true })
    .then(([guide]) => { if (guide) downloadBlob(guide, guide.name) }, error => void message.error(errorText(error)))
  return <div className="ca-job" data-status={status} data-job={entry.index + 1}>
    <Typography.Text strong>{title}</Typography.Text>
    <Tag>{shared[status]}</Tag>
    {kind === 'effect' && <Tag color={plan.screen === 'black' ? 'default' : 'purple'}>{plan.screen === 'black' ? copy.blackScreen : copy.colourScreen}</Tag>}
    <Typography.Text type="secondary" style={full}>{plan.rows.map(row => row.names[lang] + (row.frames > 1 ? ` ×${row.frames}` : '')).join(' · ')}</Typography.Text>
    <Button size="small" type="primary" disabled={disabled || status === 'running'} onClick={onGenerate}>{shared.generateJob}</Button>
    <Button size="small" disabled={status === 'running'} onClick={() => input.current?.click()}>{importLabel}</Button>
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={importLabel} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) onImport(file)
    }} />
    <Button size="small" type="link" onClick={() => void downloadGuide()}>{copy.guideLink}</Button>
    {state?.error && <Typography.Text type="danger" style={full} role="alert">{(state.errorCode && copy.errors[state.errorCode]) ?? state.error}</Typography.Text>}
    {state?.report?.aspect && <Typography.Text type="warning" style={full}>{shared.aspect}</Typography.Text>}
    {state?.report?.screen && <Typography.Text type="warning" style={full}>{copy.screenWarning}</Typography.Text>}
    {!!missing.length && <Typography.Text type="warning" style={full} data-batch-missing>{fill(copy.missing, { list: missing.join(' · ') })}</Typography.Text>}
    {/* Glow shows on a dark backdrop; dark effects and sprites show on the light one. */}
    {status === 'done' && state?.file && <BatchPreview file={state.file} raw={state.raw} title={title} dark={kind === 'effect' && plan.screen === 'black'} />}
  </div>
}
