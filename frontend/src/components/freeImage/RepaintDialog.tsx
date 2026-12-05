import { useRef, useState, type PointerEvent } from 'react'
import { Button, Flex, Input, Modal, Typography } from 'antd'
import type { ImageCard } from '../../lib/freeImageCanvas'
import {
  buildRepaintReferences, compositeLassoPatch, imagePoint, lassoBounds, MIN_LASSO_POINTS, repaintPrompt,
  type LassoPoint, type RepaintOptions,
} from '../../lib/freeImageRepaint'
import { DialogError } from './CardDialogs'
import type { CanvasGenerationRequest } from './useCanvasGeneration'
import { useCardText } from './useCardText'

export interface GenerateDialogProps {
  card: ImageCard
  cards: readonly ImageCard[]
  onClose: () => void
  onSubmit: (request: CanvasGenerationRequest) => Promise<void>
}

const MAX_POINTS = 4000

interface LassoCanvasProps {
  card: ImageCard
  points: LassoPoint[]
  onPoints: (points: LassoPoint[]) => void
  onClosed: (closed: boolean) => void
}

function LassoCanvas({ card, points, onPoints, onClosed }: LassoCanvasProps) {
  const ct = useCardText()
  const pointer = useRef<number | null>(null)
  /** The stroke being drawn. Pointer moves can arrive faster than re-renders, so they collect here, not in render-time state. */
  const stroke = useRef<LassoPoint[]>([])
  function handle(event: PointerEvent<HTMLImageElement>, phase: 'down' | 'move' | 'up') {
    if (!event.isPrimary) return
    const point = imagePoint(event, event.currentTarget)
    if (phase === 'down') {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      pointer.current = event.pointerId
      stroke.current = [point]
      onClosed(false)
      onPoints(stroke.current)
      return
    }
    if (pointer.current !== event.pointerId) return
    if (phase === 'up') {
      pointer.current = null
      onClosed(stroke.current.length >= MIN_LASSO_POINTS)
      return
    }
    const current = stroke.current
    const last = current[current.length - 1]
    if (current.length >= MAX_POINTS || (last && Math.hypot(point.x - last.x, point.y - last.y) < 1)) return
    stroke.current = [...current, point]
    onPoints(stroke.current)
  }
  return <div style={{ position: 'relative', lineHeight: 0, alignSelf: 'start', maxWidth: '100%' }}>
    <img src={card.data} alt={ct('repaintCanvas')} draggable={false}
      style={{ display: 'block', maxWidth: '100%', maxHeight: 380, imageRendering: 'pixelated', touchAction: 'none', cursor: 'crosshair' }}
      onPointerDown={event => handle(event, 'down')} onPointerMove={event => handle(event, 'move')} onPointerUp={event => handle(event, 'up')} />
    <svg aria-hidden viewBox={`0 0 ${card.width} ${card.height}`} preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <polygon points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="#ff000033" stroke="#ff0000" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  </div>
}

/** Freehand area repaint on a card; the result is composited back inside the lasso as a new card. */
export default function RepaintDialog({ card, onClose, onSubmit }: GenerateDialogProps) {
  const ct = useCardText()
  const [points, setPoints] = useState<LassoPoint[]>([])
  const [closed, setClosed] = useState(false)
  const [options, setOptions] = useState<RepaintOptions>({ text: '', noText: true, noPeople: false, transparent: false, resolution: '' })
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const update = (patch: Partial<RepaintOptions>) => setOptions(current => ({ ...current, ...patch }))
  async function send() {
    const box = closed ? lassoBounds(points, card.width, card.height) : null
    if (!box) { setError(ct('needLasso')); return }
    setSending(true)
    setError('')
    try {
      const references = await buildRepaintReferences(card, points, box, options.transparent)
      const shape = [...points]
      await onSubmit({ title: ct('repaint'), prompt: repaintPrompt(options), references, count: 1, parent: card.id,
        finish: patch => compositeLassoPatch(card, shape, box, patch) })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setSending(false) }
  }
  return <Modal open title={ct('repaintTitle')} footer={null} width={760} zIndex={1100} mask={{ closable: false }} onCancel={() => { if (!sending) onClose() }}>
    <Flex vertical gap={10}>
      <LassoCanvas card={card} points={points} onPoints={setPoints} onClosed={setClosed} />
      <Typography.Text role="status">{closed ? ct('lassoClosed') : ct('lassoWaiting')}</Typography.Text>
      <label>{ct('repaintPrompt')}<Input.TextArea value={options.text} maxLength={1500} rows={2} placeholder={ct('repaintPlaceholder')}
        onChange={event => update({ text: event.target.value })} /></label>
      <Flex gap={12} wrap align="center">
        <label>{ct('repaintResolution')}{' '}
          <select value={options.resolution} onChange={event => update({ resolution: event.target.value as RepaintOptions['resolution'] })}>
            {(['', '1K', '2K', '4K'] as const).map(value => <option key={value} value={value}>{value || '—'}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={options.noText} onChange={e => update({ noText: e.target.checked })} /> {ct('noText')}</label>
        <label><input type="checkbox" checked={options.noPeople} onChange={e => update({ noPeople: e.target.checked })} /> {ct('noPeople')}</label>
        <label><input type="checkbox" checked={options.transparent} onChange={e => update({ transparent: e.target.checked })} /> {ct('transparentRepaint')}</label>
      </Flex>
      <Flex gap={8} wrap>
        <Button disabled={sending || !points.length} onClick={() => { setPoints([]); setClosed(false) }}>{ct('clearLasso')}</Button>
        <Button type="primary" loading={sending} disabled={!closed || !options.text.trim()} onClick={() => void send()}>{ct('sendRepaint')}</Button>
      </Flex>
      <DialogError error={error} />
    </Flex>
  </Modal>
}
