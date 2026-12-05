import type { AutoRule } from './autotiles'
import { maxTileCount, normalizedLayer, type TileDefinition, type TileSetError, type TileSetModel, type TileSize } from './tileDefinitions'
import { addVariation, prunedWeights, type TileVariations, type TileVariationWeights } from './tileLayers'
import {
  liveProxies, newRelationId, relationSpan, TILE_MAP_MAX_RELATIONS, type TerrainProxies, type TerrainRelation,
} from './tileTerrain'

/**
 * The editor's in-app clipboard (hosted RoninTile keeps its clipboard in the page too): map cells, tile set
 * tiles with the relations, proxies and variations inside them, or flattened pixels ("Copy Raw").
 */
export type TileClip =
  | { kind: 'cells'; columns: number; rows: number; cells: number[] }
  | TilesClip
  | { kind: 'raw'; columns: number; rows: number; image: File }

export interface TilesClip {
  kind: 'tiles'
  columns: number
  rows: number
  tiles: number[]
  definitions: TileDefinition[]
  relations: TerrainRelation[]
  proxies: Record<number, number>
  variations: Record<number, number[]>
  weights: Record<number, Record<number, number>>
}

export interface CellRect {
  x: number
  y: number
  columns: number
  rows: number
}

/** Cells of a layer inside a rectangle, row-major; parts outside the map read as empty. */
export function copyCells(cells: readonly number[], mapColumns: number, rect: CellRect): number[] {
  return Array.from({ length: rect.columns * rect.rows }, (_, index) => {
    const x = rect.x + index % rect.columns, y = rect.y + Math.floor(index / rect.columns)
    return x >= 0 && y >= 0 && x < mapColumns ? cells[y * mapColumns + x] ?? -1 : -1
  })
}

/** Write clip cells at (x, y), clipped to the map; empty clip cells keep what is underneath. */
export function pasteCells(cells: number[], map: { columns: number; rows: number }, at: { x: number; y: number },
  clip: { columns: number; rows: number; cells: readonly number[] }, tileCount: number): number[] {
  const next = [...cells]
  clip.cells.forEach((tile, index) => {
    const x = at.x + index % clip.columns, y = at.y + Math.floor(index / clip.columns)
    if (tile >= 0 && tile < tileCount && x >= 0 && y >= 0 && x < map.columns && y < map.rows) next[y * map.columns + x] = tile
  })
  return next.every((value, index) => value === cells[index]) ? cells : next
}

/** Empty every cell of a rectangle (clipped to the map). */
export function clearCells(cells: number[], mapColumns: number, rect: CellRect): number[] {
  const next = [...cells]
  const rows = Math.ceil(cells.length / mapColumns)
  for (let row = 0; row < rect.rows; row++) for (let column = 0; column < rect.columns; column++) {
    const x = rect.x + column, y = rect.y + row
    if (x >= 0 && y >= 0 && x < mapColumns && y < rows) next[y * mapColumns + x] = -1
  }
  return next.every((value, index) => value === cells[index]) ? cells : next
}

/** Move a rectangle of cells by an offset (cut and paste in one step); empty clip cells stay transparent. */
export function moveCells(cells: number[], map: { columns: number; rows: number }, rect: CellRect, offset: { x: number; y: number },
  tileCount: number): number[] {
  const clip = { columns: rect.columns, rows: rect.rows, cells: copyCells(cells, map.columns, rect) }
  const moved = pasteCells(clearCells(cells, map.columns, rect), map, { x: rect.x + offset.x, y: rect.y + offset.y }, clip, tileCount)
  return moved.every((value, index) => value === cells[index]) ? cells : moved
}

export interface TileSetExtras {
  relations: readonly TerrainRelation[]
  proxies: TerrainProxies
  variations: TileVariations
  weights: TileVariationWeights
}

function relationInside(relation: TerrainRelation, inside: (tile: number) => boolean): boolean {
  for (let tile = relation.offset; tile < relation.offset + relationSpan(relation.kind); tile++) if (!inside(tile)) return false
  return true
}

/** Copy tile set tiles with the relations wholly inside them and their proxies and variations. */
export function copyTiles(model: TileSetModel | undefined, tiles: readonly number[], range: { columns: number; rows: number },
  extras: TileSetExtras, fallback: (tile: number) => TileDefinition): TilesClip {
  const inside = new Set(tiles)
  const definition = (tile: number) => model?.tiles[tile] ?? fallback(tile)
  const pick = <T,>(record: Readonly<Record<number, T>>, keep: (key: number, value: T) => boolean) =>
    Object.fromEntries(Object.entries(record).filter(([key, value]) => keep(Number(key), value as T))) as Record<number, T>
  return {
    kind: 'tiles', columns: range.columns, rows: range.rows, tiles: [...tiles],
    definitions: tiles.map(tile => ({ layers: definition(tile).layers.map(layer => ({ ...layer, cutoff: { ...layer.cutoff } })) })),
    relations: extras.relations.filter(relation => relationInside(relation, tile => inside.has(tile))).map(relation => ({ ...relation })),
    proxies: pick(extras.proxies, (proxy, target) => inside.has(proxy) && inside.has(target)),
    variations: pick(extras.variations, base => inside.has(base)) as Record<number, number[]>,
    weights: pick(extras.weights, base => inside.has(base)) as Record<number, Record<number, number>>,
  }
}

