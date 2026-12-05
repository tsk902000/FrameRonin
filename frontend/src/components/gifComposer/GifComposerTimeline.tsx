import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button, Flex, Typography } from 'antd'
import { CaretRightOutlined, PauseOutlined } from '@ant-design/icons'
import { frameAt, type ComposerLayer } from '../../lib/gifComposer/model'
import type { GifComposerCopy } from './gifComposerCopy'

const CELL = 32
const LABEL = 128
const ROW = 30
const SHIFT_STEP = 10
const STICKY_LABEL = { position: 'sticky' as const, left: 0, width: LABEL, height: ROW, zIndex: 2, background: 'var(--ant-color-bg-container, #fff)' }

export interface GifComposerTimelineProps {
  copy: GifComposerCopy
  layers: ComposerLayer[]
  times: number[]
  duration: number
  frame: number
  selectedId: string
  disabled: boolean
  playing: boolean
  canPlay: boolean
  onPlay: () => void
  onPause: () => void
  onSelect: (frame: number, layerId?: string) => void
}

type PickCell = (target: number, layerId?: string) => void

const cellStyle = (left: number, current: boolean, selected: boolean) => ({
  position: 'absolute' as const,
  left,
  top: 0,
  width: CELL,
  height: ROW,
  padding: 0,
  border: '1px solid var(--ant-color-border-secondary, #e5e5e5)',
  background: selected ? 'rgba(181,82,51,0.35)' : current ? 'rgba(181,82,51,0.12)' : 'transparent',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
})

function CellMark({ source, isNew }: { source: number; isNew: boolean }) {
  if (source < 0) return null
  return isNew
    ? <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: '#b55233' }} />
    : <span aria-hidden style={{ width: CELL - 10, height: 2, background: '#b55233' }} />
}

/** Visible column range of the scroller, kept in step with its width and with the current frame. */
function useTimelineViewport(count: number, frame: number) {
  const scroller = useRef<HTMLDivElement>(null)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [viewWidth, setViewWidth] = useState(640)

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const observer = new ResizeObserver(() => setViewWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !count) return
    const left = frame * CELL
    const visible = element.clientWidth - LABEL
    if (left < element.scrollLeft) element.scrollLeft = left
    else if (left + CELL > element.scrollLeft + visible) element.scrollLeft = left + CELL - visible
  }, [count, frame])

  const first = Math.max(0, Math.floor(scrollLeft / CELL) - 2)
  const last = Math.min(count, Math.ceil((scrollLeft + viewWidth - LABEL) / CELL) + 3)
  const columns = Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i)
  return { scroller, columns, onScroll: (left: number) => setScrollLeft(left) }
}

/** ← → step frames (Shift: 10), Home / End jump, ↑ ↓ switch the selected layer. */
function useTimelineKeyboard(active: boolean, layers: ComposerLayer[], selectedId: string, frame: number, count: number, pick: PickCell) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active || event.ctrlKey || event.metaKey || event.altKey) return
    const row = Math.max(0, layers.findIndex(layer => layer.id === selectedId))
    const step = event.shiftKey ? SHIFT_STEP : 1
    const moves: Record<string, () => void> = {
      ArrowLeft: () => pick(frame - step),
      ArrowRight: () => pick(frame + step),
      Home: () => pick(0),
      End: () => pick(count - 1),
      ArrowUp: () => pick(frame, layers[Math.max(0, row - 1)].id),
      ArrowDown: () => pick(frame, layers[Math.min(layers.length - 1, row + 1)].id),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    event.stopPropagation()
    move()
  }
}

/** Click a cell to pick it; keep the button down and drag to scrub along that layer's row. */
function useTimelinePointer(active: boolean, pick: PickCell) {
  const dragging = useRef<{ pointer: number; layerId?: string } | null>(null)
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-frame]')
    if (!active || event.button !== 0 || !cell) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    const layerId = cell.dataset.layerId
    pick(Number(cell.dataset.frame), layerId)
    dragging.current = { pointer: event.pointerId, layerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragging.current
    if (!drag || drag.pointer !== event.pointerId) return
    const box = event.currentTarget.getBoundingClientRect()
    pick(Math.floor((event.clientX - box.left - LABEL + event.currentTarget.scrollLeft) / CELL), drag.layerId)
  }
  const onPointerEnd = () => { dragging.current = null }
  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd }
}

interface TimelineHeaderProps {
  props: GifComposerTimelineProps
  count: number
  active: boolean
  pick: PickCell
}

function TimelineHeader({ props, count, active, pick }: TimelineHeaderProps) {
  const { copy, frame, times } = props
  return (
    <Flex justify="space-between" align="center" wrap="wrap" gap={8} style={{ marginBottom: 6 }}>
      <Flex gap={6} align="center">
        <Typography.Text strong>{copy.timeline}</Typography.Text>
        <Button size="small" icon={<CaretRightOutlined />} disabled={!props.canPlay || props.playing} onClick={props.onPlay}>{copy.play}</Button>
        <Button size="small" icon={<PauseOutlined />} disabled={!props.playing} onClick={props.onPause}>{copy.pause}</Button>
      </Flex>
      <Flex gap={6} align="center">
        <span>{copy.frame}</span>
        <input type="number" aria-label={copy.currentFrame} min={1} max={Math.max(1, count)} disabled={!active} value={count ? frame + 1 : 0} style={{ width: 64 }}
          onChange={event => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) pick(Math.trunc(value) - 1) }} />
        <span>/ {count}</span>
        <Typography.Text type="secondary">{((times[frame] ?? 0) / 1000).toFixed(2)} / {(props.duration / 1000).toFixed(2)} s</Typography.Text>
      </Flex>
    </Flex>
  )
}

