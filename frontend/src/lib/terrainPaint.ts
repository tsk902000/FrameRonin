// Paint layers of a Terrain Editor project: material slots, colour tint, wetness, holes and named regions.
// Every layer stores one value per height sample (row-major, side × side).
import type { Terrain } from './terrain'
import type { PlantInstance } from './terrainPlants'

/** Material slots a terrain may hold; slots 17-32 need project format 5 and a control-map texture array in Godot. */
export const MAX_SLOTS = 32
/** Slots a format 2, 3 or 4 project (and a Wuxia version 2 terrain) may hold. */
export const LEGACY_MAX_SLOTS = 16
export const DEFAULT_SLOT_COUNT = 8
export const MAX_REGIONS = 64
export const MAX_NAME_LENGTH = 48
export const MIN_TILE_METRES = 0.25
export const MAX_TILE_METRES = 1024
/** Fraction by which a fully wet sample darkens its colour (preview, GLB and the Godot shader). */
export const WET_DARKEN = 0.45

export type Rgb = [number, number, number]

export interface MaterialSlot {
  name: string
  /** sRGB preview colour; Godot also uses it as the albedo when the slot has no texture. */
  color: Rgb
  /** Square PNG data URL meant to tile. */
  texture?: string
  /** Metres covered by one texture repeat. */
  tile: number
}

/** Rectangle of height samples, inclusive on both ends. */
export interface TerrainRegion { id: string; name: string; x0: number; z0: number; x1: number; z1: number }

export interface TerrainPaint {
  slots: MaterialSlot[]
  /** Slot index per sample. */
  material: Uint8Array
  /** Straight (not premultiplied) RGB tint colour and its blend amount (0-255) per sample. */
  tint: Uint8Array
  /** 0 dry to 255 soaked per sample. */
  wetness: Uint8Array
  /** 1 where the sample is cut out of the mesh and the collision. */
  holes: Uint8Array
  regions: TerrainRegion[]
  /** Painted trees, shrubs and rocks (positions relative to the terrain, so they need no resampling). */
  plants: PlantInstance[]
}

export type PaintBrush = 'material' | 'tint' | 'wetness' | 'hole'
export const PAINT_BRUSHES: readonly PaintBrush[] = ['material', 'tint', 'wetness', 'hole']
export interface PaintSettings { slot: number; color: Rgb; erase: boolean }
type LayerKey = 'material' | 'tint' | 'wetness' | 'holes'
const LAYER_OF: Readonly<Record<PaintBrush, LayerKey>> = { material: 'material', tint: 'tint', wetness: 'wetness', hole: 'holes' }

export const DEFAULT_SLOT_NAMES: readonly string[] = ['Lowland', 'Upland', 'Summit', 'Rock', 'Sand', 'Soil', 'Snow', 'Path']
const EXTRA_COLORS: readonly Rgb[] = [[122, 118, 112], [214, 192, 142], [110, 84, 60], [238, 241, 246], [160, 146, 124]]
const STEEP_SLOPE = 0.9

/** Eight slots: the three surface palette stops, then rock, sand, soil, snow and path. */
export function defaultSlots(stops: readonly (readonly number[])[], names: readonly string[] = DEFAULT_SLOT_NAMES): MaterialSlot[] {
  const colors: Rgb[] = [...stops.slice(0, 3).map(s => [s[0], s[1], s[2]] as Rgb), ...EXTRA_COLORS.map(c => [...c] as Rgb)]
  return colors.map((color, i) => ({ name: (names[i] ?? DEFAULT_SLOT_NAMES[i]).slice(0, MAX_NAME_LENGTH), color, tile: 8 }))
}

/**
 * Lowland, upland or summit by height; rock where the slope is steeper than about 42 degrees. Indices are
 * clamped to the last of `slotCount` slots.
 */
export function autoMaterials({ side, heights, span, relief }: Terrain, slotCount = DEFAULT_SLOT_COUNT): Uint8Array {
  const last = Math.max(0, slotCount - 1)
  const out = new Uint8Array(side * side)
  const rise = relief / (2 * span / (side - 1))
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    const i = z * side + x, h = heights[i]
    const dx = (heights[z * side + Math.min(side - 1, x + 1)] - heights[z * side + Math.max(0, x - 1)]) * rise
    const dz = (heights[Math.min(side - 1, z + 1) * side + x] - heights[Math.max(0, z - 1) * side + x]) * rise
    out[i] = Math.min(last, Math.hypot(dx, dz) > STEEP_SLOPE ? 3 : h < 0.35 ? 0 : h < 0.7 ? 1 : 2)
  }
  return out
}

