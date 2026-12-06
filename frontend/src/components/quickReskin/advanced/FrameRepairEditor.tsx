import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Alert, Button, Flex, InputNumber, Modal, Slider, Typography } from 'antd'
import type { FrameBox, ProjectSource } from '../../../lib/reskinProject'
import { loadFrame } from '../../../lib/reskinProjectFrames'
import { canvasBlob, context2d, newCanvas } from '../../../lib/spriteCanvas'
import type { AdvancedCopy } from './advancedCopy'
import { useSheetCanvas } from './useCanvases'

export interface FrameRepairEditorProps {
  copy: AdvancedCopy
  source: ProjectSource
  /** Frames of the current result version. */
  frames: readonly (Blob | null)[]
  /** Frames to step through (0-based). */
  indices: readonly number[]
  onCancel: () => void
  onSave: (edits: Map<number, Blob | null>) => Promise<void>
}

type Tool = 'copy' | 'erase'

interface Pixels {
  original: Map<number, ImageData>
  result: Map<number, ImageData>
  edited: Set<number>
}

const MAX_RADIUS = 16

function zoomFor(box: FrameBox): number {
  return Math.max(1, Math.min(16, Math.floor(256 / Math.max(box.width, box.height))))
}

/** Copy pixels from the original frame, or clear them, inside a round brush. */
function paint(result: ImageData, original: ImageData, x: number, y: number, radius: number, tool: Tool): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = x + dx, py = y + dy
      if (dx * dx + dy * dy > radius * radius || px < 0 || py < 0 || px >= result.width || py >= result.height) continue
      const at = (py * result.width + px) * 4
      for (let channel = 0; channel < 4; channel++) result.data[at + channel] = tool === 'copy' ? original.data[at + channel] : 0
    }
  }
}

function drawScaled(target: HTMLCanvasElement | null, image: ImageData | undefined, zoom: number): void {
  const context = target?.getContext('2d')
  if (!target || !context) return
  context.clearRect(0, 0, target.width, target.height)
  if (!image) return
  const scratch = newCanvas(image.width, image.height)
  context2d(scratch).putImageData(image, 0, 0)
  context.imageSmoothingEnabled = false
  context.drawImage(scratch, 0, 0, image.width * zoom, image.height * zoom)
}

async function frameBlob(image: ImageData): Promise<Blob | null> {
  if (!image.data.some((value, index) => index % 4 === 3 && value > 0)) return null
  const canvas = newCanvas(image.width, image.height)
  context2d(canvas).putImageData(image, 0, 0)
  return canvasBlob(canvas)
}

async function resultPixels(blob: Blob | null, box: FrameBox): Promise<ImageData> {
  if (!blob) return new ImageData(box.width, box.height)
  const canvas = await loadFrame(blob)
  if (canvas.width !== box.width || canvas.height !== box.height) throw new Error('size')
  return context2d(canvas).getImageData(0, 0, box.width, box.height)
}

