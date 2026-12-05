import { retile, wangCells, wangVertices, type AutoRule, type TileAlias } from './autotiles'
import { paintTerrain, terrainPaintFor, type TerrainContext, type TerrainPaint, type TerrainRelation } from './tileTerrain'
import type { PropPlacement } from './tileProps'

export const EMPTY_CELL = -1
export const TILE_MAP_MAX_LAYERS = 16
export const TILE_MAP_MAX_BRUSH = 8
export const TILE_MAP_MAX_VARIANTS = 16
export const TILE_LAYER_NAME_LENGTH = 64

export interface TileLayer {
  id: string
  name: string
  visible: boolean
  cells: number[]
  /** Decoration layer: holds raw tiles and is never autotiled, even when the map has a rule. */
  raw?: boolean
  /** Props stamped on this layer, kept linked so painting over one cell removes the whole prop. */
  placements?: readonly PropPlacement[]
}

/** Base tile index → alternative tile indices picked per cell when the map is drawn or exported. */
export type TileVariations = Readonly<Record<number, readonly number[]>>

/**
 * Base tile index → integer pick weight per tile of its group (the base included). A missing entry weighs
 * 1, so groups without weights pick every tile equally often.
 */
export type TileVariationWeights = Readonly<Record<number, Readonly<Record<number, number>>>>

export const TILE_VARIATION_MAX_WEIGHT = 1000
export const DEFAULT_VARIATION_WEIGHT = 1

export type PaintAction =
  | { kind: 'tile'; tile: number }
  | { kind: 'erase' }
  | { kind: 'base' }
  | { kind: 'border'; relation?: TerrainRelation }

export interface PaintRule {
  columns: number
  rule?: AutoRule
  /** Pure border-terrain tile of a two-terrain relation. */
  fill?: number
  /** Proxy tiles: placed as themselves and kept while the tile they stand for still fits. */
  alias?: TileAlias
  /** Terrain relation sets of a map without a whole-atlas rule: painting a set's tile autotiles that set. */
  terrain?: TerrainContext
}

let layerCounter = 0

export function newLayerId(): string {
  layerCounter += 1
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)
  return `layer-${layerCounter}-${random}`
}

export function createLayer(name: string, size: number, fillValue = EMPTY_CELL): TileLayer {
  return { id: newLayerId(), name: name.slice(0, TILE_LAYER_NAME_LENGTH), visible: true, cells: Array<number>(size).fill(fillValue) }
}

/** A decoration layer: raw tiles that the map's autotile rule never touches. */
export function createRawLayer(name: string, cells: readonly number[]): TileLayer {
  return { id: newLayerId(), name: name.slice(0, TILE_LAYER_NAME_LENGTH), visible: true, cells: [...cells], raw: true }
}

function sameCells(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

/**
 * Paint Wang 16 corners. Brushed cells take the action's terrain on all four corners; with a
 * relation (`fill`), neighbours left without base corners become border tiles and only the
 * erased cells become empty.
 */
function paintWang(cells: readonly number[], positions: readonly number[], action: PaintAction, rule: PaintRule) {
  const { columns, fill, alias } = rule
  const resolved = alias ? cells.map(cell => alias[cell] ?? cell) : cells
  const vertices = wangVertices(resolved, columns)
  const stride = columns + 1
  const value = action.kind === 'base' || action.kind === 'tile' ? 1 : 0
  const override = new Map<number, number>()
  for (const position of positions) {
    const x = position % columns, y = Math.floor(position / columns)
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) vertices[(y + dy) * stride + x + dx] = value
    if (action.kind === 'border') override.set(position, 0)
    if (action.kind === 'erase') override.set(position, EMPTY_CELL)
  }
  const next = wangCells(resolved, vertices, columns, override, fill)
  return alias ? next.map((tile, index) => alias[cells[index]] === tile ? cells[index] : tile) : next
}

function paintBlob(cells: readonly number[], positions: readonly number[], action: PaintAction, rule: PaintRule & { rule: AutoRule }) {
  const next = [...cells]
  const target = (cell: number) => rule.alias?.[cell] ?? cell
  for (const position of positions) {
    const current = next[position]
    if (action.kind === 'erase') next[position] = EMPTY_CELL
    else if (action.kind === 'border') {
      if (rule.fill !== undefined) next[position] = rule.fill
    } else if (current < 0 || target(current) === rule.fill) next[position] = 0
  }
  return retile(next, rule.columns, rule.rule, rule.fill, rule.alias)
}

