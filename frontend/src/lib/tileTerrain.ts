import { cornerBits, ruleLayout, type AutoRule } from './autotiles'
import { borderAnchors, type BorderKind, type BorderRelation } from './tileBorders'

/**
 * Terrain relations: generated two-terrain sets (Blob 47 + fill, or Wang 16) written into the tile set
 * next to other tiles. A project can hold several (grass over dirt, dirt over water…); painting with any
 * tile of a set autotiles that set, and a neighbour of another set counts as a terrain it shows or sits on.
 */
export interface TerrainRelation extends BorderRelation {
  id: string
  /** Atlas index of the set's first tile: mask tile i sits at `offset + i`. `fill` and `full` are absolute. */
  offset: number
}

/** Proxy tile → the relation tile it stands for: it keeps its own pixels but autotiles as the target. */
export type TerrainProxies = Readonly<Record<number, number>>

export const TILE_MAP_MAX_RELATIONS = 24
const BLOB_FILL = 47
const blobMasks = ruleLayout('terrain47').masks

/** Atlas tiles a set occupies: 47 blob masks plus the fill tile, or 16 Wang corner tiles. */
export function relationSpan(kind: BorderKind): number {
  return kind === 'blob' ? BLOB_FILL + 1 : 16
}

let relationCounter = 0

export function newRelationId(): string {
  relationCounter += 1
  return `rel-${relationCounter}-${Math.random().toString(36).slice(2, 8)}`
}

/** A generated relation placed at `offset` in the tile set. */
export function placeRelation(relation: BorderRelation, offset: number, id = newRelationId()): TerrainRelation {
  const anchors = borderAnchors(relation.kind)
  return { ...relation, id, offset, fill: offset + anchors.fill, full: offset + anchors.full }
}

export interface TerrainMember {
  relation: TerrainRelation
  /** Neighbour mask the tile stands for (blob direction bits or Wang corner bits); 0 for the fill tile. */
  mask: number
  /** The pure border-terrain tile of its relation. */
  fill: boolean
}

export interface TerrainContext {
  relations: readonly TerrainRelation[]
  proxies?: TerrainProxies
  /** Positions covered by a placed prop: they count as this tile for neighbours and are never retiled. */
  covered?: ReadonlyMap<number, number>
}

export type TerrainIndex = ReadonlyMap<number, TerrainMember>

/** Every relation tile (and proxy of one) with what it stands for. */
export function terrainIndex(relations: readonly TerrainRelation[], proxies: TerrainProxies = {}): TerrainIndex {
  const index = new Map<number, TerrainMember>()
  for (const relation of relations) {
    for (let local = 0; local < relationSpan(relation.kind); local++) {
      const tile = relation.offset + local
      if (index.has(tile)) continue
      if (relation.kind === 'blob') index.set(tile, { relation, mask: local === BLOB_FILL ? 0 : blobMasks[local], fill: local === BLOB_FILL })
      else index.set(tile, { relation, mask: local, fill: local === 0 })
    }
  }
  for (const [proxy, target] of Object.entries(proxies)) {
    const member = index.get(target)
    if (member && !index.has(Number(proxy))) index.set(Number(proxy), member)
  }
  return index
}

/** Tiles at the start of the atlas that a whole-atlas rule owns (0 without a rule). */
export function ruleTileCount(rule: AutoRule | undefined): number {
  return rule ? ruleLayout(rule).masks.length : 0
}

/**
 * Whether `proxy` may stand for `target`: the target is a relation tile (or a tile of the whole-atlas rule) and
 * the proxy is neither. The project loader and every editor action that changes relations use this one rule.
 */
export function validProxy(members: TerrainIndex, ruleTiles: number, proxy: number, target: number): boolean {
  return proxy !== target && !members.has(proxy) && proxy >= ruleTiles && (members.has(target) || target < ruleTiles)
}

/** Proxies still valid for these relations and rule (the same object when every one is). */
export function liveProxies(proxies: TerrainProxies, relations: readonly TerrainRelation[], rule?: AutoRule): TerrainProxies {
  const members = terrainIndex(relations)
  const ruleTiles = ruleTileCount(rule)
  const entries = Object.entries(proxies).filter(([proxy, target]) => validProxy(members, ruleTiles, Number(proxy), target))
  return entries.length === Object.keys(proxies).length ? proxies : Object.fromEntries(entries)
}

