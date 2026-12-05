import { useRef, useState, type PointerEvent } from 'react'
import { Button, Flex, Modal, Typography } from 'antd'
import { cardImageData, cropCardBoxes, findElementBoxes, type PixelBox } from '../../lib/freeImageCardOps'
import { imagePoint } from '../../lib/freeImageRepaint'
import { DialogError, type CardDialogProps } from './CardDialogs'
import { useCardText } from './useCardText'

function boxFrom(a: { x: number; y: number }, b: { x: number; y: number }): PixelBox {
  const x = Math.floor(Math.min(a.x, b.x)), y = Math.floor(Math.min(a.y, b.y))
  return { x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y }
}

function BoxOverlay({ box, width, height, draft }: { box: PixelBox; width: number; height: number; draft?: boolean }) {
  return <div aria-hidden style={{
    position: 'absolute', pointerEvents: 'none', outline: `2px ${draft ? 'dashed' : 'solid'} #1677ff`, background: '#1677ff22',
    left: `${box.x / width * 100}%`, top: `${box.y / height * 100}%`, width: `${box.w / width * 100}%`, height: `${box.h / height * 100}%`,
  }} />
}

/** Manual box crop plus automatic extraction of elements separated by transparent gaps. */
export default function ExtractDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const ct = useCardText()
  const [boxes, setBoxes] = useState<PixelBox[]>([])
  const [draft, setDraft] = useState<PixelBox | null>(null)
  const [notice, setNotice] = useState('')
  const anchor = useRef<{ x: number; y: number; id: number } | null>(null)
  async function detect() {
    setNotice('')
    try {
      const found = findElementBoxes(await cardImageData(card))
      const whole = found.length === 1 && found[0].w === card.width && found[0].h === card.height
      setBoxes(whole ? [] : found)
      if (!found.length || whole) setNotice(ct('noElements'))
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause))
    }
  }
  function onPointer(event: PointerEvent<HTMLImageElement>, phase: 'down' | 'move' | 'up') {
    if (busy || !event.isPrimary) return
    const point = imagePoint(event, event.currentTarget)
    if (phase === 'down') {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      anchor.current = { ...point, id: event.pointerId }
      return
    }
    if (!anchor.current || anchor.current.id !== event.pointerId) return
    const box = boxFrom(anchor.current, point)
    if (phase === 'move') { setDraft(box); return }
    anchor.current = null
    setDraft(null)
    if (box.w >= 2 && box.h >= 2) setBoxes(old => [...old, box])
  }
  return <Modal open title={ct('extractTitle')} okText={ct('confirmCrop')} okButtonProps={{ disabled: !boxes.length }} confirmLoading={busy} zIndex={1100} mask={{ closable: false }}
    width={720} onCancel={() => { if (!busy) onClose() }} onOk={() => onProduce(() => cropCardBoxes(card, boxes, index => `part${index + 1}`))}>
    <Flex vertical gap={10}>
      <Typography.Text type="secondary">{ct('extractHint')}</Typography.Text>
      <Flex gap={8} align="center" wrap>
        <Button disabled={busy} onClick={() => void detect()}>{ct('auto')}</Button>
        <Button disabled={busy || !boxes.length} onClick={() => setBoxes([])}>{ct('clearBoxes')}</Button>
        <Typography.Text role="status">{boxes.length} {ct('boxes')}</Typography.Text>
      </Flex>
      {notice && <Typography.Text type="warning">{notice}</Typography.Text>}
      <div style={{ position: 'relative', lineHeight: 0, alignSelf: 'start', maxWidth: '100%' }}>
        <img src={card.data} alt={card.name} draggable={false}
          style={{ display: 'block', maxWidth: '100%', maxHeight: 360, imageRendering: 'pixelated', touchAction: 'none', cursor: 'crosshair', background: 'repeating-conic-gradient(#ddd 0% 25%, #fff 0% 50%) 50% / 16px 16px' }}
          onPointerDown={event => onPointer(event, 'down')} onPointerMove={event => onPointer(event, 'move')} onPointerUp={event => onPointer(event, 'up')} />
        {boxes.map((box, index) => <BoxOverlay key={index} box={box} width={card.width} height={card.height} />)}
        {draft && <BoxOverlay box={draft} width={card.width} height={card.height} draft />}
      </div>
      <DialogError error={error} />
    </Flex>
  </Modal>
}
