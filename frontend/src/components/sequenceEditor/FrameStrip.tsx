import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Select, Tooltip, Typography } from 'antd'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import { SAMPLING_RATIOS, stepSelected, type LoopRange } from '../../lib/sequenceSelection'
import type { FrameSelection } from './useFrameSelection'
import { fill, type SequenceEditorCopy } from './sequenceEditorCopy'

const THUMB = 52
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 8px 8px'

type Marker = 'start' | 'end'
type Drag = { kind: 'select'; value: boolean; touched: Set<number> } | { kind: 'marker'; marker: Marker }

export interface FrameStripProps {
  frames: readonly SequenceFrame[]
  selected: readonly boolean[]
  selectedIndices: readonly number[]
  cursor: number
  loop: LoopRange | null
  disabled?: boolean
  onSelect: (indices: number[], value: boolean) => void
  onCursor: (index: number) => void
  onLoopChange: (loop: LoopRange) => void
  copy: SequenceEditorCopy
}

function Thumb({ frame }: { frame: SequenceFrame }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = ref.current
    if (!target) return
    const { width, height } = frame.canvas
    const scale = Math.min(THUMB / width, THUMB / height)
    target.width = Math.max(1, Math.round(width * scale))
    target.height = Math.max(1, Math.round(height * scale))
    const context = target.getContext('2d')!
    context.imageSmoothingEnabled = false
    context.drawImage(frame.canvas, 0, 0, target.width, target.height)
  }, [frame])
  return <canvas ref={ref} aria-hidden style={{ maxWidth: THUMB, maxHeight: THUMB, imageRendering: 'pixelated' }} />
}

function frameIndexAt(strip: HTMLElement | null, x: number, y: number): number | null {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-frame-index]')
  return element && strip?.contains(element) ? Number(element.dataset.frameIndex) : null
}

interface FrameTileProps {
  frame: SequenceFrame
  index: number
  selected: boolean
  current: boolean
  markers: readonly Marker[]
  disabled?: boolean
  onToggle: () => void
  onMarkerKey: (marker: Marker, event: React.KeyboardEvent) => void
  copy: SequenceEditorCopy
}

/** One selectable thumbnail with its number and any loop markers sitting on it. */
function FrameTile({ frame, index, selected, current, markers, disabled, onToggle, onMarkerKey, copy }: FrameTileProps) {
  return <div data-frame-index={index} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
    <div role="checkbox" tabIndex={disabled ? -1 : 0} aria-checked={selected} aria-disabled={disabled}
      aria-label={fill(copy.thumb, { n: index + 1 })}
      onKeyDown={event => {
        if (disabled || (event.key !== ' ' && event.key !== 'Enter')) return
        event.preventDefault()
        onToggle()
      }}
      style={{ width: THUMB + 8, height: THUMB + 22, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between',
        borderRadius: 6, cursor: disabled ? 'default' : 'pointer', opacity: selected ? 1 : 0.38, background: CHECKER,
        outline: current ? '2px solid #1677ff' : selected ? '2px solid #a63d2e' : '1px solid #9a8b78', outlineOffset: -1 }}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}><Thumb frame={frame} /></div>
      <span style={{ fontSize: 10, width: '100%', textAlign: 'center', background: selected ? '#2c2520' : '#6b5d4d', color: '#e8dcc8', borderRadius: '0 0 6px 6px' }}>{index + 1}</span>
    </div>
    {markers.map(marker => <button key={marker} type="button" data-loop-marker={marker} disabled={disabled}
      aria-label={marker === 'start' ? copy.startMarker : copy.endMarker} onKeyDown={event => onMarkerKey(marker, event)}
      style={{ fontSize: 10, padding: '0 4px', borderRadius: 4, border: 'none', cursor: 'grab', color: '#fff', background: marker === 'start' ? '#389e0d' : '#cf1322' }}>
      {marker === 'start' ? copy.startBadge : copy.endBadge}
    </button>)}
  </div>
}