/** Whether a relation tile shows `terrain` or sits on it (a mask tile sits on its relation's border terrain). */
function providesTerrain(member: TerrainMember | undefined, terrain: string): boolean {
  if (!member) return false
  if (member.fill) return member.relation.border === terrain
  return member.relation.base === terrain || member.relation.border === terrain
}

/** Tile of a relation for a neighbour mask. */
function relationTile(relation: TerrainRelation, mask: number): number {
  if (relation.kind === 'wang') return relation.offset + mask
  const local = blobMasks.indexOf(mask)
  return local < 0 ? relation.full : relation.offset + local
}

const DIAGONALS = [[1, 2, 16], [2, 4, 32], [4, 8, 64], [8, 1, 128]] as const

function gated(mask: number) {
  let result = mask & 15
  for (const [a, b, corner] of DIAGONALS) if ((mask & a) && (mask & b)) result |= mask & corner
  return result
}

interface Grid {
  cells: readonly number[]
  columns: number
  rows: number
  index: TerrainIndex
  covered?: ReadonlyMap<number, number>
}

function memberAt(grid: Grid, x: number, y: number): TerrainMember | undefined {
  if (x < 0 || y < 0 || x >= grid.columns || y >= grid.rows) return undefined
  const position = y * grid.columns + x
  return grid.index.get(grid.covered?.get(position) ?? grid.cells[position])
}

/** Keep a proxy tile when the recomputed tile is the one it stands for. */
function keepProxy(cell: number, tile: number, proxies: TerrainProxies | undefined): number {
  return proxies?.[cell] === tile ? cell : tile
}

function retileBlob(grid: Grid, relation: TerrainRelation, next: number[], proxies?: TerrainProxies) {
  const has = (x: number, y: number) => providesTerrain(memberAt(grid, x, y), relation.base)
  next.forEach((cell, position) => {
    if (grid.covered?.has(position)) return
    const member = grid.index.get(cell)
    if (!member || member.relation !== relation || member.fill) return
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    let mask = +has(x, y - 1) | (+has(x + 1, y) << 1) | (+has(x, y + 1) << 2) | (+has(x - 1, y) << 3)
    mask |= (+has(x + 1, y - 1) << 4) | (+has(x + 1, y + 1) << 5) | (+has(x - 1, y + 1) << 6) | (+has(x - 1, y - 1) << 7)
    next[position] = keepProxy(cell, relationTile(relation, gated(mask)), proxies)
  })
}

export interface TerrainStroke {
  /** Cells before the stroke: Wang corners are derived from them, then forced for the brushed positions. */
  previous: readonly number[]
  positions: readonly number[]
  /** Relation painted with: empty cells that gain one of its corners become its tiles. */
  spread?: TerrainRelation
}

const CORNER_OFFSETS = [[1, 0, cornerBits.NE], [1, 1, cornerBits.SE], [0, 1, cornerBits.SW], [0, 0, cornerBits.NW]] as const

/**
 * Vertex terrain of a Wang relation: a corner is base terrain when any of the relation's own cells around
 * it says so. Cells of other sets never claim corners, so border terrain painted next to them stays put.
 */
function wangVerticesFor(grid: Grid, relation: TerrainRelation, cells: readonly number[]): Uint8Array {
  const stride = grid.columns + 1
  const vertices = new Uint8Array(stride * (grid.rows + 1))
  cells.forEach((cell, position) => {
    const member = grid.index.get(grid.covered?.get(position) ?? cell)
    if (member?.relation !== relation) return
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    for (const [dx, dy, bit] of CORNER_OFFSETS) if (member.mask & bit) vertices[(y + dy) * stride + x + dx] = 1
  })
  return vertices
}

function retileWang(grid: Grid, relation: TerrainRelation, next: number[], stroke?: TerrainStroke, proxies?: TerrainProxies) {
  const stride = grid.columns + 1
  const vertices = wangVerticesFor(grid, relation, stroke?.previous ?? next)
  for (const position of stroke?.positions ?? []) {
    // A brushed cell's corners follow what it holds now, so neighbours gain or lose those corners.
    const value = providesTerrain(grid.index.get(next[position]), relation.base) ? 1 : 0
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    for (const [dx, dy] of CORNER_OFFSETS) vertices[(y + dy) * stride + x + dx] = value
  }
  const spread = stroke?.spread === relation
  next.forEach((cell, position) => {
    if (grid.covered?.has(position)) return
    const own = grid.index.get(cell)?.relation === relation
    if (!own && !(spread && cell < 0)) return
    const x = position % grid.columns, y = Math.floor(position / grid.columns)
    let mask = 0
    for (const [dx, dy, bit] of CORNER_OFFSETS) if (vertices[(y + dy) * stride + x + dx]) mask |= bit
    if (!own && mask === 0) return
    next[position] = keepProxy(cell, relationTile(relation, mask), proxies)
  })
}

