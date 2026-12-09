/**
 * Collision of tile map tiles, by what they show. A floor tile lets characters pass; a wall or water tile does not.
 * The user marks which terrains are solid, and any other tile that blocks as a whole, and each autotile then blocks
 * only where it shows a solid terrain: a transition tile between grass and water blocks along its water band. The
 * solid parts follow the rules the tiles were drawn by (the edge band of unconnected sides, filled inside corners,
 * corner quadrants of Wang tiles), as rectangles on the tile's own pixels; rounded or jagged edges are squared off.
 */
import type { AutoRule } from './autotiles'
import type { TerrainRelation } from './tileTerrain'

export interface TileCollisionSettings {
  /** Terrain names that block: relation terrains, or RULE_TERRAIN[rule] for a whole-atlas rule. */
  solidTerrains: readonly string[]
  /** Atlas tiles that block as a whole, whatever they show. */
  solidTiles: readonly number[]
}

/** x, y, width, height in a tile's pixels, y down. */
export type TileRect = readonly [x: number, y: number, width: number, height: number]

/** The terrain meaning of a tile: a neighbour mask (or the pure border tile of a relation) and its relation, if any. */
export interface TileTerrainKey { key: number | 'fill'; relation?: TerrainRelation }

/** Name of the one terrain a whole-atlas rule draws. */
export const RULE_TERRAIN: Readonly<Record<AutoRule, string>> = { terrain16: 'Terrain', terrain47: 'Terrain', wang16: 'Terrain', wall16: 'Wall' }

export const MAX_SOLID_TERRAINS = 64
const MAX_TERRAIN_NAME = 64

/** Walls block by default; every other terrain is walkable until marked solid. */
export function defaultCollision(rule?: AutoRule): TileCollisionSettings {
  return { solidTerrains: rule === 'wall16' ? [RULE_TERRAIN.wall16] : [], solidTiles: [] }
}

/** The settings of a map: its own, or the default for its rule. */
export function collisionOf(collision: TileCollisionSettings | undefined, rule?: AutoRule): TileCollisionSettings {
  return collision ?? defaultCollision(rule)
}

/** Stored settings checked against the tile set: unknown entries are dropped; undefined when nothing usable is stored. */
export function readCollision(value: unknown, tileCount: number): TileCollisionSettings | undefined {
  if (!value || typeof value !== 'object') return undefined
  const stored = value as Record<string, unknown>
  const terrains = Array.isArray(stored.solidTerrains) ? stored.solidTerrains : []
  const tiles = Array.isArray(stored.solidTiles) ? stored.solidTiles : []
  return {
    solidTerrains: [...new Set(terrains.filter((name): name is string => typeof name === 'string' && name.length > 0 && name.length <= MAX_TERRAIN_NAME))]
      .slice(0, MAX_SOLID_TERRAINS),
    solidTiles: [...new Set(tiles.filter((tile): tile is number => Number.isInteger(tile) && tile >= 0 && tile < tileCount))].sort((a, b) => a - b),
  }
}

/** Every terrain name a map can mark solid: its rule's terrain, or the base and border of each relation. */
export function terrainNames(rule: AutoRule | undefined, relations: readonly TerrainRelation[]): string[] {
  if (rule) return [RULE_TERRAIN[rule]]
  return [...new Set(relations.flatMap(relation => [relation.base, relation.border]))]
}

/** Width of the band an unconnected side leaves, as the rule atlas builder draws it (autotiles textureAtlas). */
function ruleBand(size: number): number {
  return size < 3 ? 0 : Math.max(1, Math.floor(size / 6))
}

/** Width of the band of a generated blob set (tileBorders blobInside). */
function relationBand(size: number, edgePercent: number): number {
  return Math.max(1, Math.round(size * edgePercent / 100))
}

/**
 * Which of a blob tile's 3 × 3 parts (rows top to bottom) show the mask's terrain: the middle always, a side when its
 * neighbour joins, a corner when both its sides join (and, with diagonals, its diagonal neighbour too).
 */