export function createPaint(t: Terrain, stops: readonly (readonly number[])[], names?: readonly string[]): TerrainPaint {
  const cells = t.side * t.side
  return {
    slots: defaultSlots(stops, names), material: autoMaterials(t), tint: new Uint8Array(cells * 4),
    wetness: new Uint8Array(cells), holes: new Uint8Array(cells), regions: [], plants: [],
  }
}

/** Copies the layer a brush writes so a stroke can change it without touching undo snapshots. */
export function forStroke(paint: TerrainPaint, brush: PaintBrush): TerrainPaint {
  const key = LAYER_OF[brush]
  return { ...paint, [key]: paint[key].slice() }
}

function forEachInBrush(side: number, cx: number, cz: number, radius: number, visit: (i: number, falloff: number) => void): void {
  for (let z = Math.max(0, Math.ceil(cz - radius)); z <= Math.min(side - 1, Math.floor(cz + radius)); z++) {
    for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(side - 1, Math.floor(cx + radius)); x++) {
      const falloff = 1 - Math.hypot(x - cx, z - cz) / radius
      if (falloff > 0) visit(z * side + x, falloff)
    }
  }
}

const mixByte = (from: number, to: number, weight: number) => Math.round(from + (to - from) * Math.min(1, weight))

/**
 * Lays `color` over sample i's tint with coverage `weight` ("over" compositing). The stored RGB stays a straight
 * colour, so base × (1 - amount) + rgb × amount (paintColors and the Godot shader) moves towards the tint.
 */
function tintOver(tint: Uint8Array, i: number, color: Rgb, weight: number): void {
  const o = i * 4, w = Math.min(1, weight), a = tint[o + 3] / 255
  const covered = a + (1 - a) * w
  for (let c = 0; c < 3; c++) tint[o + c] = a === 0 ? color[c] : Math.round((tint[o + c] * a * (1 - w) + color[c] * w) / covered)
  tint[o + 3] = Math.round(covered * 255)
}

/**
 * Applies one dab to a stroke copy (see forStroke). Material and hole brushes are hard-edged; tint and
 * wetness fade towards the rim and build up with strength.
 */
export function applyPaint(paint: TerrainPaint, side: number, cx: number, cz: number, brush: PaintBrush, radius: number, strength: number, s: PaintSettings): void {
  const { material, holes, wetness, tint } = paint
  const slot = Math.min(paint.slots.length - 1, Math.max(0, s.slot))
  forEachInBrush(side, cx, cz, radius, (i, falloff) => {
    const weight = strength * falloff
    if (brush === 'material') material[i] = slot
    else if (brush === 'hole') holes[i] = s.erase ? 0 : 1
    else if (brush === 'wetness') wetness[i] = mixByte(wetness[i], s.erase ? 0 : 255, weight)
    else if (s.erase) tint[i * 4 + 3] = mixByte(tint[i * 4 + 3], 0, weight)
    else tintOver(tint, i, s.color, weight)
  })
}

export const countHoles = (paint: TerrainPaint | undefined): number => paint ? paint.holes.reduce((n, h) => n + h, 0) : 0
/** True when a tint or wetness layer holds any non-zero amount. */
export const tintUsed = (paint: Pick<TerrainPaint, 'tint'>): boolean => paint.tint.some((v, i) => i % 4 === 3 && v > 0)
export const wetnessUsed = (paint: Pick<TerrainPaint, 'wetness'>): boolean => paint.wetness.some(v => v > 0)

/** sRGB colour (0-255, 3 per sample) of every sample: slot colour, then tint, then wetness. */
export function paintColors(paint: TerrainPaint): Float32Array {
  const { material, tint, wetness, slots } = paint
  const out = new Float32Array(material.length * 3)
  for (let i = 0; i < material.length; i++) {
    const base = (slots[material[i]] ?? slots[0]).color, amount = tint[i * 4 + 3] / 255
    const dry = 1 - WET_DARKEN * wetness[i] / 255
    for (let c = 0; c < 3; c++) out[i * 3 + c] = (base[c] + (tint[i * 4 + c] - base[c]) * amount) * dry
  }
  return out
}

