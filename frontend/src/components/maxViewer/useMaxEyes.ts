import { useMemo, useState } from 'react'
import {
  applyEyes, DEFAULT_EYE_STYLE, detectMaxHeads, EYE_CELL, maxEyeClips, planEyes,
  type EyeCellOverride, type EyeCellPlan, type EyeFacing, type EyeSettings, type EyeStyle, type HeadBox, type MaxEyeClip,
} from '../../lib/maxEyes'

export interface MaxEyes {
  /** Standard clips of the sheet; empty when the image is not a Max+1 / Max+2 sheet. */
  clips: MaxEyeClip[]
  active: boolean
  setActive: (active: boolean) => void
  settings: EyeSettings
  setStyle: (style: EyeStyle) => void
  setNudge: (nudge: EyeSettings['nudge']) => void
  setFacing: (clip: string, facing: EyeFacing) => void
  plans: EyeCellPlan[]
  selected: EyeCellPlan | null
  /** Select the cell under a sheet pixel. */
  select: (x: number, y: number) => void
  /** Merge a per-cell change, or drop the cell's overrides with null. */
  changeCell: (key: string, change: Partial<EyeCellOverride> | null) => void
  /** Image with the eyes drawn, while active. */
  preview: ImageData | null
  painted: number
}

interface CellState { item: unknown; cells: Record<string, EyeCellOverride>; selected: string | null }

const NO_HEADS: ReadonlyMap<string, HeadBox | null> = new Map()
const NO_CELLS: Record<string, EyeCellOverride> = {}

/** Add-eyes state for the item on screen: global style and facings persist, per-cell edits belong to one item. */
export function useMaxEyes(image: ImageData | null, item: unknown): MaxEyes {
  const [active, setActive] = useState(false)
  const [style, setStyle] = useState<EyeStyle>(DEFAULT_EYE_STYLE)
  const [nudge, setNudge] = useState({ dx: 0, dy: 0 })
  const [facings, setFacings] = useState<Record<string, EyeFacing>>({})
  const [cellState, setCellState] = useState<CellState>({ item: undefined, cells: {}, selected: null })
  const own = cellState.item === item
  const cells = own ? cellState.cells : NO_CELLS
  const width = image?.width ?? 0, height = image?.height ?? 0
  const clips = useMemo(() => maxEyeClips(width, height) ?? [], [width, height])
  const heads = useMemo(() => active && image && clips.length ? detectMaxHeads(image, clips) : NO_HEADS, [active, image, clips])
  const settings = useMemo<EyeSettings>(() => ({ style, nudge, facings, cells }), [style, nudge, facings, cells])
  const plans = useMemo(() => planEyes(clips, heads, settings), [clips, heads, settings])
  const drawn = useMemo(() => active && image && clips.length ? applyEyes(image, plans, settings) : null, [active, image, clips, plans, settings])
  const selectedKey = own ? cellState.selected : null
  const update = (change: (state: Omit<CellState, 'item'>) => Omit<CellState, 'item'>) =>
    setCellState(current => ({ item, ...change(current.item === item ? current : { cells: NO_CELLS, selected: null }) }))
  return {
    clips, active, setActive, settings, setStyle, setNudge, plans, preview: drawn?.image ?? null, painted: drawn?.painted ?? 0,
    setFacing: (clip, facing) => setFacings(current => ({ ...current, [clip]: facing })),
    selected: plans.find(plan => plan.key === selectedKey) ?? null,
    select: (x, y) => {
      const key = `${Math.floor(y / EYE_CELL)},${Math.floor(x / EYE_CELL)}`
      if (plans.some(plan => plan.key === key)) update(state => ({ ...state, selected: key }))
    },
    changeCell: (key, change) => update(state => {
      const rest = Object.fromEntries(Object.entries(state.cells).filter(([name]) => name !== key))
      if (!change) return { ...state, cells: rest }
      const previous = state.cells[key] ?? { dx: 0, dy: 0 }
      return { ...state, cells: { ...rest, [key]: { ...previous, ...change } } }
    }),
  }
}
