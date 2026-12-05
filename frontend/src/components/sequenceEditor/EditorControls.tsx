import { Button, Checkbox, Flex, InputNumber } from 'antd'
import type { sequenceCopy } from '../../i18n/sequenceFrames'
import type { SequenceDownload } from './editorUtils'
import type { SequenceEditorCopy } from './sequenceEditorCopy'

type SequenceLabels = (typeof sequenceCopy)['en']

export interface FrameControlsProps {
  labels: SequenceLabels
  playing: boolean
  canPlay: boolean
  locked: boolean
  index: number
  total: number
  delay: number
  onToggle: () => void
  onCursor: (index: number) => void
  onDelay: (delay: number) => void
}

/** Play / pause, the current frame number and that frame's duration. */
export function FrameControls({ labels, playing, canPlay, locked, index, total, delay, onToggle, onCursor, onDelay }: FrameControlsProps) {
  return <Flex gap={8} align="center" wrap="wrap">
    <Button disabled={!canPlay} onClick={onToggle}>{playing ? labels.stop : labels.play}</Button>
    <label>{labels.frame} <InputNumber aria-label={labels.frame} disabled={locked} min={1} max={total} precision={0} value={index + 1}
      onChange={v => v && onCursor(Math.min(total, Math.max(1, v)) - 1)} /> / {total}</label>
    <label>{labels.delay} <InputNumber aria-label={labels.delay} disabled={locked} min={10} max={655350} step={10} precision={0} value={delay}
      onChange={v => v && onDelay(Math.max(10, Math.min(655350, Math.round(v / 10) * 10)))} /></label>
  </Flex>
}

export interface SequenceActionsProps {
  labels: SequenceLabels
  copy: SequenceEditorCopy
  index: number
  total: number
  locked: boolean
  busy: boolean
  /** No frame is selected for export. */
  none: boolean
  columns: number
  maxColumns: number
  onMove: (offset: -1 | 1) => void
  onRemove: () => void
  onColumns: (columns: number) => void
  onDownload: (format: SequenceDownload) => void
  onSheetPro?: () => void
  onStash?: () => void
  /** 'Keep original colours' for the GIF download. */
  exactGif: boolean
  onExactGif: (value: boolean) => void
}

/** Reorder / remove the current frame, export columns and the export buttons. */
export function SequenceActions({ labels, copy, index, total, locked, busy, none, columns, maxColumns, onMove, onRemove, onColumns, onDownload, onSheetPro, onStash, exactGif, onExactGif }: SequenceActionsProps) {
  return <Flex gap={8} wrap="wrap" align="center">
    <Button disabled={locked || index === 0} onClick={() => onMove(-1)}>{labels.left}</Button>
    <Button disabled={locked || index === total - 1} onClick={() => onMove(1)}>{labels.right}</Button>
    <Button disabled={locked || total === 1} onClick={onRemove}>{labels.remove}</Button>
    <label>{labels.columns} <InputNumber aria-label={labels.columns} min={1} max={Math.max(1, maxColumns)} precision={0} value={columns}
      onChange={value => value && onColumns(Math.max(1, Math.min(maxColumns, value)))} /></label>
    <Checkbox checked={exactGif} onChange={event => onExactGif(event.target.checked)} title={copy.exactGifHint}>{copy.exactGif}</Checkbox>
    <Button disabled={none} onClick={() => onDownload('gif')}>{labels.gif}</Button><Button disabled={none} onClick={() => onDownload('png')}>{labels.png}</Button>
    <Button disabled={none} onClick={() => onDownload('zip')}>{labels.zip}</Button>
    {onSheetPro && <Button disabled={none || busy} onClick={onSheetPro}>{copy.sendSheetPro}</Button>}
    {onStash && <Button disabled={none || busy} onClick={onStash}>{copy.stash}</Button>}
  </Flex>
}
