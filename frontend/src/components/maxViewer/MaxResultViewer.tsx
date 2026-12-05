import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, InputNumber, Select, Space, Typography } from 'antd'
import { LeftOutlined, RightOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { superErase } from '../../lib/superEraser'
import { BACKGROUND_PRESETS, loadViewerBackground, MAX_ERASE_UNDO, saveViewerBackground, VIEWER_ZOOMS } from './maxViewerUtils'
import { fillCopy, maxViewerCopy } from './maxViewerCopy'
import { MaxSequencePlayer } from './MaxSequencePlayer'
import { useViewerZoom } from './useViewerZoom'

export interface MaxResultItem {
  name: string
  file: File
}

export interface MaxResultViewerProps {
  items: readonly MaxResultItem[]
  /** Receives the erased PNG for the item; without it the eraser is hidden. */
  onReplace?: (index: number, file: File) => void | Promise<void>
  disabled?: boolean
}

async function decode(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  } finally { bitmap.close() }
}

async function encode(image: ImageData, name: string): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG')), 'image/png'))
  return new File([blob], name, { type: 'image/png' })
}

/** One Image Max result viewer: browse results, zoom / pan, preview background, action playback and super eraser. */
export default function MaxResultViewer({ items, onReplace, disabled }: MaxResultViewerProps) {
  const { lang } = useLanguage()
  const copy = maxViewerCopy[lang]
  const [index, setIndex] = useState(0)
  const [image, setImage] = useState<ImageData | null>(null)
  const [error, setError] = useState('')
  const [background, setBackground] = useState(loadViewerBackground)
  const [eraser, setEraser] = useState(false)
  const [tolerance, setTolerance] = useState(30)
  const [whole, setWhole] = useState(false)
  const [undo, setUndo] = useState<ImageData[]>([])
  const [note, setNote] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = items[Math.min(index, items.length - 1)]
  const file = current?.file
  const zoom = useViewerZoom(area, canvas, image?.width ?? 0, image?.height ?? 0)
  useEffect(() => {
    if (!file) return
    let cancelled = false
    decode(file).then(next => { if (!cancelled) setImage(next) }, cause => { if (!cancelled) setError(String(cause)) })
    return () => { cancelled = true }
  }, [file])
  useEffect(() => {
    const element = canvas.current
    if (!element || !image) return
    element.width = image.width
    element.height = image.height
    element.getContext('2d')!.putImageData(image, 0, 0)
  }, [image])
  if (!current) return null
  const go = (next: number) => { setIndex(next); setUndo([]); setNote(''); zoom.setZoom(null) }
  const pickBackground = (value: string) => { setBackground(value); saveViewerBackground(value) }
  async function commit(next: ImageData, previous: ImageData | null) {
    setImage(next)
    if (previous) setUndo(stack => [...stack.slice(1 - MAX_ERASE_UNDO), previous])
    try { await onReplace?.(index, await encode(next, current!.name)) } catch (cause) { setError(copy.failed + ': ' + String(cause)) }
  }
  function erase(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!eraser || !image || disabled || event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * image.width)
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * image.height)
    const result = superErase(image, x, y, { tolerance, wholeImage: whole })
    if (!result?.erased) return
    setNote(fillCopy(copy.erased, { n: result.erased }))
    void commit(result.image, image)
  }
  return <Flex vertical gap={8} style={{ width: '100%' }} data-testid="max-result-viewer">
    <Typography.Text strong>{copy.viewer}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <Button size="small" icon={<LeftOutlined />} aria-label={copy.previous} disabled={index === 0} onClick={() => go(index - 1)} />
      <Typography.Text data-testid="max-viewer-position">{fillCopy(copy.position, { index: index + 1, total: items.length })} · {current.name}</Typography.Text>
      <Button size="small" icon={<RightOutlined />} aria-label={copy.next} disabled={index >= items.length - 1} onClick={() => go(index + 1)} />
      <Button size="small" icon={<ZoomOutOutlined />} aria-label={copy.zoomOut} onClick={() => zoom.step(-1)} />
      <Select aria-label={copy.zoom} size="small" style={{ width: 96 }} value={zoom.zoom} onChange={value => zoom.setZoom(value)}
        options={[...new Set([...VIEWER_ZOOMS, zoom.zoom])].sort((a, b) => a - b).map(value => ({ value, label: `${Math.round(value * 100)}%` }))} />
      <Button size="small" icon={<ZoomInOutlined />} aria-label={copy.zoomIn} onClick={() => zoom.step(1)} />
      <Button size="small" onClick={() => zoom.setZoom(null)}>{copy.fit}</Button>
    </Flex>
    <Flex gap={6} wrap="wrap" align="center">
      <span>{copy.background}</span>
      {BACKGROUND_PRESETS.map(color => <button key={color} type="button" aria-label={`${copy.background} ${color}`} aria-pressed={background === color}
        onClick={() => pickBackground(color)} style={{ width: 20, height: 20, borderRadius: 4, background: color, cursor: 'pointer', border: background === color ? '2px solid #1677ff' : '1px solid #9a8b78' }} />)}
      <input type="color" aria-label={copy.customBackground} value={background} onChange={e => pickBackground(e.target.value)} />
    </Flex>
    {onReplace && <Space wrap>
      <Checkbox checked={eraser} disabled={disabled} onChange={e => setEraser(e.target.checked)}>{copy.eraser}</Checkbox>
      {eraser && <>
        <label>{copy.eraserTolerance} <InputNumber aria-label={copy.eraserTolerance} size="small" min={1} max={100} precision={0} value={tolerance}
          onChange={value => typeof value === 'number' && setTolerance(Math.min(100, Math.max(1, value)))} /></label>
        <Checkbox checked={whole} onChange={e => setWhole(e.target.checked)}>{copy.wholeImage}</Checkbox>
        <Button size="small" disabled={!undo.length || disabled} onClick={() => { const previous = undo[undo.length - 1]!; setUndo(undo.slice(0, -1)); void commit(previous, null) }}>
          {fillCopy(copy.undoErase, { n: undo.length })}</Button>
      </>}
    </Space>}
    {eraser && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.eraseHint}</Typography.Text>}
    {note && <Typography.Text role="status">{note}</Typography.Text>}
    <div ref={area} data-testid="max-viewer-area" onContextMenu={e => e.preventDefault()} onPointerDown={e => { zoom.panStart(e) }}
      onPointerMove={zoom.panMove} onPointerUp={zoom.panEnd} onPointerCancel={zoom.panEnd}
      style={{ height: 480, overflow: 'auto', background, borderRadius: 6, padding: 12, boxSizing: 'border-box' }}>
      <canvas ref={canvas} aria-label={current.name} data-zoom={zoom.zoom} onPointerDown={erase}
        style={{ display: 'block', imageRendering: 'pixelated', cursor: eraser ? 'crosshair' : 'grab',
          width: image ? image.width * zoom.zoom : 0, height: image ? image.height * zoom.zoom : 0 }} />
    </div>
    {image && <MaxSequencePlayer image={image} background={background} copy={copy} />}
    {error && <Alert type="error" title={error} />}
  </Flex>
}
