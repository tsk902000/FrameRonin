import { useEffect, useRef, useState } from 'react'
import { Button, Flex, InputNumber, Typography } from 'antd'
import type { ReskinSource } from '../../lib/reskin'
import {
  LOCAL_GRID_LIMIT, LOCAL_RESULT_KINDS, localResultSource, type LocalGrid, type LocalResultHandoff, type LocalResultKind,
} from '../../lib/reskinLocalSources'
import type { ReskinCopy } from './copy'

export interface LocalResultSourceProps {
  disabled: boolean
  remainingFrames: number
  maxCell: number
  onAdd: (source: ReskinSource) => void
  onError: (message: string) => void
  copy: ReskinCopy
  /** A sheet handed over by another tool; it is added once when the panel mounts. */
  initial?: LocalResultHandoff
}

/** Add a Max+1 / Max+2 / NPC 2000 or one-image result made locally as a reskin source (no bundled sheets). */
export default function LocalResultSource({ disabled, remainingFrames, maxCell, onAdd, onError, copy, initial }: LocalResultSourceProps) {
  const [kind, setKind] = useState<LocalResultKind>(initial?.kind ?? 'max1')
  const [grid, setGrid] = useState<LocalGrid>(initial?.grid ?? { columns: 4, rows: 4 })
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const handedOver = useRef(false)
  async function add(file: File, as: LocalResultKind = kind, layout: LocalGrid = grid) {
    setBusy(true)
    try { onAdd(await localResultSource(file, as, layout, remainingFrames, maxCell)) }
    catch (cause) { onError((cause instanceof Error ? cause.message : String(cause)) + ' ' + copy.localHelp) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (!initial || handedOver.current) return
    handedOver.current = true
    void add(initial.file, initial.kind, initial.grid)
    // Only the hand-off present at mount is added; later prop changes are ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const setAxis = (axis: 'columns' | 'rows', value: number | null) =>
    setGrid(current => ({ ...current, [axis]: Math.max(1, Math.min(LOCAL_GRID_LIMIT, Math.round(value ?? 1))) }))
  return <details open={initial ? true : undefined}>
    <summary>{copy.local}</summary>
    <Flex vertical gap={6} style={{ marginTop: 6 }}>
      <Typography.Text type="secondary">{copy.localHelp}</Typography.Text>
      <Flex gap={12} align="center" wrap>
        <label>{copy.localKind} <select value={kind} disabled={disabled || busy} onChange={e => setKind(e.target.value as LocalResultKind)}>
          {LOCAL_RESULT_KINDS.map(value => <option key={value} value={value}>{copy.localKinds[value]}</option>)}
        </select></label>
        {kind === 'grid' && (['columns', 'rows'] as const).map(axis => <label key={axis}>{copy[axis]} <InputNumber aria-label={copy[axis]}
          min={1} max={LOCAL_GRID_LIMIT} precision={0} value={grid[axis]} disabled={disabled || busy} onChange={value => setAxis(axis, value)} /></label>)}
        <Button disabled={disabled || busy} onClick={() => input.current?.click()}>{copy.localFile}</Button>
        <input ref={input} type="file" accept="image/png" hidden aria-label={copy.localFile} onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void add(file)
        }} />
      </Flex>
    </Flex>
  </details>
}