/**
 * Recompute every relation tile from its neighbours. Wang sets go first (they follow shared corners),
 * then blob sets (they follow neighbour terrains). Other tiles are left as they are.
 */
export function retileTerrain(cells: readonly number[], columns: number, context: TerrainContext, stroke?: TerrainStroke): number[] {
  const next = [...cells]
  if (!context.relations.length) return next
  const grid: Grid = {
    cells: next, columns, rows: Math.ceil(cells.length / columns),
    index: terrainIndex(context.relations, context.proxies), covered: context.covered,
  }
  for (const relation of context.relations) if (relation.kind === 'wang') retileWang(grid, relation, next, stroke, context.proxies)
  for (const relation of context.relations) if (relation.kind === 'blob') retileBlob(grid, relation, next, context.proxies)
  return next
}

export type TerrainPaint =
  | { kind: 'base' | 'border'; relation: TerrainRelation }
  | { kind: 'tile'; tile: number }
  | { kind: 'erase' }

/** What painting with a palette tile means: a relation's base or border terrain, or the tile itself (proxies included). */
export function terrainPaintFor(tile: number, context: TerrainContext): TerrainPaint {
  if (context.proxies?.[tile] !== undefined) return { kind: 'tile', tile }
  const member = terrainIndex(context.relations).get(tile)
  if (!member) return { kind: 'tile', tile }
  return { kind: member.fill ? 'border' : 'base', relation: member.relation }
}

/** Paint positions and retile every relation around them; returns the same array when nothing changed. */
export function paintTerrain(cells: number[], positions: readonly number[], paint: TerrainPaint, columns: number,
  context: TerrainContext): number[] {
  if (!positions.length) return cells
  const value = paint.kind === 'erase' ? -1 : paint.kind === 'tile' ? paint.tile
    : paint.kind === 'base' ? paint.relation.full : paint.relation.fill
  const brushed = [...cells]
  for (const position of positions) brushed[position] = value
  const spread = paint.kind === 'base' || paint.kind === 'border' ? paint.relation : undefined
  const next = retileTerrain(brushed, columns, context, { previous: cells, positions, spread })
  return next.every((cell, index) => cell === cells[index]) ? cells : next
}

/** Wang mask of a cell painted fully with the base terrain (every corner). */
const WANG_FULL = 15

/**
 * Paint a prop's background terrain into the ring of cells around the stamped prop, so the prop sits on a patch of
 * its own ground with autotiled edges (hosted "blob background"), as if the ring had been brushed with that terrain.
 * A Blob 47 background repaints ring cells showing the set's other terrain; a Wang 16 background repaints ring cells
 * of its set that are not already wholly that terrain (their corners then join the prop, and the next cells out take
 * the transition). Empty cells, plain tiles, other sets and `locked` cells (placed props) are left alone.
 * Returns the same array when nothing changed.
 */
export function paintPropRing(cells: number[], ring: readonly number[], background: number, columns: number,
  context: TerrainContext, locked: ReadonlySet<number>): number[] {
  const index = terrainIndex(context.relations, context.proxies)
  const member = index.get(background)
  if (!member) return cells
  const { relation } = member
  const border = member.fill
  const differs = (other: TerrainMember) => relation.kind === 'blob' ? other.fill !== border : other.mask !== (border ? 0 : WANG_FULL)
  const positions = ring.filter(position => {
    const other = index.get(cells[position])
    return !locked.has(position) && other?.relation === relation && differs(other)
  })
  return paintTerrain(cells, positions, { kind: border ? 'border' : 'base', relation }, columns, context)
}

/** The relation a palette tile belongs to (for border painting), if any. */
export function relationOfTile(tile: number, relations: readonly TerrainRelation[], proxies?: TerrainProxies): TerrainRelation | undefined {
  return terrainIndex(relations, proxies).get(tile)?.relation
}
