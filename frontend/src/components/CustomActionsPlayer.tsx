import { useEffect, useRef } from 'react'
import type { ClipFrame } from '../lib/customActions/manifest'
import type { Grip } from '../lib/customActions/poses'

export const FIT_BOX = 320

interface Props {
  source: HTMLCanvasElement | null
  rect?: ClipFrame
  scale: number
  grip?: Grip
  /** A polygon to draw over the frame, in the frame's pixels (a map object's collision). */
  outline?: { points: readonly (readonly [number, number])[]; color: string }
  /** Small squares marking points of the frame, in its pixels (a weapon's tip). */
  marks?: readonly { x: number; y: number; color: string }[]
  label: string
  onPick?: (x: number, y: number) => void
}

/** Draws one frame rectangle of a sheet at the chosen scale, with an optional grip marker. */
export default function CustomActionsPlayer({ source, rect, scale, grip, outline, marks, label, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const width = Math.max(1, Math.round((rect?.w ?? 64) * scale))
  const height = Math.max(1, Math.round((rect?.h ?? 64) * scale))

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    if (!source || !rect) return
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, width, height)
    if (outline?.points.length) {
      ctx.beginPath()
      outline.points.forEach(([x, y], index) => index ? ctx.lineTo(x * scale, y * scale) : ctx.moveTo(x * scale, y * scale))
      ctx.closePath()
      ctx.globalAlpha = 0.25
      ctx.fillStyle = outline.color
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.strokeStyle = outline.color
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const half = Math.max(2, scale)
    for (const mark of marks ?? []) {
      ctx.fillStyle = mark.color
      ctx.fillRect(mark.x * scale - half, mark.y * scale - half, half * 2, half * 2)
    }
    if (!grip?.visible) return
    ctx.strokeStyle = '#d6332b'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(grip.x * scale, grip.y * scale, Math.max(3, scale * 1.5), 0, Math.PI * 2)
    ctx.stroke()
  }, [source, rect, width, height, scale, grip, outline, marks])

  return <div className="ca-player">
    <canvas ref={canvas} width={width} height={height} role="img" aria-label={label}
      data-frame-x={rect?.x} data-frame-y={rect?.y}
      onClick={event => {
        if (!onPick) return
        const box = event.currentTarget.getBoundingClientRect()
        onPick((event.clientX - box.left) / box.width * (rect?.w ?? 0), (event.clientY - box.top) / box.height * (rect?.h ?? 0))
      }} />
  </div>
}
