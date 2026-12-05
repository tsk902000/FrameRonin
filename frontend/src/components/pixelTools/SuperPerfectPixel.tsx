import { useRef, useState } from 'react'
import { App, Alert, Button, Card, Col, InputNumber, Progress, Radio, Row, Slider, Space, Typography } from 'antd'
import { DownloadOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { useBlobUrl } from '../../hooks/useObjectUrl'
import { baseName, cropImageData, downloadBlob, encodePng, readImageFile, type PixelRect } from '../../lib/imageFileInput'
import { pixelSnap, targetCellSize } from '../../lib/pixelSnap'
import StashableImage from '../StashableImage'
import { fill } from './fillCopy'
import { pixelSnapCopy, type PixelSnapCopy } from './pixelSnapCopy'

const { Text } = Typography
const MAX_MB = 30
const DEFAULT_COLORS = 16
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

type SizeMode = 'auto' | 'target'

interface Settings {
  mode: SizeMode
  width: number | null
  height: number | null
  colors: number
}

interface SnapOutput {
  source: File
  selection: PixelRect | null
  settings: Settings
  width: number
  height: number
  cell: number
}

export interface SuperPerfectPixelProps {
  file: File | null
  selection: PixelRect | null
  sourceSize: { w: number; h: number } | null
  onClear: () => void
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

function errorText(error: unknown, c: PixelSnapCopy): string {
  const code = error instanceof Error ? error.message : String(error)
  const map: Record<string, string> = {
    ERR_PIXEL_SNAP_GRID: c.errGrid, ERR_PIXEL_SNAP_SIZE: c.errSize, ERR_IMAGE_DIMENSIONS: c.errSize,
    ERR_PIXEL_SNAP_TARGET: c.errTarget, ERR_PIXEL_SNAP_EMPTY: c.errEmpty,
  }
  return map[code] ?? `${c.failed}: ${code}`
}

function sameSize(a: Settings, b: Settings): boolean {
  return a.mode === b.mode && (a.mode === 'auto' || (a.width === b.width && a.height === b.height))
}

export default function SuperPerfectPixel({ file, selection, sourceSize, onClear, onSendToFineProcess }: SuperPerfectPixelProps) {
  const { lang } = useLanguage()
  const c = pixelSnapCopy[lang]
  const { message } = App.useApp()
  const [settings, setSettings] = useState<Settings>({ mode: 'auto', width: null, height: null, colors: DEFAULT_COLORS })
  const [busy, setBusy] = useState(false)
  const [output, setOutput] = useState<SnapOutput | null>(null)
  const [entry, setBlob] = useBlobUrl()
  const runId = useRef(0)

  const region = selection ? { w: selection.w, h: selection.h } : sourceSize
  const active = output && output.source === file && output.selection === selection ? output : null
  const targetValid = settings.mode === 'auto' || (!!settings.width && !!settings.height && !!region
    && settings.width <= region.w && settings.height <= region.h)
  const update = (patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch }))

  const run = async () => {
    if (!file) {
      message.warning(c.needImage)
      return
    }
    if (!targetValid) {
      message.warning(c.needTarget)
      return
    }
    const id = ++runId.current
    const snapshot = settings
    setBusy(true)
    try {
      const image = await readImageFile(file, MAX_MB)
      const work = selection ? cropImageData(image, selection) : image
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const target = snapshot.mode === 'target' ? { width: snapshot.width!, height: snapshot.height! } : null
      const result = pixelSnap(work, { colors: snapshot.colors, target })
      const blob = await encodePng(result.image)
      if (id !== runId.current) return
      setBlob(blob)
      setOutput({ source: file, selection, settings: snapshot, width: result.cols, height: result.rows,
        cell: Math.round(((result.cellWidth + result.cellHeight) / 2) * 10) / 10 })
      message.success(fill(c.done, { width: result.cols, height: result.rows }))
    } catch (error) {
      if (id === runId.current) message.error(errorText(error, c))
    } finally {
      if (id === runId.current) setBusy(false)
    }
  }

  const clear = () => {
    runId.current++
    setBusy(false)
    setOutput(null)
    setBlob(null)
    onClear()
  }

  const outName = `${baseName(file?.name, 'pixel')}_super.png`
  const pendingColors = !!active && active.settings.colors !== settings.colors
  const pendingSize = !!active && !sameSize(active.settings, settings)
  const gridHint = settings.mode === 'target' && settings.width && settings.height && region
    ? fill(c.gridHint, { size: targetCellSize(region.w, region.h, settings.width, settings.height), width: settings.width, height: settings.height })
    : null
  const previewScale = active ? Math.max(1, Math.floor(480 / Math.max(active.width, active.height))) : 1

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Text type="secondary">{c.hint}</Text>
      {selection && <Text type="secondary" style={{ fontSize: 12 }}>{c.regionOnly}</Text>}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card size="small" title={c.settings}>
            <Space orientation="vertical" size={12} style={{ width: '100%' }}>
              <div>
                <Text strong style={{ display: 'block', marginBottom: 8 }}>{c.sizeMode}</Text>
                <Radio.Group optionType="button" buttonStyle="solid" value={settings.mode} disabled={busy}
                  onChange={(e) => update({ mode: e.target.value as SizeMode })}
                  options={[{ label: c.sizeAuto, value: 'auto' }, { label: c.sizeTarget, value: 'target' }]} />
              </div>
              {settings.mode === 'target' && (
                <div>
                  <Space wrap align="center">
                    <InputNumber aria-label={c.targetWidth} placeholder={c.targetWidth} min={1} max={region?.w ?? 4096} precision={0}
                      value={settings.width} disabled={busy} onChange={(v) => update({ width: typeof v === 'number' ? v : null })} />
                    <Text>×</Text>
                    <InputNumber aria-label={c.targetHeight} placeholder={c.targetHeight} min={1} max={region?.h ?? 4096} precision={0}
                      value={settings.height} disabled={busy} onChange={(v) => update({ height: typeof v === 'number' ? v : null })} />
                    <Text type="secondary">px</Text>
                  </Space>
                  <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>{c.targetHint}</Text>
                  {gridHint && <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>{gridHint}</Text>}
                </div>
              )}
              <div>
                <Text strong>{c.colors}: {settings.colors}</Text>
                <Slider min={8} max={64} step={8} value={settings.colors} disabled={busy} aria-label={c.colors}
                  onChange={(v) => update({ colors: v })} />
                {pendingColors && <Text type="secondary" style={{ fontSize: 12 }}>{fill(c.pendingColors, { colors: settings.colors })}</Text>}
                {pendingSize && <Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{c.pendingSize}</Text>}
              </div>
              {busy && <Progress percent={66} status="active" showInfo={false} />}
              <Space wrap>
                <Button type="primary" icon={<ThunderboltOutlined />} loading={busy} disabled={!file || !targetValid} onClick={run}>
                  {active ? c.reprocess : c.run}
                </Button>
                <Button icon={<DownloadOutlined />} disabled={!active || !entry || busy} onClick={() => entry && downloadBlob(entry.blob, outName)}>{c.download}</Button>
                {onSendToFineProcess && (
                  <Button disabled={!active || !entry || busy} onClick={() => entry && onSendToFineProcess(entry.blob, outName)}>{c.sendToFine}</Button>
                )}
                <Button disabled={!file && !active} onClick={clear}>{c.clear}</Button>
              </Space>
            </Space>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={c.result}>
            {active && entry ? (
              <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                <Text type="secondary" data-testid="super-perfect-meta">{fill(c.resultMeta, { width: active.width, height: active.height, cell: active.cell })}</Text>
                <div style={{ padding: 12, background: CHECKER, borderRadius: 8, display: 'inline-block', maxWidth: '100%', overflow: 'auto' }}>
                  <StashableImage src={entry.url} alt={c.result}
                    style={{ display: 'block', width: active.width * previewScale, maxWidth: '100%', imageRendering: 'pixelated' }} />
                </div>
              </Space>
            ) : (
              <Alert type="info" showIcon title={busy ? c.processing : c.resultEmpty} />
            )}
          </Card>
        </Col>
      </Row>
      <Text type="secondary" style={{ fontSize: 12 }}>{c.credit}</Text>
    </Space>
  )
}
