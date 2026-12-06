import { useEffect, useRef, type MouseEvent } from 'react'
import type { FrameBox } from '../../../lib/reskinProject'

export interface FrameSheetProps {
  /** Sheet-sized image to show (source sheet, candidate or result); null draws only the outlines. */
  image: HTMLCanvasElement | null
  /** Drawn over the image (e.g. the effects layer). */
  overlay?: HTMLCanvasElement | null
  width: number
  height: number
  boxes: readonly FrameBox[]
  selected: readonly number[]
  numbers: boolean
  label: string
  onToggle?: (index: number) => void
  maxWidth?: number
}

const SELECTED = '#1677ff'
const OUTLINE = 'rgba(120, 120, 120, 0.8)'

function zoomFor(width: number, height: number, maxWidth: number): number {
  return Math.max(1, Math.min(8, Math.floor(maxWidth / width), Math.floor(480 / height)))
}

function drawOutlines(context: CanvasRenderingContext2D, props: FrameSheetProps, zoom: number): void {
  const chosen = new Set(props.selected)
  const fontSize = Math.max(9, Math.min(14, zoom * 4))
  context.font = `${fontSize}px sans-serif`
  context.textBaseline = 'top'
  props.boxes.forEach((box, index) => {
    const picked = chosen.has(index)
    context.strokeStyle = picked ? SELECTED : OUTLINE
    context.lineWidth = picked ? 3 : 1
    context.strokeRect(box.x * zoom + 0.5, box.y * zoom + 0.5, box.width * zoom - 1, box.height * zoom - 1)
    if (!props.numbers) return
    context.lineWidth = 3
    context.strokeStyle = '#ffffff'
    context.fillStyle = picked ? SELECTED : '#222222'
    context.strokeText(String(index + 1), box.x * zoom + 2, box.y * zoom + 2)
    context.fillText(String(index + 1), box.x * zoom + 2, box.y * zoom + 2)
  })
}

/** A sheet drawn at a whole-number zoom with numbered frame outlines; clicking a frame toggles it. */
export default function FrameSheet(props: FrameSheetProps) {
  const { image, overlay, width, height, boxes, onToggle, label, maxWidth = 640 } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const zoom = zoomFor(width, height, maxWidth)
  useEffect(() => {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    context.clearRect(0, 0, target.width, target.height)
    context.imageSmoothingEnabled = false
    if (image) context.drawImage(image, 0, 0, width * zoom, height * zoom)
    if (overlay) context.drawImage(overlay, 0, 0, width * zoom, height * zoom)
    drawOutlines(context, props, zoom)
  })

  function click(event: MouseEvent<HTMLCanvasElement>) {
    if (!onToggle || !canvas.current) return
    const rect = canvas.current.getBoundingClientRect()
    const x = (event.clientX - rect.left) * width / rect.width
    const y = (event.clientY - rect.top) * height / rect.height
    const index = boxes.findIndex(box => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)
    if (index >= 0) onToggle(index)
  }

  return <canvas ref={canvas} role="img" aria-label={label} width={width * zoom} height={height * zoom} onClick={click}
    style={{ maxWidth: '100%', imageRendering: 'pixelated', cursor: onToggle ? 'pointer' : 'default',
      background: 'repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 0 0 / 16px 16px', border: '1px solid #d9d9d9' }} />
}