export interface PastedTiles {
  model: TileSetModel
  /** Copied tile → pasted tile. */
  mapping: Map<number, number>
}

/** Write copied definitions into the tile set with their top-left at `at` (same row stride), growing it if needed. */
export function pasteTiles(model: TileSetModel, clip: TilesClip, at: number, size: TileSize,
  remap: (definition: TileDefinition) => TileDefinition): PastedTiles | TileSetError {
  const column0 = at % model.columns, row0 = Math.floor(at / model.columns)
  const known = new Set(model.sources.map(source => source.id))
  const limit = maxTileCount(model.columns, size)
  const tiles = [...model.tiles]
  const mapping = new Map<number, number>()
  for (let index = 0; index < clip.tiles.length; index++) {
    const column = column0 + index % clip.columns
    if (column >= model.columns) continue
    const target = (row0 + Math.floor(index / clip.columns)) * model.columns + column
    if (target >= limit) return 'tileLimit'
    while (tiles.length <= target) tiles.push({ layers: [] })
    tiles[target] = { layers: remap(clip.definitions[index]).layers.filter(layer => known.has(layer.source)).map(layer => normalizedLayer(layer, size)) }
    mapping.set(clip.tiles[index], target)
  }
  while (tiles.length % model.columns) tiles.push({ layers: [] })
  const written = new Set(mapping.values())
  // A pasted tile shows its own definition, so a pixel link on that index is dropped.
  const proxies = Object.fromEntries(Object.entries(model.proxies).filter(([alias]) => !written.has(Number(alias))))
  return { model: { ...model, tiles, proxies }, mapping }
}

export interface PastedExtras extends TileSetExtras {
  /** Copied relations that were pasted as plain tiles: the map has a whole-atlas rule or no room for more sets. */
  skippedRelations: number
}

/** Copied relations placed at their pasted tiles (those clipped by the tile set edge are left out). */
function movedRelations(clip: TilesClip, mapping: ReadonlyMap<number, number>): TerrainRelation[] {
  return clip.relations.flatMap(relation => {
    const shift = (mapping.get(relation.offset) ?? NaN) - relation.offset
    // A relation moves only when every tile kept its place relative to the others (nothing clipped).
    if (!relationInside(relation, tile => mapping.get(tile) === tile + shift)) return []
    return [{ ...relation, id: newRelationId(), offset: relation.offset + shift, fill: relation.fill + shift, full: relation.full + shift }]
  })
}

/** Variations and weights after a paste: groups on overwritten bases are dropped, copied groups move along. */
function pastedVariations(extras: TileSetExtras, clip: TilesClip, mapping: ReadonlyMap<number, number>, written: ReadonlySet<number>) {
  let variations: TileVariations = Object.fromEntries(Object.entries(extras.variations).filter(([base]) => !written.has(Number(base))))
  const weights: Record<number, Record<number, number>> = Object.fromEntries(Object.entries(extras.weights).filter(([base]) => !written.has(Number(base))))
  for (const [base, list] of Object.entries(clip.variations)) {
    const to = mapping.get(Number(base))
    if (to === undefined) continue
    for (const tile of list) variations = addVariation(variations, to, mapping.get(tile) ?? tile)
    const entries = clip.weights[Number(base)]
    if (entries) weights[to] = Object.fromEntries(Object.entries(entries).map(([tile, weight]) => [mapping.get(Number(tile)) ?? Number(tile), weight]))
  }
  // Weights only for groups that still exist, and never a group with every tile at weight 0.
  return { variations, weights: prunedWeights(variations, weights) }
}

/**
 * Relations, proxies and variations after a tile paste: those overwritten are dropped, those copied move along.
 * The result always passes the project loader's checks: a map with a whole-atlas rule (`rule`) takes no
 * relations, at most `TILE_MAP_MAX_RELATIONS` are kept, and proxies whose target is no longer a relation (or
 * rule) tile are dropped.
 */
export function pastedExtras(extras: TileSetExtras, clip: TilesClip, mapping: ReadonlyMap<number, number>, rule?: AutoRule): PastedExtras {
  const written = new Set(mapping.values())
  // A relation keeps working only while none of its tiles was overwritten.
  const kept = extras.relations.filter(relation => relationInside(relation, tile => !written.has(tile)))
  const candidates = movedRelations(clip, mapping)
  const room = rule ? 0 : Math.max(0, TILE_MAP_MAX_RELATIONS - kept.length)
  const relations = [...kept, ...candidates.slice(0, room)]
  const proxies: Record<number, number> = Object.fromEntries(Object.entries(extras.proxies).filter(([proxy]) => !written.has(Number(proxy))))
  for (const [proxy, target] of Object.entries(clip.proxies)) {
    const to = mapping.get(Number(proxy)), onto = mapping.get(target)
    if (to !== undefined && onto !== undefined) proxies[to] = onto
  }
  return {
    relations, proxies: liveProxies(proxies, relations, rule), ...pastedVariations(extras, clip, mapping, written),
    skippedRelations: candidates.length - Math.min(candidates.length, room),
  }
}
