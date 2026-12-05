// Painted vegetation and props of a Terrain Editor project: trees, shrubs, flowers and rocks placed by the plant brush (or
// carried over from a generated world), stored as positions relative to the terrain so a grid resize keeps them.
import { flowerTint, VEGETATION_COLORS, VEGETATION_SCALE } from './worldVegetation'
import { VEGETATION_KINDS, type VegetationInstance, type VegetationKind } from './worldTypes'

export const PLANT_KINDS = VEGETATION_KINDS
export type PlantKind = VegetationKind
/** The kind a brush places; 'mixed' picks a woodland mix and erases every kind. */
export type PlantBrushKind = PlantKind | 'mixed'
export const PLANT_BRUSH_KINDS: readonly PlantBrushKind[] = ['mixed', ...PLANT_KINDS]
export const MAX_PLANTS = 12_000
/** Plants per 100 m² the brush settles at (density slider bounds). */
export const MIN_PLANT_DENSITY = 0.2
export const MAX_PLANT_DENSITY = 20
/** Size factor bounds of a saved plant. */
export const MIN_PLANT_SCALE = 0.05
export const MAX_PLANT_SCALE = 20

/** One plant: kind, position as a fraction (0-1) of the terrain width along x and z, size factor and yaw in radians. */
export interface PlantInstance { kind: PlantKind; u: number; v: number; scale: number; rotation: number }

export interface PlantBrushSettings { kind: PlantBrushKind; density: number; erase: boolean }

/** Grid geometry the brush needs; `holes` keeps plants out of cut ground. */
export interface PlantGrid { side: number; span: number; holes?: Uint8Array }

const MIX: readonly [PlantKind, number][] = [['broadleaf', 0.38], ['conifer', 0.3], ['shrub', 0.22], ['rock', 0.1]]

function pickKind(kind: PlantBrushKind, roll: number): PlantKind {
  if (kind !== 'mixed') return kind
  let total = 0
  for (const [name, share] of MIX) {
    total += share
    if (roll < total) return name
  }
  return 'broadleaf'
}

const gridOf = (p: PlantInstance, side: number) => ({ x: p.u * (side - 1), z: p.v * (side - 1) })

/**
 * One dab of the plant brush at grid point (cx, cz) with a radius in cells. Painting adds plants until the brush area
 * holds about `density` plants per 100 m² (so repeated dabs settle instead of piling up); erasing removes the brush
 * kind (every kind for 'mixed'). Returns a new list; the input is not changed.
 */
export function paintPlants(plants: readonly PlantInstance[], grid: PlantGrid, cx: number, cz: number, radius: number,
  settings: PlantBrushSettings, random: () => number = Math.random): PlantInstance[] {
  const { side, span } = grid
  const inBrush = (p: PlantInstance) => { const g = gridOf(p, side); return Math.hypot(g.x - cx, g.z - cz) <= radius }
  if (settings.erase) return plants.filter(p => !(inBrush(p) && (settings.kind === 'mixed' || p.kind === settings.kind)))
  const step = span / (side - 1)
  const density = Math.min(MAX_PLANT_DENSITY, Math.max(MIN_PLANT_DENSITY, settings.density))
  const spacing = Math.sqrt(100 / density) / step
  const area = Math.PI * radius * radius * step * step
  const near = plants.filter(p => { const g = gridOf(p, side); return Math.hypot(g.x - cx, g.z - cz) <= radius + spacing })
    .map(p => gridOf(p, side))
  const added: PlantInstance[] = []
  const attempts = Math.min(400, Math.ceil(area * density / 100) * 3)
  for (let k = 0; k < attempts && plants.length + added.length < MAX_PLANTS; k++) {
    const angle = random() * Math.PI * 2, distance = Math.sqrt(random()) * radius
    const x = cx + Math.cos(angle) * distance, z = cz + Math.sin(angle) * distance
    if (x < 0 || z < 0 || x > side - 1 || z > side - 1) continue
    if (grid.holes?.[Math.round(z) * side + Math.round(x)]) continue
    if (near.some(g => Math.hypot(g.x - x, g.z - z) < spacing * 0.8)) continue
    const kind = pickKind(settings.kind, random())
    const [low, high] = VEGETATION_SCALE[kind]
    added.push({ kind, u: x / (side - 1), v: z / (side - 1), scale: low + (high - low) * random(), rotation: random() * Math.PI * 2 })
    near.push({ x, z })
  }
  return added.length ? [...plants, ...added] : [...plants]
}

