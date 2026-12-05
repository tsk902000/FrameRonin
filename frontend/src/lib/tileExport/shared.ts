import { ruleLayout, type AutoRule } from '../autotiles'
import type { TileMapShape } from '../tileIsometric'
import { resolvedCells, type TileLayer, type TileVariations, type TileVariationWeights } from '../tileLayers'
import type { TileMapGrid } from '../tileMapProject'
import { terrainIndex, type TerrainProxies, type TerrainRelation } from '../tileTerrain'

/** Everything an engine exporter needs. `atlas` is the PNG tileset, row-major with `layout.columns` tiles per row. */
export interface TileExportInput {
  atlas: Blob
  layout: { columns: number; rows: number }
  grid: TileMapGrid
  shape: TileMapShape
  layers: readonly TileLayer[]
  variations: TileVariations
  variationWeights?: TileVariationWeights
  /** Whole-atlas rule (one terrain); maps with relation sets have none. */
  rule?: AutoRule
  /** Generated two-terrain sets inside the tile set. */
  relations?: readonly TerrainRelation[]
  /** Proxy tiles: exported with the terrain of the tile they stand for. */
  proxies?: TerrainProxies
}

export interface ExportLayer {
  name: string
  visible: boolean
  /** Atlas tile per cell (-1 empty) with variations resolved. */
  cells: number[]
}

export function exportLayers(input: TileExportInput): ExportLayer[] {
  return input.layers.map(layer => ({
    name: layer.name,
    visible: layer.visible,
    cells: resolvedCells(layer, input.grid.columns, input.variations, input.variationWeights),
  }))
}

/** Terrain meaning of an atlas tile: a rule mask, the pure border tile ('fill') or none. */
export type TerrainKey = number | 'fill'

export interface TileTerrain {
  key: TerrainKey
  /** The relation set the tile belongs to; none for a whole-atlas rule. */
  relation?: TerrainRelation
}

/**
 * Terrain for every tile that takes part in autotiling: rule tiles, relation tiles (with the fill tile of
 * each set), proxies (as the tile they stand for) and variations of those (they share their base's terrain).
 */
export function terrainKeys(input: TileExportInput): Map<number, TileTerrain> {
  const keys = new Map<number, TileTerrain>()
  if (input.rule) ruleLayout(input.rule).masks.forEach((mask, index) => keys.set(index, { key: mask }))
  else {
    for (const [tile, member] of terrainIndex(input.relations ?? [])) {
      keys.set(tile, { key: member.fill ? 'fill' : member.mask, relation: member.relation })
    }
  }
  for (const [proxy, target] of Object.entries(input.proxies ?? {})) {
    const terrain = keys.get(target)
    if (terrain && !keys.has(Number(proxy))) keys.set(Number(proxy), terrain)
  }
  for (const [base, list] of Object.entries(input.variations)) {
    const terrain = keys.get(Number(base))
    if (terrain) for (const tile of list) if (!keys.has(tile)) keys.set(tile, terrain)
  }
  return keys
}

/** Tiles to declare in an engine tileset: every atlas tile without a rule, otherwise the rule, fill and variant tiles. */
export function declaredTiles(input: TileExportInput): number[] {
  const total = input.layout.columns * input.layout.rows
  if (!input.rule) return Array.from({ length: total }, (_, index) => index)
  const tiles = new Set(terrainKeys(input).keys())
  for (const layer of input.layers) for (const cell of layer.cells) if (cell >= 0) tiles.add(cell)
  for (const [base, list] of Object.entries(input.variations)) [Number(base), ...list].forEach(tile => tiles.add(tile))
  return [...tiles].filter(tile => tile < total).sort((a, b) => a - b)
}

const SAFE_NAME_LENGTH = 40
// Letters and digits of any script (default zh/ja layer names) for engine node names; ASCII for ids.
const UNSAFE_UNICODE = /[^\p{L}\p{N}_ -]+/gu
const UNSAFE_ASCII = /[^\w -]+/g
// A leading "-" (or space) would read as YAML or CLI syntax in some engine files.
const LEADING_MARKS = /^[\s-]+/

export interface SafeNameOptions {
  /** Restrict names to ASCII letters, digits, "_", " " and "-" (for engine ids such as Defold's). */
  ascii?: boolean
}

/** A safe, unique file/node name made from a user layer name. */
export function safeNames(names: readonly string[], fallback: string, options: SafeNameOptions = {}): string[] {
  const used = new Set<string>()
  const unsafe = options.ascii ? UNSAFE_ASCII : UNSAFE_UNICODE
  return names.map((name, index) => {
    const cleaned = name.normalize('NFC').replace(unsafe, '_').replace(LEADING_MARKS, '').trim()
    // Cut by code point so a name never ends in half a surrogate pair.
    const base = Array.from(cleaned).slice(0, SAFE_NAME_LENGTH).join('').trim() || `${fallback}${index + 1}`
    let candidate = base
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base}_${n}`
    used.add(candidate.toLowerCase())
    return candidate
  })
}

export async function slicedTiles(atlas: Blob, grid: TileMapGrid, layout: { columns: number }, tiles: readonly number[]): Promise<Map<number, Blob>> {
  const bitmap = await createImageBitmap(atlas)
  try {
    const canvas = new OffscreenCanvas(grid.tileWidth, grid.tileHeight)
    const ctx = canvas.getContext('2d')!
    const result = new Map<number, Blob>()
    for (const tile of tiles) {
      ctx.clearRect(0, 0, grid.tileWidth, grid.tileHeight)
      ctx.drawImage(bitmap, (tile % layout.columns) * grid.tileWidth, Math.floor(tile / layout.columns) * grid.tileHeight,
        grid.tileWidth, grid.tileHeight, 0, 0, grid.tileWidth, grid.tileHeight)
      result.set(tile, await canvas.convertToBlob({ type: 'image/png' }))
    }
    return result
  } finally {
    bitmap.close()
  }
}
