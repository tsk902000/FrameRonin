import { useState } from 'react'
import { Alert, Button, Flex, InputNumber, Segmented, Spin } from 'antd'
import { DownloadOutlined, PictureOutlined, PlusOutlined, ReloadOutlined, ScissorOutlined, UndoOutlined } from '@ant-design/icons'
import type { UiIconCopy } from '../i18n/uiIconStudio'
import type { UiIconJob, UiIconMatte } from '../hooks/useUiIconJobs'
import { DEFAULT_MATTE_TOLERANCE } from '../lib/uiIconAlpha'
import { localMatteAvailable } from '../lib/localMatte'
import type { UiIconMode } from '../lib/uiIconStudio'

type Backdrop = 'checker' | 'dark' | 'light'
const PIXEL_PREVIEW_MAX = 160
const PIXEL_PREVIEW_SCALE = 3

interface UiIconResultsProps {
  mode: UiIconMode
  copy: UiIconCopy
  jobs: readonly UiIconJob[]
  job: UiIconJob | undefined
  busy: boolean
  matting: boolean
  onSelect: (id: string) => void
  onReread: (job: UiIconJob) => void
  onMatte: (job: UiIconJob, kind: UiIconMatte, tolerance: number) => void
  onRestore: (job: UiIconJob) => void
  onDownload: (job: UiIconJob) => void
  onStash: (job: UiIconJob) => void
}

function EmptyGlyph() {
  return <svg width="76" height="76" viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
    <rect x="4" y="6" width="14" height="14" fill="currentColor" opacity=".14" />
    <path d="M3 5h2v2H3zm4 0h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2zM3 9h2v2H3zm0 4h2v2H3zm0 4h2v2H3zm14 0h2v2h-2zM7 19h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2zM17 13h2v2h-2z" fill="currentColor" />
    <path d="M8 10h6v6H8z" fill="currentColor" opacity=".55" />
    <path d="M19 1h2v3h3v2h-3v3h-2V6h-3V4h3z" fill="#b55233" />
  </svg>
}

function StageContent({ mode, copy, job, busy, onReread }: Pick<UiIconResultsProps, 'mode' | 'copy' | 'job' | 'busy' | 'onReread'>) {
  const image = job?.image
  if (image) {
    const small = image.width <= PIXEL_PREVIEW_MAX && image.height <= PIXEL_PREVIEW_MAX
    return <img src={image.url} alt={job.mode === 'extract' ? copy.resultExtract : copy.resultIcon}
      className={small ? 'is-pixel' : undefined} style={small ? { width: image.width * PIXEL_PREVIEW_SCALE } : undefined} />
  }
  if (job?.status === 'generating' || job?.status === 'loading') {
    return <div className="ui-icon-empty"><Spin size="large" />
      <h3>{job.status === 'generating' ? copy.generatingTitle : copy.loadingTitle}</h3><p>{copy.waitHint}</p></div>
  }
  if (job?.status === 'error') {
    return <div className="ui-icon-empty" role="alert"><PictureOutlined style={{ fontSize: 32 }} aria-hidden="true" />
      <h3>{job.raw ? copy.errorGenerated : copy.errorUnfinished}</h3><p>{job.error}</p>
      {job.raw && <><Button icon={<ReloadOutlined />} disabled={busy} onClick={() => onReread(job)}>{copy.reread}</Button>
        <small>{copy.rereadHint}</small></>}
    </div>
  }
  const extract = mode === 'extract'
  return <div className="ui-icon-empty"><EmptyGlyph />
    <h3>{extract ? copy.emptyExtractTitle : copy.emptyIconTitle}</h3><p>{extract ? copy.emptyExtractText : copy.emptyIconText}</p></div>
}