/** Deterministic 0-1 value per plant index, so exported tints do not change between exports. */
function variation(index: number): number {
  let n = Math.imul(index + 1, 2654435761) >>> 0
  n = Math.imul(n ^ (n >>> 15), 2246822519) >>> 0
  return ((n ^ (n >>> 13)) >>> 0) / 4294967295
}

/** Height sampler (metres) for a terrain grid at local metres (x, z) with the origin at the centre. */
export type GroundAt = (x: number, z: number) => number

/** World vegetation instances (metres, centred on the terrain) for the Godot MultiMesh writer. */
export function plantsToVegetation(plants: readonly PlantInstance[], span: number, groundAt: GroundAt): VegetationInstance[] {
  return plants.map((p, i) => {
    const x = (p.u - 0.5) * span, z = (p.v - 0.5) * span, shade = 0.85 + variation(i) * 0.3
    const tint = p.kind === 'flower' ? flowerTint(variation(i)) : VEGETATION_COLORS[p.kind].map(c => Math.min(1, c * shade)) as [number, number, number]
    return { kind: p.kind, x, y: groundAt(x, z), z, rotation: p.rotation, scale: p.scale, tint }
  })
}

/** Plants for the editor from a generated world's vegetation (metres, centred). */
export function plantsFromVegetation(vegetation: readonly VegetationInstance[], span: number): PlantInstance[] {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return vegetation.slice(0, MAX_PLANTS).map(v => ({ kind: v.kind, u: clamp(v.x / span + 0.5), v: clamp(v.z / span + 0.5), scale: v.scale, rotation: v.rotation }))
}

// ---------- project file ----------

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits

/** Compact project form: [kind index, u, v, scale, rotation] per plant. */
export function plantsJson(plants: readonly PlantInstance[]): number[][] {
  return plants.map(p => [PLANT_KINDS.indexOf(p.kind), round(p.u, 5), round(p.v, 5), round(p.scale, 3), round(p.rotation, 3)])
}

const finite = (v: unknown, low: number, high: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high

/**
 * Validates the plants of a project file; throws on anything out of range. `kinds` is how many plant kinds the file's
 * format knows (kind indices below it): 4 before flowers (project version 3), all of PLANT_KINDS from version 4.
 */
export function readPlants(value: unknown, kinds: number = PLANT_KINDS.length): PlantInstance[] {
  const lastKind = Math.min(PLANT_KINDS.length, kinds) - 1
  if (!Array.isArray(value) || value.length > MAX_PLANTS) throw new Error('Invalid terrain paint: plants')
  return value.map(entry => {
    if (!Array.isArray(entry) || entry.length !== 5) throw new Error('Invalid terrain paint: plant')
    const [kind, u, v, scale, rotation] = entry as unknown[]
    if (!Number.isInteger(kind) || !finite(kind, 0, lastKind) || !finite(u, 0, 1) || !finite(v, 0, 1) ||
      !finite(scale, MIN_PLANT_SCALE, MAX_PLANT_SCALE) || !finite(rotation, -10, 10)) throw new Error('Invalid terrain paint: plant')
    return { kind: PLANT_KINDS[kind], u, v, scale, rotation }
  })
}

/** Plants per kind, for summaries. */
export function countPlants(plants: readonly PlantInstance[]): Record<PlantKind, number> {
  const counts = Object.fromEntries(PLANT_KINDS.map(kind => [kind, 0])) as Record<PlantKind, number>
  for (const p of plants) counts[p.kind] += 1
  return counts
}
