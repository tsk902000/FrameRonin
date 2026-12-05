import { useEffect, useRef, useState } from 'react'
import { Flex, Segmented, Select } from 'antd'
import type { SequenceEditorCopy } from './sequenceEditorCopy'
import { fittingZoom, loadBackdrop, PLAYBACK_RATES, saveBackdrop, ZOOM_STEPS, type Backdrop } from './editorUtils'

const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

export interface PreviewStageProps {
  canvas: HTMLCanvasElement
  label: string
  rate: number
  onRate: (rate: number) => void
  copy: SequenceEditorCopy
}

/** Current output frame on a checker or solid backdrop, with zoom and playback-rate controls. */
export function PreviewStage({ canvas, label, rate, onRate, copy }: PreviewStageProps) {
  const target = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(() => fittingZoom(canvas.height))
  const [backdrop, setBackdrop] = useState(loadBackdrop)
  const changeBackdrop = (value: Backdrop) => { setBackdrop(value); saveBackdrop(value) }
  useEffect(() => {
    const element = target.current
    if (!element) return
    element.width = canvas.width
    element.height = canvas.height
    const context = element.getContext('2d')!
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(canvas, 0, 0)
  }, [canvas])
  return <Flex vertical gap={6} style={{ width: '100%' }}>
    <Flex gap={12} wrap="wrap" align="center">
      <label>{copy.rate} <Select aria-label={copy.rate} size="small" value={rate} onChange={onRate} style={{ width: 90 }}
        options={PLAYBACK_RATES.map(value => ({ value, label: `${value}×` }))} /></label>
      <label>{copy.zoom} <Select aria-label={copy.zoom} size="small" value={zoom} onChange={setZoom} style={{ width: 90 }}
        options={ZOOM_STEPS.map(value => ({ value, label: `${Math.round(value * 100)}%` }))} /></label>
      <span>{copy.background} <Segmented size="small" value={backdrop.kind} onChange={kind => changeBackdrop({ ...backdrop, kind: kind as Backdrop['kind'] })}
        options={[{ value: 'checker', label: copy.checker }, { value: 'solid', label: copy.solid }]} /></span>
      {backdrop.kind === 'solid' && <input type="color" aria-label={copy.backgroundColor} value={backdrop.color}
        onChange={event => changeBackdrop({ ...backdrop, color: event.target.value })} />}
    </Flex>
    <div data-testid="sequence-preview" data-backdrop={backdrop.kind} style={{ maxWidth: '100%', maxHeight: 360, overflow: 'auto', borderRadius: 6, padding: 8,
      background: backdrop.kind === 'solid' ? backdrop.color : CHECKER, alignSelf: 'flex-start' }}>
      <canvas ref={target} aria-label={label} data-zoom={zoom}
        style={{ width: canvas.width * zoom, height: canvas.height * zoom, imageRendering: 'pixelated', display: 'block' }} />
    </div>
  </Flex>
}
