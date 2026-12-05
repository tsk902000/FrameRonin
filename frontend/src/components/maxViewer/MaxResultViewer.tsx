import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { loadViewerBackground, saveViewerBackground } from './maxViewerUtils'
import { fillCopy, maxViewerCopy } from './maxViewerCopy'
import { MaxSequencePlayer } from './MaxSequencePlayer'
import { useViewerZoom } from './useViewerZoom'
import { useEditableImage, type MaxResultItem, type ReplaceItem } from './useEditableImage'
import { BackgroundPicker, EraserToolbar, ViewerCanvas, ViewerNav, type EraserSettings } from './ViewerParts'

export type { MaxResultItem } from './useEditableImage'

export interface MaxResultViewerProps<T extends MaxResultItem> {
  items: readonly T[]
  /** Receives the erased PNG for the item it was made from; without it the eraser is hidden. */
  onReplace?: ReplaceItem<T>
  disabled?: boolean
  /** Shows 'Reskin this sheet' for the shown result. */
  onReskin?: (item: T) => void
}

/** One Image Max result viewer: browse results, zoom / pan, preview background, action playback and super eraser. */
export default function MaxResultViewer<T extends MaxResultItem>({ items, onReplace, disabled, onReskin }: MaxResultViewerProps<T>) {
  const { lang } = useLanguage()
  const copy = maxViewerCopy[lang]
  const [index, setIndex] = useState(0)
  const [background, setBackground] = useState(loadViewerBackground)
  const [eraser, setEraser] = useState<EraserSettings>({ enabled: false, tolerance: 30, whole: false })
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const position = Math.max(0, Math.min(index, items.length - 1))
  const current = items[position]
  const edit = useEditableImage(current, onReplace, copy.failed)
  const zoom = useViewerZoom(area, canvas, edit.image?.width ?? 0, edit.image?.height ?? 0)
  const image = edit.image
  useEffect(() => {
    const element = canvas.current
    if (!element || !image) return
    element.width = image.width
    element.height = image.height
    element.getContext('2d')!.putImageData(image, 0, 0)
  }, [image])
  if (!current) return null
  const erasing = !!onReplace && eraser.enabled
  return <Flex vertical gap={8} style={{ width: '100%' }} data-testid="max-result-viewer">
    <Typography.Text strong>{copy.viewer}</Typography.Text>
    <ViewerNav position={position} total={items.length} name={current.name} zoom={zoom} copy={copy}
      onGo={next => { setIndex(next); zoom.setZoom(null) }} />
    {onReskin && <Button style={{ alignSelf: 'start' }} disabled={disabled || edit.saving} onClick={() => onReskin(current)}>{copy.reskin}</Button>}
    <BackgroundPicker value={background} copy={copy} onChange={value => { setBackground(value); saveViewerBackground(value) }} />
    {onReplace && <EraserToolbar settings={eraser} onChange={setEraser} undoCount={edit.undoCount} disabled={disabled}
      undoDisabled={!!disabled || edit.saving} onUndo={edit.undo} copy={copy} />}
    {erasing && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.eraseHint}</Typography.Text>}
    {edit.erased !== null && <Typography.Text role="status">{fillCopy(copy.erased, { n: edit.erased })}</Typography.Text>}
    <ViewerCanvas area={area} canvas={canvas} image={edit.image} name={current.name} background={background} zoom={zoom} erasing={erasing}
      onPick={(x, y) => { if (!disabled) edit.erase(x, y, { tolerance: eraser.tolerance, wholeImage: eraser.whole }) }} />
    {edit.image && <MaxSequencePlayer image={edit.image} background={background} copy={copy} />}
    {edit.error && <Alert type="error" title={edit.error} />}
  </Flex>
}
