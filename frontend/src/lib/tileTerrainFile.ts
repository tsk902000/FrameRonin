import { ruleLayout, type AutoRule } from './autotiles'
import { borderAnchors, isBorderEdgeStyle, BORDER_EDGE_MAX, BORDER_EDGE_MIN, type BorderRelation } from './tileBorders'
import { TILE_VARIATION_MAX_WEIGHT, type TileVariations, type TileVariationWeights } from './tileLayers'
import { placeRelation, relationSpan, terrainIndex, TILE_MAP_MAX_RELATIONS, type TerrainProxies, type TerrainRelation } from './tileTerrain'

/** Validation of the version 3 project fields: terrain relations, terrain proxies and variation weights. */
const MAX_TERRAIN_NAME = 40
const MAX_PROXIES = 1024
const ID_PATTERN = /^[\w-]{1,64}$/

function invalid(): never {
  throw new Error('INVALID_TILE_PROJECT')
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** A tile index written as an object key: only canonical decimal integers ("1", never "01" or "1.0"). */
function tileKey(key: string, tileCount: number): number {
  const tile = Number(key)
  if (!Number.isInteger(tile) || tile < 0 || tile >= tileCount || String(tile) !== key) invalid()
  return tile
}

function isTile(value: unknown, tileCount: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < tileCount
}

/** The settings of a generated relation (kind, names, edge), checked as the single-relation format always was. */
export function parseBorderSettings(value: unknown): Omit<BorderRelation, 'fill' | 'full'> {
  if (!isObject(value)) invalid()
  const kind = value.kind
  const name = (n: unknown): n is string => typeof n === 'string' && n.length > 0 && n.length <= MAX_TERRAIN_NAME
  if ((kind !== 'blob' && kind !== 'wang') || !name(value.base) || !name(value.border)
    || typeof value.edge !== 'number' || value.edge < BORDER_EDGE_MIN || value.edge > BORDER_EDGE_MAX
    || !isBorderEdgeStyle(value.style) || typeof value.outline !== 'boolean') invalid()
  return { kind, base: value.base, border: value.border, edge: value.edge, style: value.style, outline: value.outline }
}

/**
 * A version 1/2 project's single relation (it always sat at the start of a whole-atlas rule) as a relation
 * of the tile set: the map keeps its cells and is painted by tile from then on.
 */
export function migrateLegacyRelation(value: unknown, rule: AutoRule | undefined): TerrainRelation | undefined {
  if (value === undefined) return undefined
  const settings = parseBorderSettings(value)
  const anchors = borderAnchors(settings.kind)
  const stored = value as Partial<BorderRelation>
  const expected = settings.kind === 'blob' ? 'terrain47' : 'wang16'
  if (rule !== expected || stored.fill !== anchors.fill || stored.full !== anchors.full) invalid()
  return placeRelation({ ...settings, fill: anchors.fill, full: anchors.full }, 0)
}

export function parseRelations(value: unknown, tileCount: number): TerrainRelation[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > TILE_MAP_MAX_RELATIONS) invalid()
  const used = new Set<number>()
  const ids = new Set<string>()
  return value.map((entry: unknown) => {
    const settings = parseBorderSettings(entry)
    const stored = entry as Partial<TerrainRelation>
    const span = relationSpan(settings.kind)
    if (!isTile(stored.offset, tileCount) || stored.offset + span > tileCount) invalid()
    const anchors = borderAnchors(settings.kind)
    if (stored.fill !== stored.offset + anchors.fill || stored.full !== stored.offset + anchors.full) invalid()
    for (let tile = stored.offset; tile < stored.offset + span; tile++) {
      if (used.has(tile)) invalid()
      used.add(tile)
    }
    const id = typeof stored.id === 'string' && ID_PATTERN.test(stored.id) && !ids.has(stored.id) ? stored.id : undefined
    const relation = placeRelation({ ...settings, fill: 0, full: 0 }, stored.offset, id)
    ids.add(relation.id)
    return relation
  })
}

/** Proxies point at a relation tile (or a tile of the whole-atlas rule) and are not relation tiles themselves. */
export function parseTerrainProxies(value: unknown, tileCount: number, relations: readonly TerrainRelation[], rule?: AutoRule): TerrainProxies {
  if (value === undefined) return {}
  if (!isObject(value) || Object.keys(value).length > MAX_PROXIES) invalid()
  const members = terrainIndex(relations)
  const ruleTiles = rule ? ruleLayout(rule).masks.length : 0
  const result: Record<number, number> = {}
  for (const [key, target] of Object.entries(value)) {
    const proxy = tileKey(key, tileCount)
    if (!isTile(target, tileCount) || proxy === target || members.has(proxy) || (rule && proxy < ruleTiles)) invalid()
    if (!members.has(target) && !(rule && target < ruleTiles)) invalid()
    result[proxy] = target
  }
  return result
}

export function storedTerrainProxies(proxies: TerrainProxies): Record<string, number> {
  return Object.fromEntries(Object.entries(proxies).map(([proxy, target]) => [proxy, target]))
}

export function parseVariationWeights(value: unknown, variations: TileVariations, tileCount: number): TileVariationWeights {
  if (value === undefined) return {}
  if (!isObject(value)) invalid()
  const result: Record<number, Record<number, number>> = {}
  for (const [key, entries] of Object.entries(value)) {
    const base = tileKey(key, tileCount)
    const group = [base, ...(variations[base] ?? [])]
    if (group.length < 2 || !isObject(entries)) invalid()
    const weights: Record<number, number> = {}
    for (const [tileText, weight] of Object.entries(entries)) {
      const tile = tileKey(tileText, tileCount)
      if (!group.includes(tile) || typeof weight !== 'number' || !Number.isInteger(weight)
        || weight < 0 || weight > TILE_VARIATION_MAX_WEIGHT) invalid()
      weights[tile] = weight
    }
    if (group.every(tile => (weights[tile] ?? 1) === 0)) invalid()
    if (Object.keys(weights).length) result[base] = weights
  }
  return result
}

export function storedVariationWeights(weights: TileVariationWeights): Record<string, Record<string, number>> {
  return Object.fromEntries(Object.entries(weights).map(([base, entries]) => [base, { ...entries }]))
}
