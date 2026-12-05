import { useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import {
  applyOverrides, generateTown, nearestStreetYaw,
  type BuildingOverride, type BuildingOverrides, type BuildingRecipe, type Town, type TownItem,
} from '../../lib/buildingGenerator'
import { dragToGround, paintTown, pickBuilding, type PaintResult, type Projection, type View } from './preview'

/**
 * Per-building placement on the town preview canvas, shared by the Building Generator and the Wuxia Dream town step:
 * click to select, drag to move (snapped, one edit per drag), R / Shift+R to rotate, Ctrl+Z / Ctrl+Y for undo and redo.
 * Edits are per-building overrides keyed by building id; a drag only reports its result when the pointer is released.
 */

/** Same range that readOverride accepts, so a dragged layout always loads again. */
export const PLACEMENT_LIMIT = 1000

type Drag = { id: string; pointer: number; start: [number, number]; origin: { x: number; z: number }; projection: Projection; moved: boolean; overrides: BuildingOverrides }

export interface TownPlacementOptions {
  /** The preview canvas the town is painted on and picked from. */
  canvas: RefObject<HTMLCanvasElement | null>
  recipe: BuildingRecipe
  overrides: BuildingOverrides
  /** Records one finished edit (a drag, a rotation or a field change). */
  onChange: (next: BuildingOverrides) => void
  view: View
  /** Grid step in metres for dragged positions; 0 keeps centimetres. */
  snap: number
  texture?: HTMLCanvasElement | null
  curvedEaves?: boolean
  /** Night preview ambient brightness in percent. */
  ambient?: number
  undo?: () => void
  redo?: () => void
}

export interface PointerHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void
  onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void
  onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void
  onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void
}

export interface TownPlacement {
  /** The town with the overrides (and any drag in progress) applied. */
  town: Town
  selected: TownItem | null
  select: (id: string | null) => void
  pointer: PointerHandlers
  patch: (change: BuildingOverride) => void
  reset: () => void
  rotate: (degrees: number) => void
  faceStreet: () => void
}

export const normaliseYaw = (deg: number): number => { const d = ((deg % 360) + 540) % 360 - 180; return Math.round((d === -180 ? 180 : d) * 100) / 100 }
const clampPosition = (v: number) => Math.max(-PLACEMENT_LIMIT, Math.min(PLACEMENT_LIMIT, v))
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

function canvasPoint(e: ReactPointerEvent<HTMLCanvasElement>): [number, number] {
  const r = e.currentTarget.getBoundingClientRect()
  return [(e.clientX - r.left) * e.currentTarget.width / r.width, (e.clientY - r.top) * e.currentTarget.height / r.height]
}

const withOverride = (overrides: BuildingOverrides, id: string, change: BuildingOverride): BuildingOverrides =>
  ({ ...overrides, [id]: { ...overrides[id], ...change } })

function useShortcuts(o: Pick<TownPlacementOptions, 'undo' | 'redo'>, rotate: (degrees: number) => void, hasSelection: boolean): void {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (typing(e.target)) return
    const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey
    if (mod && key === 'z' && !e.shiftKey && o.undo) { e.preventDefault(); o.undo() }
    else if (mod && (key === 'y' || (key === 'z' && e.shiftKey)) && o.redo) { e.preventDefault(); o.redo() }
    else if (key === 'r' && !mod && !e.altKey && hasSelection) { e.preventDefault(); rotate(e.shiftKey ? 15 : 90) }
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}

function useDrag(o: TownPlacementOptions, town: Town, painted: RefObject<PaintResult | null>, select: (id: string | null) => void) {
  const drag = useRef<Drag | null>(null)
  const [dragged, setDragged] = useState<BuildingOverrides | null>(null)
  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!painted.current || e.button !== 0) return
    const [x, y] = canvasPoint(e)
    const id = pickBuilding(painted.current, x, y), building = town.buildings.find(b => b.id === id)
    select(id)
    if (!building) return
    drag.current = { id: building.id, pointer: e.pointerId, start: [x, y], origin: { x: building.x, z: building.z }, projection: painted.current.projection, moved: false, overrides: o.overrides }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const [x, y] = canvasPoint(e)
    if (!d.moved && Math.hypot(x - d.start[0], y - d.start[1]) < 3) return
    const { dx, dz } = dragToGround(d.projection, x - d.start[0], y - d.start[1])
    const snapTo = (v: number) => clampPosition(o.snap ? Math.round(v / o.snap) * o.snap : Math.round(v * 100) / 100)
    const overrides = withOverride(o.overrides, d.id, { x: snapTo(d.origin.x + dx), z: snapTo(d.origin.z + dz) })
    drag.current = { ...d, moved: true, overrides }
    setDragged(overrides)
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    setDragged(null)
    if (d.moved) o.onChange(d.overrides)
  }
  return { drag, dragged, pointer: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } }
}

export function useTownPlacement(o: TownPlacementOptions): TownPlacement {
  const { canvas } = o, painted = useRef<PaintResult | null>(null)
  const [selectedId, select] = useState<string | null>(null)
  const base = useMemo(() => generateTown(o.recipe), [o.recipe])
  const placed = useMemo(() => applyOverrides(base, o.recipe, o.overrides), [base, o.recipe, o.overrides])
  const selected = placed.buildings.find(b => b.id === selectedId) ?? null
  const { drag, dragged, pointer } = useDrag(o, placed, painted, select)
  const town = useMemo(() => dragged ? applyOverrides(base, o.recipe, dragged) : placed, [base, o.recipe, dragged, placed])
  const shown = selected?.id ?? null
  useEffect(() => {
    if (canvas.current) painted.current = paintTown(canvas.current, town, o.view, { texture: o.texture, selected: shown, projection: drag.current?.projection, curvedEaves: o.curvedEaves, ambient: o.ambient })
  }, [canvas, town, o.view, o.texture, shown, o.curvedEaves, o.ambient, drag])
  const patch = (change: BuildingOverride) => { if (selected) o.onChange(withOverride(o.overrides, selected.id, change)) }
  const reset = () => { if (selected) o.onChange(Object.fromEntries(Object.entries(o.overrides).filter(([id]) => id !== selected.id))) }
  const rotate = (degrees: number) => { if (selected) patch({ rotY: normaliseYaw(selected.rotY + degrees) }) }
  const faceStreet = () => {
    const yaw = selected ? nearestStreetYaw(placed.streets, selected.x, selected.z) : null
    if (yaw !== null) patch({ rotY: yaw })
  }
  useShortcuts(o, rotate, !!selected)
  return { town, selected, select, pointer, patch, reset, rotate, faceStreet }
}