function paintRule(cells: number[], positions: readonly number[], action: PaintAction, rule: PaintRule & { rule: AutoRule }) {
  if (action.kind === 'tile') {
    // A proxy tile is placed as itself; the rule keeps it while the tile it stands for still fits.
    const next = [...cells]
    for (const position of positions) next[position] = action.tile
    return retile(next, rule.columns, rule.rule, rule.fill, rule.alias)
  }
  return rule.rule === 'wang16' ? paintWang(cells, positions, action, rule) : paintBlob(cells, positions, action, rule)
}

function terrainAction(action: PaintAction, terrain: TerrainContext): TerrainPaint | null {
  if (action.kind === 'erase') return { kind: 'erase' }
  if (action.kind === 'tile') return terrainPaintFor(action.tile, terrain)
  return action.kind === 'border' && action.relation ? { kind: 'border', relation: action.relation } : null
}

/** Apply one paint action to the given cell positions and return new cells (or the same array if nothing changed). */
export function applyPaint(cells: number[], positions: readonly number[], action: PaintAction, rule: PaintRule): number[] {
  if (!positions.length) return cells
  let next: number[]
  if (rule.rule) next = paintRule(cells, positions, action, { ...rule, rule: rule.rule })
  else if (rule.terrain?.relations.length) {
    const paint = terrainAction(action, rule.terrain)
    if (!paint) return cells
    next = paintTerrain(cells, positions, paint, rule.columns, rule.terrain)
  } else {
    if (action.kind === 'border' || action.kind === 'base') return cells
    const value = action.kind === 'tile' ? action.tile : EMPTY_CELL
    next = [...cells]
    for (const position of positions) next[position] = value
  }
  return sameCells(cells, next) ? cells : next
}

interface RuleState {
  rule?: AutoRule
  /** Pure border-terrain tile of the state's two-terrain relation. */
  fill?: number
}

/**
 * Convert painted cells when a map switches to another rule or relation. Occupied cells become the
 * painted terrain, cells holding the old border fill keep meaning "border terrain" (or become empty
 * when the new rule has no relation).
 */
export function convertRuleCells(cells: readonly number[], columns: number, from: RuleState, to: RuleState & { rule: AutoRule }): number[] {
  if (from.rule === to.rule && from.fill === to.fill) return retile([...cells], columns, to.rule, to.fill)
  const oldFill = (cell: number) => from.fill !== undefined && cell === from.fill
  if (to.rule === 'wang16') {
    const border = to.fill === undefined ? EMPTY_CELL : 0
    // Wang cells already encode their corners; other rules only say "this cell is painted".
    if (from.rule === 'wang16') return retile(cells.map(cell => cell === 0 ? border : cell), columns, to.rule)
    return retile(cells.map(cell => cell < 0 ? EMPTY_CELL : oldFill(cell) ? border : 15), columns, to.rule)
  }
  return retile(cells.map(cell => oldFill(cell) ? to.fill ?? EMPTY_CELL : cell), columns, to.rule, to.fill)
}

export interface GridSize {
  columns: number
  rows: number
}

/** N×N square brush positions centred on (x, y), clipped to the map. */
export function brushPositions(x: number, y: number, size: number, grid: GridSize): number[] {
  const start = Math.floor((size - 1) / 2)
  const positions: number[] = []
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    const cx = x - start + dx, cy = y - start + dy
    if (cx >= 0 && cy >= 0 && cx < grid.columns && cy < grid.rows) positions.push(cy * grid.columns + cx)
  }
  return positions
}

export function rectPositions(a: { x: number; y: number }, b: { x: number; y: number }, grid: GridSize): number[] {
  const x0 = Math.max(0, Math.min(a.x, b.x)), x1 = Math.min(grid.columns - 1, Math.max(a.x, b.x))
  const y0 = Math.max(0, Math.min(a.y, b.y)), y1 = Math.min(grid.rows - 1, Math.max(a.y, b.y))
  const positions: number[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) positions.push(y * grid.columns + x)
  return positions
}

