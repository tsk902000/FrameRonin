import { useCallback, useMemo, useState } from 'react'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import { sampleSelection, type SamplingRatio } from '../../lib/sequenceSelection'

export interface FrameSelection {
  selected: boolean[]
  indices: number[]
  excludedIndices: number[]
  setMany: (indices: readonly number[], value: boolean) => void
  selectAll: () => void
  clear: () => void
  sample: (ratio: SamplingRatio) => void
  /** Carries exclusions over to frames that replace `previous` one-for-one (same order). */
  carryOver: (previous: readonly SequenceFrame[], next: readonly SequenceFrame[]) => void
  /** Forgets exclusions of canvases that are no longer in any of `lists` (current frames and undo history). */
  retain: (lists: readonly (readonly SequenceFrame[])[]) => void
}

/**
 * Selection is keyed by frame canvas, so reordering, deleting or undoing keeps each frame's state.
 * New frames start selected.
 */
export function useFrameSelection(frames: readonly SequenceFrame[], initialExcluded: readonly number[] = []): FrameSelection {
  const [excluded, setExcluded] = useState<ReadonlySet<HTMLCanvasElement>>(
    () => new Set(initialExcluded.flatMap(index => frames[index] ? [frames[index].canvas] : [])))
  const selected = useMemo(() => frames.map(frame => !excluded.has(frame.canvas)), [frames, excluded])
  const indices = useMemo(() => selected.flatMap((value, index) => value ? [index] : []), [selected])
  const excludedIndices = useMemo(() => selected.flatMap((value, index) => value ? [] : [index]), [selected])
  const setMany = useCallback((targets: readonly number[], value: boolean) => setExcluded(previous => {
    const next = new Set(previous)
    for (const index of targets) {
      const canvas = frames[index]?.canvas
      if (!canvas) continue
      if (value) next.delete(canvas)
      else next.add(canvas)
    }
    return next
  }), [frames])
  const selectAll = useCallback(() => setExcluded(previous => {
    const next = new Set(previous)
    for (const frame of frames) next.delete(frame.canvas)
    return next
  }), [frames])
  const clear = useCallback(() => setExcluded(previous => new Set([...previous, ...frames.map(frame => frame.canvas)])), [frames])
  const sample = useCallback((ratio: SamplingRatio) => {
    const kept = new Set(sampleSelection(indices, ratio))
    setMany(indices.filter(index => !kept.has(index)), false)
  }, [indices, setMany])
  const carryOver = useCallback((previous: readonly SequenceFrame[], next: readonly SequenceFrame[]) => setExcluded(current => {
    const updated = new Set(current)
    previous.forEach((frame, index) => { if (current.has(frame.canvas) && next[index]) updated.add(next[index].canvas) })
    return updated
  }), [])
  const retain = useCallback((lists: readonly (readonly SequenceFrame[])[]) => setExcluded(current => {
    const alive = new Set(lists.flatMap(list => list.map(frame => frame.canvas)))
    const kept = new Set([...current].filter(canvas => alive.has(canvas)))
    return kept.size === current.size ? current : kept
  }), [])
  return { selected, indices, excludedIndices, setMany, selectAll, clear, sample, carryOver, retain }
}