function FrameNumberRow({ copy, columns, frame, active }: { copy: GifComposerCopy; columns: number[]; frame: number; active: boolean }) {
  return (
    <div role="row" aria-rowindex={1} style={{ position: 'absolute', top: 0, left: 0, height: ROW, width: '100%' }}>
      <div role="columnheader" style={{ ...STICKY_LABEL, fontSize: 12, lineHeight: `${ROW}px` }}>{copy.layerFrame}</div>
      {columns.map(i => (
        <button key={i} type="button" role="columnheader" aria-label={copy.frameNumber(i + 1)} aria-current={i === frame ? 'true' : undefined} tabIndex={-1} data-frame={i}
          disabled={!active} style={{ ...cellStyle(LABEL + i * CELL, i === frame, false), fontSize: 11 }}>{i + 1}</button>
      ))}
    </div>
  )
}

interface LayerRowProps {
  copy: GifComposerCopy
  layer: ComposerLayer
  row: number
  sources: number[]
  times: number[]
  columns: number[]
  frame: number
  selected: boolean
  active: boolean
  pick: PickCell
}

function LayerRow({ copy, layer, row, sources, times, columns, frame, selected, active, pick }: LayerRowProps) {
  return (
    <div role="row" aria-rowindex={row + 2} style={{ position: 'absolute', top: (row + 1) * ROW, left: 0, height: ROW, width: '100%', opacity: layer.visible ? 1 : 0.45 }}>
      <button type="button" role="rowheader" tabIndex={-1} title={layer.name} disabled={!active} onClick={() => pick(frame, layer.id)}
        style={{ ...STICKY_LABEL, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: selected ? 700 : 400, border: 0 }}>
        {layer.name}
      </button>
      {columns.map(i => {
        const source = sources[i]
        const isNew = source >= 0 && (i === 0 || sources[i - 1] !== source)
        const state = source < 0 ? copy.emptyCell : isNew ? copy.sourceFrame(source + 1) : copy.heldFrame(source + 1)
        const cellSelected = selected && i === frame
        return (
          <button key={i} type="button" role="gridcell" aria-selected={cellSelected} aria-label={copy.cellLabel(layer.name, i + 1, state)} tabIndex={-1}
            disabled={!active} data-frame={i} data-layer-id={layer.id} title={`${state} · ${times[i]} ms`} style={cellStyle(LABEL + i * CELL, i === frame, cellSelected)}>
            <CellMark source={source} isNew={isNew} />
          </button>
        )
      })}
    </div>
  )
}

/** Frame-cell grid: rows are layers (top layer first), columns are output frames. Only visible columns render. */
export default function GifComposerTimeline(props: GifComposerTimelineProps) {
  const { copy, layers, times, frame, selectedId, disabled } = props
  const count = layers.length ? times.length : 0
  const active = !disabled && count > 0
  const sources = useMemo(() => layers.map(layer => times.map(time => frameAt({ ...layer, visible: true }, time))), [layers, times])
  const pick: PickCell = (target, layerId) => {
    if (active) props.onSelect(Math.max(0, Math.min(count - 1, target)), layerId)
  }
  const { scroller, columns, onScroll } = useTimelineViewport(count, frame)
  const onKeyDown = useTimelineKeyboard(active, layers, selectedId, frame, count, pick)
  const pointer = useTimelinePointer(active, pick)
  return (
    <section aria-label={copy.timeline} style={{ border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 8, padding: 8 }}>
      <TimelineHeader props={props} count={count} active={active} pick={pick} />
      <div ref={scroller} role="grid" aria-label={copy.timelineGrid} aria-rowcount={layers.length + 1} aria-colcount={count + 1} aria-disabled={!active}
        tabIndex={active ? 0 : -1} onKeyDown={onKeyDown} onScroll={event => onScroll(event.currentTarget.scrollLeft)} {...pointer}
        style={{ overflow: 'auto', position: 'relative', height: Math.min(190, (Math.max(1, layers.length) + 1) * ROW + 18), outlineOffset: 2 }}>
        <div style={{ position: 'relative', width: LABEL + Math.max(count, 8) * CELL, height: (layers.length + 1) * ROW }}>
          <FrameNumberRow copy={copy} columns={columns} frame={frame} active={active} />
          {layers.map((layer, row) => (
            <LayerRow key={layer.id} copy={copy} layer={layer} row={row} sources={sources[row]} times={times} columns={columns}
              frame={frame} selected={layer.id === selectedId} active={active} pick={pick} />
          ))}
          {!count && <Typography.Text type="secondary" style={{ position: 'absolute', left: LABEL + 8, top: ROW + 6 }}>{copy.timelineEmpty}</Typography.Text>}
        </div>
      </div>
      <Flex justify="space-between" wrap="wrap" style={{ fontSize: 12, marginTop: 4 }}>
        <Typography.Text type="secondary">{copy.legend}</Typography.Text>
        <Typography.Text type="secondary">{copy.keys}</Typography.Text>
      </Flex>
    </section>
  )
}
