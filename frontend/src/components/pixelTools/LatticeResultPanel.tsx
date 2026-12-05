import { Alert, Button, InputNumber, Space, Tag, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import type { LatticeRun } from '../../lib/perfectPixel/lattice'
import { fill } from './fillCopy'
import type { LatticeCopy } from './latticeCopy'
import ZoomablePixelPreview from './ZoomablePixelPreview'

const { Text } = Typography

export interface LatticeResultPanelProps {
  run: LatticeRun
  url: string
  paddedWidth: number
  paddedHeight: number
  guide: number | null
  onGuide: (value: number | null) => void
  onPreviewGuide: () => void
  onDownload: () => void
  onSendToFine?: () => void
  busy: boolean
  c: LatticeCopy
}

function frameList(indices: number[]): string {
  return indices.map((i) => `#${i + 1}`).join(', ')
}

/** Padded sheet preview, per-frame decoded sizes, guide review for uncertain frames, download and hand-off. */
export default function LatticeResultPanel(props: LatticeResultPanelProps) {
  const { run, url, paddedWidth, paddedHeight, guide, onGuide, onPreviewGuide, onDownload, onSendToFine, busy, c } = props
  const assisted = run.frames.flatMap((f, i) => (f.status === 'assisted' ? [i] : []))
  const blank = run.frames.flatMap((f, i) => (f.status === 'blank' ? [i] : []))
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }} data-testid="lattice-result">
      <Text strong>{c.result}</Text>
      {run.needsGuide.length > 0 && (
        <Alert type="warning" showIcon title={c.reviewTitle} description={(
          <Space orientation="vertical" size={6}>
            <Text>{fill(c.reviewFrames, { frames: frameList(run.needsGuide) })}</Text>
            <label>
              {c.guide}{' '}
              <InputNumber aria-label={c.guide} min={2} max={256} step={0.5} value={guide} disabled={busy}
                onChange={(v) => onGuide(typeof v === 'number' ? v : null)} />
            </label>
            <Text type="secondary" style={{ fontSize: 12 }}>{c.guideHint}</Text>
            <Button size="small" disabled={busy || !guide} onClick={onPreviewGuide}>{c.previewGuide}</Button>
          </Space>
        )} />
      )}
      <Text>{c.decoded}</Text>
      <Space wrap size={[4, 4]} data-testid="lattice-decoded-sizes">
        {run.frames.map((f, i) => (
          <Tag key={i} color={f.status === 'failed' ? 'red' : f.status === 'assisted' ? 'gold' : undefined}>
            #{i + 1} {f.image ? `${f.image.width}×${f.image.height}` : '—'}
          </Tag>
        ))}
      </Space>
      <Text data-testid="lattice-padded-size">{fill(c.padded, { width: paddedWidth, height: paddedHeight })}</Text>
      {assisted.length > 0 && <Text type="warning">{fill(c.assisted, { frames: frameList(assisted) })}</Text>}
      {blank.length > 0 && <Text type="secondary">{fill(c.empty, { frames: frameList(blank) })}</Text>}
      <Text type="secondary" style={{ fontSize: 12 }}>{c.resultHint}</Text>
      <Space wrap>
        <Button icon={<DownloadOutlined />} disabled={busy} onClick={onDownload}>{c.download}</Button>
        {onSendToFine && <Button disabled={busy} onClick={onSendToFine}>{c.sendToFine}</Button>}
      </Space>
      <ZoomablePixelPreview url={url} alt={c.result} />
    </Space>
  )
}
