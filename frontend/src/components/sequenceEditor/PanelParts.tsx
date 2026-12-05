import { useEffect, useRef } from 'react'
import { InputNumber, Slider } from 'antd'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import type { SequenceEditorCopy } from './sequenceEditorCopy'

export const PANEL_CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px'

/** Shared props of the in-place adjustment panels. */
export interface AdjustPanelProps {
  frames: readonly SequenceFrame[]
  cursor: number
  busy: boolean
  /** Replaces every frame (undoable) once the panel has computed new pixels. */
  apply: (next: SequenceFrame[]) => void
  /** Runs a possibly heavy task with a busy state and a visible error on failure. */
  run: (task: () => void | Promise<void>) => void
  copy: SequenceEditorCopy
}

/** ImageData (or a canvas) drawn crisp, scaled to fit `fit` px on its longer side. */
export function ImagePreview({ image, label, fit = 160 }: { image: ImageData | HTMLCanvasElement | null; label: string; fit?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !image) return
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.clearRect(0, 0, image.width, image.height)
    if (image instanceof ImageData) context.putImageData(image, 0, 0)
    else context.drawImage(image, 0, 0)
  }, [image])
  const scale = image ? Math.max(1, Math.floor(fit / Math.max(image.width, image.height))) : 1
  const shrink = image ? Math.min(1, fit / Math.max(image.width, image.height)) : 1
  const factor = scale > 1 ? scale : shrink
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ fontSize: 12 }}>{label}</figcaption>
    <canvas ref={ref} aria-label={label} style={{ background: PANEL_CHECKER, imageRendering: 'pixelated', display: 'block',
      width: image ? image.width * factor : fit, height: image ? image.height * factor : fit }} />
  </figure>
}

export interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  disabled?: boolean
  onChange: (value: number) => void
}

/** Labelled slider plus numeric input that clamps into [min, max]. */
export function NumberField({ label, value, min, max, step = 1, disabled, onChange }: NumberFieldProps) {
  const set = (next: number | null) => { if (typeof next === 'number' && Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next))) }
  return <div style={{ minWidth: 180, flex: '1 1 180px' }}>
    <label style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>{label}
      <InputNumber size="small" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled} onChange={set} style={{ width: 84 }} />
    </label>
    <Slider min={min} max={max} step={step} value={value} disabled={disabled} onChange={set} />
  </div>
}