/** Nearest-sample copy of every layer onto a new grid; region rectangles are scaled to match. */
export function resamplePaint(paint: TerrainPaint, from: number, to: number): TerrainPaint {
  if (from === to) return paint
  const scale = (from - 1) / (to - 1)
  const pick = (layer: Uint8Array, channels: number) => {
    const out = new Uint8Array(to * to * channels)
    for (let z = 0; z < to; z++) for (let x = 0; x < to; x++) {
      const source = Math.round(z * scale) * from + Math.round(x * scale)
      out.set(layer.subarray(source * channels, source * channels + channels), (z * to + x) * channels)
    }
    return out
  }
  const map = (v: number) => Math.min(to - 1, Math.round(v / scale))
  return {
    ...paint, material: pick(paint.material, 1), tint: pick(paint.tint, 4), wetness: pick(paint.wetness, 1), holes: pick(paint.holes, 1),
    regions: paint.regions.map(r => ({ ...r, x0: map(r.x0), z0: map(r.z0), x1: map(r.x1), z1: map(r.z1) })),
  }
}

// ---------- slots ----------

export function updateSlot(paint: TerrainPaint, index: number, patch: Partial<MaterialSlot>): TerrainPaint {
  return { ...paint, slots: paint.slots.map((slot, i) => i === index ? { ...slot, ...patch } : slot) }
}

export function addSlot(paint: TerrainPaint, name: string): TerrainPaint {
  if (paint.slots.length >= MAX_SLOTS) return paint
  const color: Rgb = [128, 128, 128]
  return { ...paint, slots: [...paint.slots, { name: name.slice(0, MAX_NAME_LENGTH), color, tile: 8 }] }
}

/** Drops the last slot; samples painted with it fall back to slot 1. */
export function removeLastSlot(paint: TerrainPaint): TerrainPaint {
  if (paint.slots.length <= 1) return paint
  const last = paint.slots.length - 1
  return { ...paint, slots: paint.slots.slice(0, last), material: paint.material.map(m => m >= last ? 0 : m) }
}

// ---------- regions ----------

export interface GridPoint { x: number; z: number }

/** Inclusive sample rectangle spanned by two pointer positions, clamped to the grid. */
export function regionRect(a: GridPoint, b: GridPoint, side: number): Pick<TerrainRegion, 'x0' | 'z0' | 'x1' | 'z1'> {
  const clamp = (v: number) => Math.min(side - 1, Math.max(0, Math.round(v)))
  return { x0: clamp(Math.min(a.x, b.x)), z0: clamp(Math.min(a.z, b.z)), x1: clamp(Math.max(a.x, b.x)), z1: clamp(Math.max(a.z, b.z)) }
}

export function addRegion(paint: TerrainPaint, rect: Pick<TerrainRegion, 'x0' | 'z0' | 'x1' | 'z1'>, name: string): TerrainPaint {
  if (paint.regions.length >= MAX_REGIONS) return paint
  const next = paint.regions.reduce((n, r) => Math.max(n, Number(r.id.slice(1)) || 0), 0) + 1
  return { ...paint, regions: [...paint.regions, { id: `r${next}`, name: name.slice(0, MAX_NAME_LENGTH), ...rect }] }
}

export function renameRegion(paint: TerrainPaint, id: string, name: string): TerrainPaint {
  return { ...paint, regions: paint.regions.map(r => r.id === id ? { ...r, name: name.slice(0, MAX_NAME_LENGTH) } : r) }
}

export function removeRegion(paint: TerrainPaint, id: string): TerrainPaint {
  return { ...paint, regions: paint.regions.filter(r => r.id !== id) }
}

/** Name of the last region containing grid point (gx, gz), or '' when none does. */
export function regionAt(paint: TerrainPaint, gx: number, gz: number): string {
  const hits = paint.regions.filter(r => gx >= r.x0 && gx <= r.x1 && gz >= r.z0 && gz <= r.z1)
  return hits.at(-1)?.name ?? ''
}
