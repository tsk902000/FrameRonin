import { useCallback, useState } from 'react'
import { clonePlacement, fitPlacements, makeId } from '../../lib/layerComposer/geometry'
import type { LayerKind, Placement } from '../../lib/layerComposer/types'

/** Weapon and effect placements for every frame, with an undo history of whole snapshots. */

const HISTORY_LIMIT = 80

export interface PlacementLists {
  placements: Placement[]
  effectPlacements: Placement[]
}

interface HistoryState {
  present: PlacementLists
  past: PlacementLists[]
}

const EMPTY: HistoryState = { present: { placements: [], effectPlacements: [] }, past: [] }

function keyOf(kind: LayerKind): keyof PlacementLists {
  return kind === 'effect' ? 'effectPlacements' : 'placements'
}

export interface PlacementHistory {
  lists: PlacementLists
  canUndo: boolean
  /** Replaces one layer list (fitted to `frameCount`); `record` pushes an undo step first. */
  edit: (kind: LayerKind, frameCount: number, change: (list: Placement[]) => Placement[], record?: boolean) => void
  undo: () => void
  reset: (lists: PlacementLists) => void
}

export function usePlacementHistory(): PlacementHistory {
  const [state, setState] = useState<HistoryState>(EMPTY)
  const edit = useCallback((kind: LayerKind, frameCount: number, change: (list: Placement[]) => Placement[], record = true) => {
    if (frameCount <= 0) return
    setState(current => {
      const key = keyOf(kind)
      const next = { ...current.present, [key]: change(fitPlacements(current.present[key], frameCount)) }
      return { present: next, past: record ? [...current.past, current.present].slice(-HISTORY_LIMIT) : current.past }
    })
  }, [])
  const undo = useCallback(() => {
    setState(current => (current.past.length ? { present: current.past[current.past.length - 1], past: current.past.slice(0, -1) } : current))
  }, [])
  const reset = useCallback((lists: PlacementLists) => setState({ present: lists, past: [] }), [])
  return { lists: state.present, canUndo: state.past.length > 0, edit, undo, reset }
}

/** Occlusion copied with fresh ids so frames never share stroke objects. */
export function copyOcclusion(from: Placement, to: Placement): Placement {
  const source = clonePlacement(from)
  return {
    ...to,
    behind: source.behind,
    rects: source.rects.map(rect => ({ ...rect, id: makeId('rect') })),
    strokes: source.strokes.map(stroke => ({ ...stroke, id: makeId('stroke') })),
  }
}