function blobParts(mask: number, diagonals: boolean): boolean[] {
  const n = !!(mask & 1), e = !!(mask & 2), s = !!(mask & 4), w = !!(mask & 8)
  const corner = (a: boolean, b: boolean, bit: number) => a && b && (!diagonals || !!(mask & bit))
  return [corner(n, w, 128), n, corner(n, e, 16), w, true, e, corner(s, w, 64), s, corner(s, e, 32)]
}

/** Which quadrants of a Wang tile (NW, NE, SW, SE) show the mask's terrain: one corner bit each. */
function wangParts(mask: number): boolean[] {
  return [!!(mask & 8), !!(mask & 1), !!(mask & 4), !!(mask & 2)]
}

/** Rectangles of the chosen parts of a grid laid over the tile, merged along rows and then down identical rows. */
function partRects(chosen: readonly boolean[], xs: readonly number[], ys: readonly number[]): TileRect[] {
  const columns = xs.length - 1
  const rows: { y: number; height: number; spans: [number, number][] }[] = []
  for (let row = 0; row < ys.length - 1; row++) {
    const height = ys[row + 1]! - ys[row]!
    if (height <= 0) continue
    const spans: [number, number][] = []
    for (let column = 0; column < columns; column++) {
      if (!chosen[row * columns + column] || xs[column + 1]! <= xs[column]!) continue
      const last = spans.at(-1)
      if (last && last[1] === xs[column]) last[1] = xs[column + 1]!
      else spans.push([xs[column]!, xs[column + 1]!])
    }
    const above = rows.at(-1)
    if (above && above.y + above.height === ys[row] && JSON.stringify(above.spans) === JSON.stringify(spans)) above.height += height
    else rows.push({ y: ys[row]!, height, spans })
  }
  return rows.flatMap(({ y, height, spans }) => spans.map(([x0, x1]): TileRect => [x0, y, x1 - x0, height]))
}

/**
 * The solid parts of one atlas tile, given what it shows (`terrain`) and the map's settings. Empty when the tile lets
 * characters pass, one rectangle covering it when it blocks as a whole.
 */
export function tileSolids(tile: number, terrain: TileTerrainKey | undefined, settings: TileCollisionSettings,
  size: { tileWidth: number; tileHeight: number }, rule?: AutoRule): TileRect[] {
  const { tileWidth: w, tileHeight: h } = size
  const whole: TileRect[] = [[0, 0, w, h]]
  if (settings.solidTiles.includes(tile)) return whole
  if (!terrain) return []
  const solid = (name: string) => settings.solidTerrains.includes(name)
  const { key, relation } = terrain
  let baseSolid: boolean, borderSolid: boolean, parts: boolean[], bandX: number, bandY: number
  if (relation) {
    baseSolid = solid(relation.base)
    borderSolid = solid(relation.border)
    if (key === 'fill') return borderSolid ? whole : []
    parts = relation.kind === 'wang' ? wangParts(key) : blobParts(key, true)
    bandX = relationBand(w, relation.edge)
    bandY = relationBand(h, relation.edge)
  } else {
    // A whole-atlas rule draws its terrain over nothing.
    if (!rule || key === 'fill') return []
    baseSolid = solid(RULE_TERRAIN[rule])
    borderSolid = false
    parts = rule === 'wang16' ? wangParts(key) : blobParts(key, rule === 'terrain47')
    bandX = ruleBand(w)
    bandY = ruleBand(h)
  }
  if (baseSolid === borderSolid) return baseSolid ? whole : []
  const chosen = parts.map(part => part ? baseSolid : borderSolid)
  const wang = relation ? relation.kind === 'wang' : rule === 'wang16'
  const rects = wang ? partRects(chosen, [0, w / 2, w], [0, h / 2, h]) : partRects(chosen, [0, bandX, w - bandX, w], [0, bandY, h - bandY, h])
  return rects.length === 1 && rects[0]![2] === w && rects[0]![3] === h ? whole : rects
}

/** Whether a tile's solid parts cover it whole. */
export function blocksWhole(rects: readonly TileRect[], size: { tileWidth: number; tileHeight: number }): boolean {
  return rects.length === 1 && rects[0]![0] === 0 && rects[0]![1] === 0 && rects[0]![2] === size.tileWidth && rects[0]![3] === size.tileHeight
}