function MatteTools({ copy, job, busy, matting, onMatte, onRestore }: Pick<UiIconResultsProps, 'copy' | 'busy' | 'matting' | 'onMatte' | 'onRestore'> & { job: UiIconJob }) {
  const [tolerance, setTolerance] = useState(DEFAULT_MATTE_TOLERANCE)
  if (job.matte) {
    return <Alert showIcon type="info" title={job.matte === 'corners' ? copy.mattedCorners : copy.mattedAi}
      action={<Button size="small" icon={<UndoOutlined />} disabled={busy || matting} onClick={() => onRestore(job)}>{copy.restore}</Button>} />
  }
  if (!job.image || job.image.hasTransparency) return null
  return <Alert showIcon type="warning" title={copy.opaqueTitle} description={<>
    <p style={{ margin: '0 0 8px' }}>{copy.opaqueText}</p>
    <div className="ui-icon-matte">
      <label>{copy.tolerance} <InputNumber aria-label={copy.tolerance} size="small" min={0} max={255} precision={0}
        value={tolerance} disabled={matting} onChange={value => setTolerance(typeof value === 'number' ? value : DEFAULT_MATTE_TOLERANCE)} /></label>
      <Button size="small" type="primary" icon={<ScissorOutlined />} loading={matting} disabled={busy}
        onClick={() => onMatte(job, 'corners', tolerance)}>{copy.matteCorners}</Button>
      {localMatteAvailable() && <Button size="small" disabled={busy || matting} onClick={() => onMatte(job, 'ai', tolerance)}>{copy.matteAi}</Button>}
    </div>
  </>} />
}

function History({ copy, jobs, job, onSelect }: Pick<UiIconResultsProps, 'copy' | 'jobs' | 'job' | 'onSelect'>) {
  if (!jobs.length) return null
  return <div className="ui-icon-history">
    <h4>{copy.history} <span>{jobs.length}</span></h4>
    <div className="ui-icon-history-list">
      {jobs.map(item => <button key={item.id} type="button" className="ui-icon-history-item" aria-pressed={item.id === job?.id}
        onClick={() => onSelect(item.id)}>
        {item.image ? <img src={item.image.url} alt="" /> : <span className="ui-icon-thumb-empty"><PictureOutlined aria-hidden="true" /></span>}
        <span><strong>{item.prompt}</strong><small data-status={item.status}>{copy.statuses[item.status]}</small></span>
      </button>)}
    </div>
  </div>
}

export default function UiIconResults(props: UiIconResultsProps) {
  const { copy, job, busy, onDownload, onStash } = props
  const [backdrop, setBackdrop] = useState<Backdrop>('checker')
  const image = job?.image
  const active = job?.status === 'generating' || job?.status === 'loading'
  return <section className="ui-icon-panel" aria-label={copy.results}>
    <div className="ui-icon-result-head">
      <h3>{copy.previewHeading} <span className="ui-icon-format">{copy.previewFormat}</span></h3>
      <Segmented<Backdrop> size="small" aria-label={copy.previewOn} value={backdrop} onChange={setBackdrop}
        options={(['checker', 'dark', 'light'] as const).map(value => ({ value, label: copy.backgrounds[value] }))} />
    </div>
    <div className="ui-icon-stage" data-backdrop={backdrop} aria-live="polite" aria-busy={active}>
      <StageContent {...props} />
    </div>
    <div className="ui-icon-meta">
      <span role="status">{image
        ? <>{image.width} × {image.height} · <b className={image.hasTransparency ? 'is-alpha' : 'is-opaque'}>
          {image.hasTransparency ? copy.hasAlpha : copy.noAlpha}</b></>
        : copy.checkerNote}</span>
      {job && image && <Flex gap={8} wrap>
        <Button icon={<PlusOutlined />} disabled={busy} onClick={() => onStash(job)}>{copy.stash}</Button>
        <Button type="primary" icon={<DownloadOutlined />} onClick={() => onDownload(job)}>{copy.download}</Button>
      </Flex>}
    </div>
    {job && <MatteTools key={job.id} {...props} job={job} />}
    <History {...props} />
    <p className="ui-icon-footnote">{copy.footnote}</p>
  </section>
}