/** Repair one frame at a time: paint on the original (left) to copy its pixels, or on the result (right) to erase. */
export default function FrameRepairEditor({ copy, source, frames, indices, onCancel, onSave }: FrameRepairEditorProps) {
  const sheet = useSheetCanvas(source.sheet, source.id).canvas
  const [position, setPosition] = useState(0)
  const [copyRadius, setCopyRadius] = useState(1)
  const [eraserRadius, setEraserRadius] = useState(1)
  const [revision, setRevision] = useState(0)
  const [loaded, setLoaded] = useState<readonly number[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pixels = useRef<Pixels>({ original: new Map(), result: new Map(), edited: new Set() })
  const left = useRef<HTMLCanvasElement>(null)
  const right = useRef<HTMLCanvasElement>(null)
  const painting = useRef<Tool | null>(null)
  const frame = indices[Math.min(position, indices.length - 1)]
  const box = source.frames[frame]
  const zoom = zoomFor(box)

  useEffect(() => {
    if (!sheet) return
    let current = true
    const store = pixels.current
    const load = async () => {
      if (!store.original.has(frame)) store.original.set(frame, context2d(sheet).getImageData(box.x, box.y, box.width, box.height))
      if (!store.result.has(frame)) store.result.set(frame, await resultPixels(frames[frame], box))
    }
    load().then(() => { if (current) setLoaded(list => list.includes(frame) ? list : [...list, frame]) })
      .catch(() => { if (current) setError(copy.pixelError) })
    return () => { current = false }
  }, [sheet, frame, box, frames, copy.pixelError])

  useEffect(() => {
    drawScaled(left.current, pixels.current.original.get(frame), zoom)
    drawScaled(right.current, pixels.current.result.get(frame), zoom)
  }, [frame, zoom, revision, loaded])
  const ready = loaded.includes(frame)

  function stroke(event: PointerEvent<HTMLCanvasElement>, tool: Tool) {
    const store = pixels.current
    const original = store.original.get(frame), result = store.result.get(frame)
    if (!original || !result) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.floor((event.clientX - rect.left) * box.width / rect.width)
    const y = Math.floor((event.clientY - rect.top) * box.height / rect.height)
    paint(result, original, x, y, tool === 'copy' ? copyRadius : eraserRadius, tool)
    store.edited.add(frame)
    setRevision(n => n + 1)
  }

  const handlers = (tool: Tool) => ({
    onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => {
      painting.current = tool
      event.currentTarget.setPointerCapture?.(event.pointerId)
      stroke(event, tool)
    },
    onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => { if (painting.current === tool) stroke(event, tool) },
    onPointerUp: () => { painting.current = null },
    onPointerCancel: () => { painting.current = null },
  })

  function revert() {
    pixels.current.result.delete(frame)
    pixels.current.edited.delete(frame)
    void resultPixels(frames[frame], box).then(image => { pixels.current.result.set(frame, image); setRevision(n => n + 1) })
      .catch(() => setError(copy.pixelError))
  }

  async function save() {
    setSaving(true)
    try {
      const store = pixels.current
      const edits = new Map<number, Blob | null>()
      for (const index of store.edited) edits.set(index, await frameBlob(store.result.get(index)!))
      await onSave(edits)
    } catch { setError(copy.pixelError) } finally { setSaving(false) }
  }

  const canvasStyle = { imageRendering: 'pixelated' as const, border: '1px solid #d9d9d9', cursor: 'crosshair', touchAction: 'none',
    background: 'repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 0 0 / 16px 16px' }
  return <Modal open title={copy.editorTitle} width={Math.max(560, box.width * zoom * 2 + 120)} onCancel={onCancel} maskClosable={false}
    footer={[
      <Button key="revert" onClick={revert}>{copy.revertFrame}</Button>,
      <Button key="cancel" onClick={onCancel}>{copy.cancel}</Button>,
      <Button key="save" type="primary" loading={saving} onClick={() => void save()}>{copy.saveEdits}</Button>,
    ]}>
    <Flex vertical gap={10}>
      <Flex gap={8} align="center" wrap>
        <Button size="small" disabled={position <= 0} onClick={() => setPosition(position - 1)}>{copy.previous}</Button>
        <label>{copy.frameToEdit}{' '}
          <InputNumber size="small" aria-label={copy.frameToEdit} min={1} max={indices.length} value={position + 1}
            onChange={value => setPosition(Math.max(0, Math.min(indices.length - 1, (value ?? 1) - 1)))} /></label>
        <Typography.Text type="secondary">#{frame + 1}</Typography.Text>
        <Button size="small" disabled={position >= indices.length - 1} onClick={() => setPosition(position + 1)}>{copy.next}</Button>
      </Flex>
      <Typography.Text type="secondary">{copy.brushHint}</Typography.Text>
      <Flex gap={16} wrap>
        <Flex vertical gap={4}>
          <Typography.Text>{copy.copyBrush}</Typography.Text>
          <canvas ref={left} aria-label={copy.copyBrush} aria-busy={!ready} width={box.width * zoom} height={box.height * zoom} style={canvasStyle} {...handlers('copy')} />
          <label>{copy.copyRadius}<Slider min={1} max={MAX_RADIUS} value={copyRadius} onChange={setCopyRadius} /></label>
        </Flex>
        <Flex vertical gap={4}>
          <Typography.Text>{copy.eraser}</Typography.Text>
          <canvas ref={right} aria-label={copy.eraser} aria-busy={!ready} width={box.width * zoom} height={box.height * zoom} style={canvasStyle} {...handlers('erase')} />
          <label>{copy.eraserRadius}<Slider min={1} max={MAX_RADIUS} value={eraserRadius} onChange={setEraserRadius} /></label>
        </Flex>
      </Flex>
      {error && <Alert type="error" showIcon title={error} />}
    </Flex>
  </Modal>
}
