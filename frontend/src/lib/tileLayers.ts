import { retile, wangCells, wangVertices, type AutoRule } from './autotiles'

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
}

/** Base tile index → alternative tile indices picked per cell when the map is drawn or exported. */
export type TileVariations = Readonly<Record<number, readonly number[]>>

export type PaintAction =
  | { kind: 'tile'; tile: number }
  | { kind: 'erase' }
  | { kind: 'base' }
  | { kind: 'border' }

export interface PaintRule {
  columns: number
  rule?: AutoRule
  /** Pure border-terrain tile of a two-terrain relation. */
  fill?: number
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
function paintWang(cells: readonly number[], positions: readonly number[], action: PaintAction, columns: number, fill?: number) {
  const vertices = wangVertices(cells, columns)
  const stride = columns + 1
  const value = action.kind === 'base' || action.kind === 'tile' ? 1 : 0
  const override = new Map<number, number>()
  for (const position of positions) {
    const x = position % columns, y = Math.floor(position / columns)
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) vertices[(y + dy) * stride + x + dx] = value
    if (action.kind === 'border') override.set(position, 0)
    if (action.kind === 'erase') override.set(position, EMPTY_CELL)
  }
  return wangCells(cells, vertices, columns, override, fill)
}

function paintBlob(cells: readonly number[], positions: readonly number[], action: PaintAction, rule: PaintRule & { rule: AutoRule }) {
  const next = [...cells]
  for (const position of positions) {
    const current = next[position]
    if (action.kind === 'erase') next[position] = EMPTY_CELL
    else if (action.kind === 'border') {
      if (rule.fill !== undefined) next[position] = rule.fill
    } else if (current < 0 || current === rule.fill) next[position] = 0
  }
  return retile(next, rule.columns, rule.rule, rule.fill)
}

/** Apply one paint action to the given cell positions and return new cells (or the same array if nothing changed). */
export function applyPaint(cells: number[], positions: readonly number[], action: PaintAction, rule: PaintRule): number[] {
  if (!positions.length) return cells
  let next: number[]
  if (rule.rule === 'wang16') next = paintWang(cells, positions, action, rule.columns, rule.fill)
  else if (rule.rule) next = paintBlob(cells, positions, action, { ...rule, rule: rule.rule })
  else {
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

/** Pick the base tile or one of its variations, stable for a cell position and layer. */
export function variantTile(tile: number, x: number, y: number, salt: number, variations: TileVariations): number {
  const options = tile >= 0 ? variations[tile] : undefined
  if (!options?.length) return tile
  const pick = hashCell(x, y, salt) % (options.length + 1)
  return pick === 0 ? tile : options[pick - 1]
}

/** Layer cells with variations resolved, as drawn on screen and written to exports. */
export function resolvedCells(layer: TileLayer, columns: number, variations: TileVariations): number[] {
  const salt = layerSalt(layer.id)
  return layer.cells.map((tile, index) => variantTile(tile, index % columns, Math.floor(index / columns), salt, variations))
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
