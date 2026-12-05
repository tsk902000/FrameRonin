import type { RefObject } from 'react'
import { Button, Checkbox, Flex, InputNumber, Select, Space, Typography } from 'antd'
import { LeftOutlined, RightOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons'
import { BACKGROUND_PRESETS, VIEWER_ZOOMS } from './maxViewerUtils'
import { fillCopy, type MaxViewerCopy } from './maxViewerCopy'
import type { ViewerZoom } from './useViewerZoom'

export interface ViewerNavProps {
  position: number
  total: number
  name: string
  zoom: ViewerZoom
  onGo: (position: number) => void
  copy: MaxViewerCopy
}

/** Previous / next item plus the zoom presets. */
export function ViewerNav({ position, total, name, zoom, onGo, copy }: ViewerNavProps) {
  return <Flex gap={8} wrap="wrap" align="center">
    <Button size="small" icon={<LeftOutlined />} aria-label={copy.previous} disabled={position === 0} onClick={() => onGo(position - 1)} />
    <Typography.Text data-testid="max-viewer-position">{fillCopy(copy.position, { index: position + 1, total })} · {name}</Typography.Text>
    <Button size="small" icon={<RightOutlined />} aria-label={copy.next} disabled={position >= total - 1} onClick={() => onGo(position + 1)} />
    <Button size="small" icon={<ZoomOutOutlined />} aria-label={copy.zoomOut} onClick={() => zoom.step(-1)} />
    <Select aria-label={copy.zoom} size="small" style={{ width: 96 }} value={zoom.zoom} onChange={value => zoom.setZoom(value)}
      options={[...new Set([...VIEWER_ZOOMS, zoom.zoom])].sort((a, b) => a - b).map(value => ({ value, label: `${Math.round(value * 100)}%` }))} />
    <Button size="small" icon={<ZoomInOutlined />} aria-label={copy.zoomIn} onClick={() => zoom.step(1)} />
    <Button size="small" onClick={() => zoom.setZoom(null)}>{copy.fit}</Button>
  </Flex>
}

export interface BackgroundPickerProps {
  value: string
  onChange: (value: string) => void
  copy: MaxViewerCopy
}

/** Preset swatches and a custom colour for the preview background. */
export function BackgroundPicker({ value, onChange, copy }: BackgroundPickerProps) {
  return <Flex gap={6} wrap="wrap" align="center">
    <span>{copy.background}</span>
    {BACKGROUND_PRESETS.map(color => <button key={color} type="button" aria-label={`${copy.background} ${color}`} aria-pressed={value === color}
      onClick={() => onChange(color)} style={{ width: 20, height: 20, borderRadius: 4, background: color, cursor: 'pointer', border: value === color ? '2px solid #1677ff' : '1px solid #9a8b78' }} />)}
    <input type="color" aria-label={copy.customBackground} value={value} onChange={e => onChange(e.target.value)} />
  </Flex>
}

export interface EraserSettings {
  enabled: boolean
  tolerance: number
  whole: boolean
}

export interface EraserToolbarProps {
  settings: EraserSettings
  onChange: (settings: EraserSettings) => void
  undoCount: number
  /** Disables the toggle (batch running). */
  disabled?: boolean
  /** Disables undo (batch running, a save in flight or nothing loaded). */
  undoDisabled: boolean
  onUndo: () => void
  copy: MaxViewerCopy
}

/** Super eraser toggle, tolerance, whole-image mode and undo. */
export function EraserToolbar({ settings, onChange, undoCount, disabled, undoDisabled, onUndo, copy }: EraserToolbarProps) {
  return <Space wrap>
    <Checkbox checked={settings.enabled} disabled={disabled} onChange={e => onChange({ ...settings, enabled: e.target.checked })}>{copy.eraser}</Checkbox>
    {settings.enabled && <>
      <label>{copy.eraserTolerance} <InputNumber aria-label={copy.eraserTolerance} size="small" min={1} max={100} precision={0} value={settings.tolerance}
        onChange={value => typeof value === 'number' && onChange({ ...settings, tolerance: Math.min(100, Math.max(1, value)) })} /></label>
      <Checkbox checked={settings.whole} onChange={e => onChange({ ...settings, whole: e.target.checked })}>{copy.wholeImage}</Checkbox>
      <Button size="small" disabled={!undoCount || undoDisabled} onClick={onUndo}>{fillCopy(copy.undoErase, { n: undoCount })}</Button>
    </>}
  </Space>
}

export interface ViewerCanvasProps {
  area: RefObject<HTMLDivElement | null>
  canvas: RefObject<HTMLCanvasElement | null>
  image: ImageData | null
  name: string
  background: string
  zoom: ViewerZoom
  erasing: boolean
  /** Called with the image pixel under a left click while erasing. */
  onPick: (x: number, y: number) => void
}

/** Scrollable, zoomable pixel canvas (the owner paints `image` into `canvas`); right-drag pans, left click picks a pixel while erasing. */
export function ViewerCanvas({ area, canvas, image, name, background, zoom, erasing, onPick }: ViewerCanvasProps) {
  function pick(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!erasing || !image || event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    onPick(Math.floor(((event.clientX - rect.left) / rect.width) * image.width), Math.floor(((event.clientY - rect.top) / rect.height) * image.height))
  }
  return <div ref={area} data-testid="max-viewer-area" onContextMenu={e => e.preventDefault()} onPointerDown={e => { zoom.panStart(e) }}
    onPointerMove={zoom.panMove} onPointerUp={zoom.panEnd} onPointerCancel={zoom.panEnd}
    style={{ height: 480, overflow: 'auto', background, borderRadius: 6, padding: 12, boxSizing: 'border-box' }}>
    <canvas ref={canvas} aria-label={name} data-zoom={zoom.zoom} onPointerDown={pick}
      style={{ display: 'block', imageRendering: 'pixelated', cursor: erasing ? 'crosshair' : 'grab',
        width: image ? image.width * zoom.zoom : 0, height: image ? image.height * zoom.zoom : 0 }} />
  </div>
}
