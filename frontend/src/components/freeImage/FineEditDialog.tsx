import { lazy, Suspense } from 'react'
import { Modal, Spin, Typography } from 'antd'
import { DialogError, type CardDialogProps } from './CardDialogs'
import { useCardText } from './useCardText'

const ImageFineEditor = lazy(() => import('../ImageResizeStroke/ImageFineEditor'))

function editedName(name: string): string {
  return name.replace(/\.[^.]+$/, '').slice(0, 180) + '-fine.png'
}

/** 精细处理 inside the canvas: the local fine editor in a modal; saving adds the result as a branch of the card. */
export default function FineEditDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const ct = useCardText()
  return <Modal open title={ct('fineTitle')} footer={null} width="min(1100px, calc(100vw - 32px))" zIndex={1100}
    onCancel={() => { if (!busy) onClose() }}>
    <Typography.Paragraph type="secondary">{card.name} · {card.width} × {card.height}</Typography.Paragraph>
    <DialogError error={error} />
    <Suspense fallback={<Spin />}>
      <ImageFineEditor imageUrl={card.data} applyLabel={ct('fineApply')}
        onApply={blob => onProduce(async () => [new File([blob], editedName(card.name), { type: 'image/png' })])} />
    </Suspense>
  </Modal>
}