function hashCell(x: number, y: number, salt: number) {
  let h = Math.imul(x + 0x632be5ab, 0x9e3779b1) ^ Math.imul(y + 0x2f8, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  return h >>> 0
}

export function layerSalt(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** Weight of one tile of a base tile's group (1 when unset). */
export function variationWeight(weights: TileVariationWeights | undefined, base: number, tile: number): number {
  return weights?.[base]?.[tile] ?? DEFAULT_VARIATION_WEIGHT
}

/** Pick the base tile or one of its variations by weight, stable for a cell position and layer. */
export function variantTile(tile: number, x: number, y: number, salt: number, variations: TileVariations,
  weights?: TileVariationWeights): number {
  const options = tile >= 0 ? variations[tile] : undefined
  if (!options?.length) return tile
  const group = [tile, ...options]
  const total = group.reduce((sum, option) => sum + variationWeight(weights, tile, option), 0)
  if (total <= 0) return tile
  let pick = hashCell(x, y, salt) % total
  for (const option of group) {
    const weight = variationWeight(weights, tile, option)
    if (pick < weight) return option
    pick -= weight
  }
  return tile
}

/** Layer cells with variations resolved, as drawn on screen and written to exports. */
export function resolvedCells(layer: TileLayer, columns: number, variations: TileVariations, weights?: TileVariationWeights): number[] {
  const salt = layerSalt(layer.id)
  return layer.cells.map((tile, index) => variantTile(tile, index % columns, Math.floor(index / columns), salt, variations, weights))
}

/**
 * Set one tile's weight in a group (`tile === base` for the base). Refused (null) when it would leave
 * every tile of the group at weight 0, so painted cells always have something to show.
 */
export function setVariationWeight(variations: TileVariations, weights: TileVariationWeights, base: number, tile: number,
  weight: number): TileVariationWeights | null {
  const group = [base, ...(variations[base] ?? [])]
  if (!group.includes(tile) || !Number.isInteger(weight) || weight < 0 || weight > TILE_VARIATION_MAX_WEIGHT) return null
  const next = { ...(weights[base] ?? {}), [tile]: weight }
  if (group.every(option => (next[option] ?? DEFAULT_VARIATION_WEIGHT) === 0)) return null
  const cleaned = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== DEFAULT_VARIATION_WEIGHT))
  const result: Record<number, Readonly<Record<number, number>>> = { ...weights }
  if (Object.keys(cleaned).length) result[base] = cleaned
  else delete result[base]
  return result
}

/**
 * Weights restricted to tiles still in their groups (after a variation was removed or tiles were pasted). A
 * group left with every tile at weight 0 loses its weights and picks every tile equally often again, so the
 * result always follows the rule `setVariationWeight` enforces (and the project loader checks).
 */
export function prunedWeights(variations: TileVariations, weights: TileVariationWeights): TileVariationWeights {
  const result: Record<number, Readonly<Record<number, number>>> = {}
  for (const [key, entries] of Object.entries(weights)) {
    const base = Number(key)
    if (!variations[base]?.length) continue
    const group = [base, ...variations[base]]
    const kept = Object.fromEntries(Object.entries(entries).filter(([tile]) => group.includes(Number(tile))))
    const allZero = group.every(tile => (kept[tile] ?? DEFAULT_VARIATION_WEIGHT) === 0)
    if (Object.keys(kept).length && !allZero) result[base] = kept
  }
  return result
}

export function addVariation(variations: TileVariations, base: number, tile: number): TileVariations {
  if (base === tile || base < 0 || tile < 0) return variations
  const current = variations[base] ?? []
  if (current.includes(tile) || current.length >= TILE_MAP_MAX_VARIANTS) return variations
  return { ...variations, [base]: [...current, tile] }
}

export function removeVariation(variations: TileVariations, base: number, tile: number): TileVariations {
  const current = variations[base]
  if (!current) return variations
  const rest = current.filter(value => value !== tile)
  const next: Record<number, readonly number[]> = { ...variations }
  if (rest.length) next[base] = rest
  else delete next[base]
  return next
}
