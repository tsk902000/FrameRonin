import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { loadViewerBackground, saveViewerBackground, type ViewerClip } from './maxViewerUtils'
import { MaxFineEdit } from './MaxFineEdit'
import { fillCopy, maxViewerCopy } from './maxViewerCopy'
import { maxEyesCopy } from './maxEyesCopy'
import { MaxEyesPanel } from './MaxEyesPanel'
import { MaxSequencePlayer } from './MaxSequencePlayer'
import { useMaxEyes } from './useMaxEyes'
import { useViewerZoom } from './useViewerZoom'
import { useEditableImage, type MaxResultItem, type ReplaceItem } from './useEditableImage'
import { useEraseHistory } from './useEraseHistory'
import { BackgroundPicker, EraserToolbar, ViewerCanvas, ViewerNav, type EraserSettings } from './ViewerParts'

export type { MaxResultItem } from './useEditableImage'

export interface MaxResultViewerProps<T extends MaxResultItem> {
  items: readonly T[]
  /** Receives the erased PNG for the item it was made from; without it the eraser is hidden. */
  onReplace?: ReplaceItem<T>
  disabled?: boolean
  /** Shows 'Reskin this sheet' for the shown result. */
  onReskin?: (item: T) => void
  /** Shows 'Fine processing'; receives the edited PNG to keep as a new result next to `item`. */
  onFineEdit?: (item: T, file: File) => void | Promise<void>
  /** Timed clips (e.g. Full Action 2000 animation data) instead of the standard Max map. */
  clips?: readonly ViewerClip[]
  /** Keeps the erase / edit undo history in browser storage so it survives a reload (the single One Image Max result). */
  persistUndo?: boolean
}

/** One Image Max result viewer: browse results, zoom / pan, preview background, action playback, super eraser and eyes. */
export default function MaxResultViewer<T extends MaxResultItem>({ items, onReplace, disabled, onReskin, onFineEdit, clips, persistUndo }: MaxResultViewerProps<T>) {
  const { lang } = useLanguage()
  const copy = maxViewerCopy[lang]
  const [index, setIndex] = useState(0)
  const [background, setBackground] = useState(loadViewerBackground)
  const [eraser, setEraser] = useState<EraserSettings>({ enabled: false, tolerance: 30, whole: false })
  const [eyesStatus, setEyesStatus] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const position = Math.max(0, Math.min(index, items.length - 1))
  const current = items[position]
  const history = useEraseHistory(!!persistUndo && !!onReplace)
  const edit = useEditableImage(current, onReplace, copy.failed, history.store)
  const eyes = useMaxEyes(edit.image, current?.file)
  const zoom = useViewerZoom(area, canvas, edit.image?.width ?? 0, edit.image?.height ?? 0)
  const image = eyes.preview ?? edit.image
  useEffect(() => {
    const element = canvas.current
    if (!element || !image) return
    element.width = image.width
    element.height = image.height
    element.getContext('2d')!.putImageData(image, 0, 0)
  }, [image])
  if (!current) return null
  const eyeMode = !!onReplace && eyes.active && eyes.clips.length > 0
  const erasing = !!onReplace && eraser.enabled && !eyeMode
  const applyEyes = () => {
    if (!eyes.preview) return
    edit.apply(eyes.preview)
    setEyesStatus(fillCopy(maxEyesCopy[lang].applied, { n: eyes.painted }))
    eyes.setActive(false)
  }
  return <Flex vertical gap={8} style={{ width: '100%' }} data-testid="max-result-viewer">
    <Typography.Text strong>{copy.viewer}</Typography.Text>
    <ViewerNav position={position} total={items.length} name={current.name} zoom={zoom} copy={copy}
      onGo={next => { setIndex(next); setEyesStatus(''); zoom.setZoom(null) }} />
    {onReskin && <Button style={{ alignSelf: 'start' }} disabled={disabled || edit.saving} onClick={() => onReskin(current)}>{copy.reskin}</Button>}
    {/* Stays mounted while a saved edit decodes, so its confirmation remains on screen. */}
    {onFineEdit && <MaxFineEdit key={position} file={current.file} width={edit.image?.width ?? 0} height={edit.image?.height ?? 0} copy={copy}
      disabled={disabled || edit.saving || !edit.image} onSave={file => onFineEdit(current, file)} />}
    <BackgroundPicker value={background} copy={copy} onChange={value => { setBackground(value); saveViewerBackground(value) }} />
    {onReplace && <EraserToolbar settings={eraser} onChange={setEraser} undoCount={edit.undoCount} disabled={disabled}
      undoDisabled={!!disabled || edit.saving} onUndo={edit.undo} copy={copy} />}
    {onReplace && eyes.clips.length > 0 && <MaxEyesPanel eyes={eyes} copy={maxEyesCopy[lang]} disabled={!!disabled || edit.saving}
      undoCount={edit.undoCount} onUndo={edit.undo} onApply={applyEyes} status={eyesStatus} />}
    {erasing && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.eraseHint}</Typography.Text>}
    {edit.erased !== null && <Typography.Text role="status">{fillCopy(copy.erased, { n: edit.erased })}</Typography.Text>}
    <ViewerCanvas area={area} canvas={canvas} image={image} name={current.name} background={background} zoom={zoom} erasing={erasing || eyeMode}
      onPick={(x, y) => {
        if (disabled) return
        if (eyeMode) eyes.select(x, y)
        else edit.erase(x, y, { tolerance: eraser.tolerance, wholeImage: eraser.whole })
      }} />
    {image && <MaxSequencePlayer image={image} background={background} copy={copy} clips={clips} />}
    {edit.error && <Alert type="error" title={edit.error} />}
    {history.failed && <Typography.Text type="warning" role="alert">{copy.historyFailed}</Typography.Text>}
  </Flex>
}