/** Thumbnail strip: click or drag to (de)select frames, drag loop markers between selected frames. */
export function FrameStrip({ frames, selected, selectedIndices, cursor, loop, disabled, onSelect, onCursor, onLoopChange, copy }: FrameStripProps) {
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  function moveMarker(marker: Marker, index: number) {
    if (!loop || !selected[index]) return
    const next = marker === 'start' ? { ...loop, start: Math.min(index, loop.end) } : { ...loop, end: Math.max(index, loop.start) }
    onLoopChange(next)
  }
  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return
    const marker = (event.target as HTMLElement).closest<HTMLElement>('[data-loop-marker]')?.dataset.loopMarker as Marker | undefined
    const index = frameIndexAt(strip.current, event.clientX, event.clientY)
    if (marker) drag.current = { kind: 'marker', marker }
    else if (index !== null) {
      const value = !selected[index]
      drag.current = { kind: 'select', value, touched: new Set([index]) }
      onSelect([index], value)
      onCursor(index)
    } else return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current) return
    const index = frameIndexAt(strip.current, event.clientX, event.clientY)
    if (index === null) return
    if (current.kind === 'marker') moveMarker(current.marker, index)
    else if (!current.touched.has(index)) {
      current.touched.add(index)
      onSelect([index], current.value)
    }
  }
  function markerKey(marker: Marker, event: React.KeyboardEvent) {
    if (!loop || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    moveMarker(marker, stepSelected(selectedIndices, marker === 'start' ? loop.start : loop.end, event.key === 'ArrowLeft' ? -1 : 1))
  }
  const end = () => { drag.current = null }
  return <div>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.dragHint}{loop ? ' ' + copy.markerHint : ''}</Typography.Text>
    <div ref={strip} role="group" aria-label={copy.strip} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={end} onPointerCancel={end}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: 4, maxHeight: 260, overflowY: 'auto', touchAction: 'none', userSelect: 'none' }}>
      {frames.map((frame, index) => <FrameTile key={index} frame={frame} index={index} selected={!!selected[index]} current={index === cursor}
        markers={loop ? (['start', 'end'] as const).filter(marker => loop[marker] === index) : []} disabled={disabled} copy={copy}
        onToggle={() => { onSelect([index], !selected[index]); onCursor(index) }} onMarkerKey={markerKey} />)}
    </div>
  </div>
}

export interface SelectionToolsProps {
  selection: FrameSelection
  total: number
  disabled?: boolean
  onKeepSelected: () => void
  copy: SequenceEditorCopy
}

/** Select all / clear, N-drop-M sampling of the selection and committing the selection. */
export function SelectionTools({ selection, total, disabled, onKeepSelected, copy }: SelectionToolsProps) {
  const [ratio, setRatio] = useState(1)
  const count = selection.indices.length
  return <Flex gap={8} wrap="wrap" align="center">
    <Typography.Text strong role="status">{fill(copy.selectedCount, { n: count, total })}</Typography.Text>
    <Button size="small" disabled={disabled || count === total} onClick={selection.selectAll}>{copy.selectAll}</Button>
    <Button size="small" disabled={disabled || !count} onClick={selection.clear}>{copy.clearSelection}</Button>
    <Button size="small" disabled={disabled || !count || count === total} onClick={onKeepSelected}>{copy.keepSelected}</Button>
    <label>{copy.sampling} <Select aria-label={copy.sampling} size="small" value={ratio} onChange={setRatio} style={{ width: 150 }} disabled={disabled}
      options={SAMPLING_RATIOS.map((option, index) => ({ value: index, label: fill(copy.samplingOption, { group: option.group, remove: option.remove }) }))} /></label>
    <Tooltip title={copy.samplingHint}>
      <Button size="small" disabled={disabled || count < 2} onClick={() => selection.sample(SAMPLING_RATIOS[ratio]!)}>{copy.applySampling}</Button>
    </Tooltip>
  </Flex>
}
