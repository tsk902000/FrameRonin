import { useRef, useState } from 'react'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import { trimHistory } from './editorUtils'

export interface EditHistory {
  /** Undo steps available. */
  count: number
  /**
   * Replaces the frames as one undoable step. Consecutive commits with the same `series` key (for
   * example typing into one frame's delay) share a single step.
   */
  commit: (next: SequenceFrame[], series?: string) => void
  /** Restores the frames from before the last step. */
  undo: () => void
}

/** Undo snapshots plus the frame list they lead up to. */
interface Stack {
  head: SequenceFrame[]
  entries: SequenceFrame[][]
}

/**
 * Snapshot undo for every edit of the frame list (adjustments, removal, reorder and delays), so
 * restoring a snapshot never silently drops a newer edit. Snapshots only apply to the list they
 * were taken for: when the parent replaces the frames on its own (a new import or result), the
 * history starts over instead of offering to bring the old frames back.
 */
export function useEditHistory(frames: SequenceFrame[], change: (frames: SequenceFrame[]) => void,
  retain: (lists: readonly (readonly SequenceFrame[])[]) => void): EditHistory {
  const [stack, setStack] = useState<Stack>({ head: frames, entries: [] })
  const series = useRef<string | null>(null)
  const history = stack.head === frames ? stack.entries : []
  function commit(next: SequenceFrame[], key?: string) {
    const continues = key !== undefined && key === series.current && history.length > 0
    series.current = key ?? null
    const kept = continues ? history : trimHistory([...history, frames])
    setStack({ head: next, entries: kept })
    retain([next, ...kept])
    change(next)
  }
  function undo() {
    const previous = history[history.length - 1]
    if (!previous) return
    series.current = null
    setStack({ head: previous, entries: history.slice(0, -1) })
    change(previous)
  }
  return { count: history.length, commit, undo }
}
