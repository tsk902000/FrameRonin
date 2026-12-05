import {
  cutoffLimit, maxTileCount, setProxy, sourceCellCount, TILE_EDGES, TILE_MAP_MAX_SOURCES, TILE_MAX_COMPOSITE_LAYERS,
  TILE_ROTATIONS, TILE_SOURCE_NAME_LENGTH, type TileDefinition, type TileSetModel, type TileSize, type TileSourceLayer,
  type TileSourceMeta,
} from './tileDefinitions'

/** How the tile set is written into a version 2 project file (source images are base64 PNG). */
export interface StoredTileSource {
  id: string
  name: string
  png: string
}

export interface StoredTileSet {
  columns: number
  sources: StoredTileSource[]
  tiles: TileDefinition[]
  proxies: Record<string, number>
}

const ID_PATTERN = /^[\w-]{1,64}$/
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/

function invalid(): never {
  throw new Error('INVALID_TILE_PROJECT')
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function storedTileSet(model: TileSetModel, pngs: ReadonlyMap<string, string>): StoredTileSet {
  return {
    columns: model.columns,
    sources: model.sources.map(source => ({ id: source.id, name: source.name, png: pngs.get(source.id) ?? invalid() })),
    tiles: model.tiles.map(definition => ({ layers: definition.layers.map(layer => ({ ...layer, cutoff: { ...layer.cutoff } })) })),
    proxies: Object.fromEntries(Object.entries(model.proxies).map(([alias, target]) => [alias, target])),
  }
}

/** Validate the source list of a stored tile set; the PNG data is checked again when it is decoded. */
export function parseStoredSources(value: unknown, maxBase64: number): StoredTileSource[] {
  if (!isObject(value) || !Array.isArray(value.sources) || value.sources.length < 1 || value.sources.length > TILE_MAP_MAX_SOURCES) invalid()
  const seen = new Set<string>()
  return value.sources.map((entry: unknown) => {
    if (!isObject(entry) || typeof entry.id !== 'string' || !ID_PATTERN.test(entry.id) || seen.has(entry.id)) invalid()
    if (typeof entry.png !== 'string' || entry.png.length > maxBase64 || entry.png.length % 4 !== 0 || !BASE64_PATTERN.test(entry.png)) invalid()
    seen.add(entry.id)
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.slice(0, TILE_SOURCE_NAME_LENGTH) : 'source.png'
    return { id: entry.id, name, png: entry.png }
  })
}

function isCount(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
}

function parseLayer(value: unknown, cells: ReadonlyMap<string, number>, size: TileSize): TileSourceLayer {
  if (!isObject(value) || typeof value.source !== 'string') invalid()
  const count = cells.get(value.source)
  const rotation = value.rotation
  if (count === undefined || !isCount(value.cell, 0, count - 1)) invalid()
  if (!TILE_ROTATIONS.includes(rotation as never) || ((rotation === 90 || rotation === 270) && size.tileWidth !== size.tileHeight)) invalid()
  if (typeof value.flipX !== 'boolean' || typeof value.flipY !== 'boolean' || !isObject(value.cutoff)) invalid()
  const stored = value.cutoff
  const cutoff = Object.fromEntries(TILE_EDGES.map(edge => {
    const amount = stored[edge]
    if (!isCount(amount, 0, cutoffLimit(size, edge))) invalid()
    return [edge, amount]
  })) as Record<(typeof TILE_EDGES)[number], number>
  return { source: value.source, cell: value.cell, rotation: rotation as TileSourceLayer['rotation'], flipX: value.flipX, flipY: value.flipY, cutoff }
}

function parseProxies(value: unknown, model: TileSetModel): TileSetModel {
  if (value === undefined) return model
  if (!isObject(value)) invalid()
  let next = model
  for (const [alias, target] of Object.entries(value)) {
    const from = Number(alias)
    if (!isCount(from, 0, model.tiles.length - 1) || !isCount(target, 0, model.tiles.length - 1)) invalid()
    const result = setProxy(next, from, target)
    if (typeof result === 'string') invalid()
    next = result
  }
  return next
}

/** Validate a stored tile set against its decoded sources and the project tile size; throws on anything malformed. */
export function parseTileSetModel(value: unknown, sources: readonly TileSourceMeta[], size: TileSize): TileSetModel {
  if (!isObject(value) || !isCount(value.columns, 1, 1024) || !Array.isArray(value.tiles)) invalid()
  const columns = value.columns
  const tiles = value.tiles
  if (tiles.length < columns || tiles.length % columns !== 0 || tiles.length > maxTileCount(columns, size)) invalid()
  const cells = new Map(sources.map(source => [source.id, sourceCellCount(source, size)]))
  const definitions = tiles.map((entry: unknown): TileDefinition => {
    if (!isObject(entry) || !Array.isArray(entry.layers) || entry.layers.length > TILE_MAX_COMPOSITE_LAYERS) invalid()
    return { layers: entry.layers.map(layer => parseLayer(layer, cells, size)) }
  })
  return parseProxies(value.proxies, { columns, sources: [...sources], tiles: definitions, proxies: {} })
}
