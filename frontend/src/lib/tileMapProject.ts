import { readCollision, type TileCollisionSettings } from './tileCollision'
import { isAutoRule, ruleLayout, retile, type AutoRule, type TileAlias } from './autotiles'
import { isoTileError, isTileMapShape, type TileMapShape } from './tileIsometric'
import {
  newLayerId, TILE_LAYER_NAME_LENGTH, TILE_MAP_MAX_LAYERS, TILE_MAP_MAX_VARIANTS, type TileLayer, type TileVariations,
  type TileVariationWeights,
} from './tileLayers'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'
import { coveredCells, parsePlacements, parseProps, type PropPlacement, type TileProp } from './tileProps'
import { bakeTileSet } from './tileBake'
import { TILE_MAP_MAX_SOURCES, type TileSetModel } from './tileDefinitions'
import { parseSyncRegions, type TileSyncRegion } from './tileImageImport'
import { parseStoredSources, parseTileSetModel, storedTileSet, type StoredTileSet } from './tileSetFile'
import { retileTerrain, type TerrainProxies, type TerrainRelation } from './tileTerrain'
import {
  migrateLegacyRelation, parseRelations, parseTerrainProxies, parseVariationWeights, storedTerrainProxies, storedVariationWeights,
} from './tileTerrainFile'
export { TILE_MAP_MAX_ATLAS_BYTES } from './tileMapLimits'
export const TILE_MAP_MAX_SIDE = 256
export const TILE_MAP_MAX_TILE_SIZE = 256
export const TILE_MAP_MAX_PALETTE_TILES = 1024
const MAX_IMAGE_SIDE = 4096
/** Largest base64 string of an image the user picks (an atlas or a source sheet). */
const MAX_BASE64_LENGTH = Math.ceil(TILE_MAP_MAX_ATLAS_BYTES / 3) * 4
/**
 * A project file holds every source sheet plus the atlas, with room for the JSON around them, so a tile set
 * with every allowed source sheet at its largest still saves. The atlas of a tile set is baked in the editor,
 * so its encoded size has no cap of its own: it is bounded by the image side and pixel limits and by this file
 * limit, which saving checks so that every saved project opens again.
 */
const MAX_PROJECT_BYTES = (TILE_MAP_MAX_SOURCES + 1) * MAX_BASE64_LENGTH + 1024 * 1024
export const EMPTY_TILE = -1
/**
 * Version 1: one atlas. Version 2 adds tile definitions with source sheets, decoration layers and sync regions.
 * Version 3 adds terrain relation sets, terrain proxies, variation weights, prop backgrounds and linked props.
 */
export const TILE_MAP_PROJECT_VERSION = 3

export interface TileMapGrid {
  tileWidth: number
  tileHeight: number
  columns: number
  rows: number
}

interface ImageDimensions {
  width: number
  height: number
}

/** Tile definitions and the source sheet files they draw from; the editor's atlas is baked from these. */
export interface TileSetDocument {
  model: TileSetModel
  files: ReadonlyMap<string, File>
}

/** Everything that describes a map apart from the atlas image itself. */
export interface TileMapDocument {
  shape: TileMapShape
  grid: TileMapGrid
  autoRule?: AutoRule
  /** Generated two-terrain sets inside the tile set (maps without a whole-atlas rule). */
  relations: readonly TerrainRelation[]
  terrainProxies: TerrainProxies
  layers: TileLayer[]
  activeLayer?: string
  variations: TileVariations
  variationWeights: TileVariationWeights
  props: TileProp[]
  tileSet?: TileSetDocument
  syncRegions?: readonly TileSyncRegion[]
  /** Which terrains and tiles block characters; without it, the default for the rule. */
  collision?: TileCollisionSettings
}

interface StoredLayer {
  id?: unknown
  name?: unknown
  visible?: unknown
  cells?: unknown
  raw?: unknown
  placements?: unknown
}

interface TileMapProjectFile extends TileMapGrid {
  version: 1 | 2 | 3
  shape?: TileMapShape
  autoRule?: AutoRule
  /** Versions 1 and 2: the one generated relation, always at the start of a whole-atlas rule. */
  relation?: unknown
  /** The baked atlas: every tile as exporters see it. */
  atlas: { name: string; png: string }
  /** Bottom layer, kept for readers of the single-layer format. */
  cells: number[]
  layers?: StoredLayer[]
  activeLayer?: string
  variations?: Record<string, number[]>
  props?: TileProp[]
  tileSet?: StoredTileSet
  syncRegions?: TileSyncRegion[]
  relations?: TerrainRelation[]
  terrainProxies?: Record<string, number>
  variationWeights?: Record<string, Record<string, number>>
  /** Any version: solid terrain names and solid tiles, checked on load like every other field. */
  collision?: TileCollisionSettings
}

const PNG_HEADER = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]

function isBoundedInteger(value: unknown, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maximum
}

function validImageSize(width: number, height: number) {
  return isBoundedInteger(width, MAX_IMAGE_SIDE) && isBoundedInteger(height, MAX_IMAGE_SIDE) && width * height <= TILE_MAP_MAX_IMAGE_PIXELS
}

export function validTileMapGrid(grid: TileMapGrid): boolean {
  return isBoundedInteger(grid.columns, TILE_MAP_MAX_SIDE) && isBoundedInteger(grid.rows, TILE_MAP_MAX_SIDE)
    && isBoundedInteger(grid.tileWidth, TILE_MAP_MAX_TILE_SIZE) && isBoundedInteger(grid.tileHeight, TILE_MAP_MAX_TILE_SIZE)
    && validImageSize(grid.columns * grid.tileWidth, grid.rows * grid.tileHeight)
}

export function getAtlasGrid(image: ImageDimensions, settings: TileMapGrid): { columns: number; rows: number } | null {
  const columns = Math.floor(image.width / settings.tileWidth)
  const rows = Math.floor(image.height / settings.tileHeight)
  if (columns < 1 || rows < 1 || columns * rows > TILE_MAP_MAX_PALETTE_TILES) return null
  return { columns, rows }
}

/** Decode a PNG within the image side and pixel limits; `maxBytes` caps its encoded size. */
async function decodeTilePng(file: Blob, maxBytes: number): Promise<ImageBitmap> {
  if (file.size < 24 || file.size > maxBytes) throw new Error('INVALID_TILE_ATLAS')
  const header = new Uint8Array(await file.slice(0, 24).arrayBuffer())
  if (!PNG_HEADER.every((byte, index) => header[index] === byte)) throw new Error('INVALID_TILE_ATLAS')
  const data = new DataView(header.buffer)
  const width = data.getUint32(16)
  const height = data.getUint32(20)
  if (!validImageSize(width, height)) throw new Error('INVALID_TILE_ATLAS')
  const bitmap = await createImageBitmap(file)
  if (bitmap.width !== width || bitmap.height !== height) {
    bitmap.close()
    throw new Error('INVALID_TILE_ATLAS')
  }
  return bitmap
}

/** Decode an atlas or source sheet the user picked (at most `TILE_MAP_MAX_ATLAS_BYTES`). */
export function readTileAtlas(file: Blob): Promise<ImageBitmap> {
  return decodeTilePng(file, TILE_MAP_MAX_ATLAS_BYTES)
}

/** Decode a project's atlas, which may be a baked one larger than any picked image. */
function readProjectAtlas(file: Blob): Promise<ImageBitmap> {
  return decodeTilePng(file, MAX_PROJECT_BYTES)
}

export interface AtlasSpacing {
  marginX: number
  marginY: number
  gapX: number
  gapY: number
}

export async function packSpacedAtlas(file: File, grid: TileMapGrid, spacing: AtlasSpacing, rule?: AutoRule): Promise<File> {
  const bitmap = await readTileAtlas(file)
  try {
    const { marginX, marginY, gapX, gapY } = spacing
    if (!Object.values(spacing).every(n => Number.isInteger(n) && n >= 0)) throw new Error('Invalid atlas spacing')
    const innerW = bitmap.width - 2 * marginX, innerH = bitmap.height - 2 * marginY
    const shape = rule && ruleLayout(rule)
    const w = shape ? (innerW - gapX * (shape.columns - 1)) / shape.columns : grid.tileWidth
    const h = shape ? (innerH - gapY * (shape.rows - 1)) / shape.rows : grid.tileHeight
    const cols = (innerW + gapX) / (w + gapX), rows = (innerH + gapY) / (h + gapY)
    if (!isBoundedInteger(w, TILE_MAP_MAX_TILE_SIZE) || !isBoundedInteger(h, TILE_MAP_MAX_TILE_SIZE)
      || !isBoundedInteger(cols, TILE_MAP_MAX_PALETTE_TILES) || !isBoundedInteger(rows, TILE_MAP_MAX_PALETTE_TILES)
      || cols * rows > TILE_MAP_MAX_PALETTE_TILES) throw new Error('Spacing does not fit the atlas grid')
    const canvas = new OffscreenCanvas(cols * w, rows * h)
    const ctx = canvas.getContext('2d')!
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      ctx.drawImage(bitmap, marginX + x * (w + gapX), marginY + y * (h + gapY), w, h, x * w, y * h, w, h)
    }
    return new File([await canvas.convertToBlob({ type: 'image/png' })], file.name, { type: 'image/png' })
  } finally { bitmap.close() }
}

export function resizeTileMapCells(
  cells: number[],
  previous: TileMapGrid,
  next: TileMapGrid,
  tileCount: number,
  atlasColumns?: { previous: number; next: number },
): number[] {
  return Array.from({ length: next.columns * next.rows }, (_, index) => {
    const x = index % next.columns
    const y = Math.floor(index / next.columns)
    if (x >= previous.columns || y >= previous.rows) return EMPTY_TILE
    const value = cells[y * previous.columns + x]
    if (value < 0) return EMPTY_TILE
    if (!atlasColumns) return value < tileCount ? value : EMPTY_TILE

    const col = (value % atlasColumns.previous) * previous.tileWidth / next.tileWidth
    const row = Math.floor(value / atlasColumns.previous) * previous.tileHeight / next.tileHeight
    const remapped = row * atlasColumns.next + col
    return Number.isInteger(col) && Number.isInteger(row) && col < atlasColumns.next && remapped < tileCount
      ? remapped : EMPTY_TILE
  })
}

function atlasBase64(atlas: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(atlas)
  })
}

function variationsForFile(variations: TileVariations): Record<string, number[]> {
  return Object.fromEntries(Object.entries(variations).map(([key, list]) => [key, [...list]]))
}

/** Whether the document uses anything only version 3 can hold. */
function needsVersion3(doc: TileMapDocument): boolean {
  return doc.relations.length > 0 || Object.keys(doc.terrainProxies).length > 0 || Object.keys(doc.variationWeights).length > 0
    || doc.props.some(prop => prop.background !== undefined) || doc.layers.some(layer => layer.placements?.length)
}

/** The lowest format version that holds the document, so plain one-atlas projects stay readable as version 1. */
export function tileProjectVersion(doc: TileMapDocument): 1 | 2 | 3 {
  if (needsVersion3(doc)) return TILE_MAP_PROJECT_VERSION
  return doc.tileSet || doc.syncRegions?.length || doc.layers.some(layer => layer.raw) ? 2 : 1
}

function storedLayer({ id, name, visible, cells, raw, placements }: TileLayer, version: number) {
  return {
    id, name, visible, cells, ...(raw ? { raw } : {}),
    ...(version === 3 && placements?.length ? { placements: placements.map(placement => ({ ...placement })) } : {}),
  }
}

async function storedTileSetFor(tileSet: TileSetDocument): Promise<StoredTileSet> {
  const pngs = new Map<string, string>()
  for (const source of tileSet.model.sources) {
    const file = tileSet.files.get(source.id)
    if (!file) throw new Error('MISSING_TILE_SOURCE')
    pngs.set(source.id, await atlasBase64(file))
  }
  return storedTileSet(tileSet.model, pngs)
}

/** Width and height from a PNG header, or null when the file is not a PNG. */
async function pngSize(file: Blob): Promise<ImageDimensions | null> {
  if (file.size < 24) return null
  const header = new Uint8Array(await file.slice(0, 24).arrayBuffer())
  if (!PNG_HEADER.every((byte, index) => header[index] === byte)) return null
  const data = new DataView(header.buffer)
  return { width: data.getUint32(16), height: data.getUint32(20) }
}

/** Tiles the loader will see: those of the tile set (its atlas is baked again on load) or of the plain atlas. */
async function savedTileCount(doc: TileMapDocument, atlas: File): Promise<number> {
  if (doc.tileSet) return doc.tileSet.model.tiles.length
  const size = await pngSize(atlas)
  const layout = size && getAtlasGrid(size, doc.grid)
  return layout ? layout.columns * layout.rows : invalid()
}

/**
 * Run the loader's checks of the version 3 fields on the document before writing it, so that terrain relations,
 * proxies and variation weights the editor got wrong fail the save instead of producing a file that never opens.
 */
async function checkVersion3Fields(doc: TileMapDocument, atlas: File): Promise<void> {
  const tileCount = await savedTileCount(doc, atlas)
  const relations = parseRelations(doc.relations.map(relation => ({ ...relation })), tileCount)
  if (doc.autoRule && relations.length) invalid()
  parseTerrainProxies(storedTerrainProxies(doc.terrainProxies), tileCount, relations, doc.autoRule)
  parseVariationWeights(storedVariationWeights(doc.variationWeights), parseVariations(variationsForFile(doc.variations), tileCount), tileCount)
}

export async function saveTileMapProject(doc: TileMapDocument, atlas: File): Promise<Blob> {
  const version = tileProjectVersion(doc)
  if (version === 3) await checkVersion3Fields(doc, atlas)
  const project: TileMapProjectFile = {
    version,
    shape: doc.shape,
    ...doc.grid,
    autoRule: doc.autoRule,
    cells: doc.layers[0]?.cells ?? [],
    layers: doc.layers.map(layer => storedLayer(layer, version)),
    activeLayer: doc.activeLayer,
    variations: variationsForFile(doc.variations),
    props: doc.props,
    atlas: { name: atlas.name, png: await atlasBase64(atlas) },
    ...(version >= 2 ? {
      tileSet: doc.tileSet && await storedTileSetFor(doc.tileSet),
      syncRegions: doc.syncRegions?.map(region => ({ ...region })) ?? [],
    } : {}),
    ...(doc.collision ? { collision: { solidTerrains: [...doc.collision.solidTerrains], solidTiles: [...doc.collision.solidTiles] } } : {}),
    ...(version === 3 ? {
      relations: doc.relations.map(relation => ({ ...relation })),
      terrainProxies: storedTerrainProxies(doc.terrainProxies),
      variationWeights: storedVariationWeights(doc.variationWeights),
    } : {}),
  }
  const blob = new Blob([JSON.stringify(project)], { type: 'application/json' })
  // The loader refuses larger files, so never write one that cannot be opened again.
  if (blob.size > MAX_PROJECT_BYTES) throw new Error('TILE_PROJECT_TOO_LARGE')
  return blob
}

function invalid(): never {
  throw new Error('INVALID_TILE_PROJECT')
}

function validCells(value: unknown, length: number, tileCount: number): value is number[] {
  return Array.isArray(value) && value.length === length
    && value.every(cell => Number.isInteger(cell) && cell >= EMPTY_TILE && cell < tileCount)
}

function parseLayers(value: Partial<TileMapProjectFile>, grid: TileMapGrid, tileCount: number, props: readonly TileProp[]): TileLayer[] {
  const stored: StoredLayer[] = value.layers ?? [{ cells: value.cells }]
  if (!Array.isArray(stored) || stored.length < 1 || stored.length > TILE_MAP_MAX_LAYERS) invalid()
  const seen = new Set<string>()
  return stored.map((layer, index) => {
    if (!layer || typeof layer !== 'object' || !validCells(layer.cells, grid.columns * grid.rows, tileCount)) invalid()
    const id = typeof layer.id === 'string' && /^[\w-]{1,64}$/.test(layer.id) && !seen.has(layer.id) ? layer.id : newLayerId()
    seen.add(id)
    const name = typeof layer.name === 'string' && layer.name.trim() ? layer.name.slice(0, TILE_LAYER_NAME_LENGTH) : `Layer ${index + 1}`
    const placements: PropPlacement[] | undefined = value.version === 3 ? parsePlacements(layer.placements, props, grid) : undefined
    return {
      id, name, visible: layer.visible !== false, cells: [...layer.cells], ...(layer.raw === true ? { raw: true } : {}),
      ...(placements?.length ? { placements } : {}),
    }
  })
}

function parseVariations(value: unknown, tileCount: number): TileVariations {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  const result: Record<number, number[]> = {}
  const inRange = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < tileCount
  for (const [key, list] of Object.entries(value)) {
    const base = Number(key)
    if (!inRange(base) || !Array.isArray(list) || list.length > TILE_MAP_MAX_VARIANTS
      || !list.every(inRange) || new Set(list).size !== list.length || list.includes(base)) invalid()
    if (list.length) result[base] = [...list]
  }
  return result
}

function parseHeader(value: Partial<TileMapProjectFile> | null) {
  if (!value || (value.version !== 1 && value.version !== 2 && value.version !== 3) || !value.atlas || typeof value.atlas.name !== 'string'
    || typeof value.atlas.png !== 'string' || value.atlas.png.length > MAX_PROJECT_BYTES
    || value.atlas.png.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.atlas.png)) invalid()
  const grid = { columns: value.columns, rows: value.rows, tileWidth: value.tileWidth, tileHeight: value.tileHeight } as TileMapGrid
  const shape = value.shape ?? 'orthogonal'
  if (!validTileMapGrid(grid) || !isTileMapShape(shape) || (shape === 'isometric' && isoTileError(grid))) invalid()
  const autoRule = value.autoRule
  if (autoRule !== undefined && !isAutoRule(autoRule)) invalid()
  return { grid, shape, autoRule, png: value.atlas.png, name: value.atlas.name }
}

function checkRuleAtlas(bitmap: ImageBitmap, grid: TileMapGrid, rule: AutoRule, layers: TileLayer[], alias: TileAlias, fill?: number) {
  const layout = ruleLayout(rule)
  if (bitmap.width !== layout.columns * grid.tileWidth || bitmap.height < layout.rows * grid.tileHeight) invalid()
  const target = (cell: number) => alias[cell] ?? cell
  if (layers.some(layer => !layer.raw && layer.cells.some(cell => target(cell) >= layout.masks.length && cell !== fill))) invalid()
}

export interface LoadedTileSource {
  file: File
  /** Decoded pixels: a bitmap, or a canvas copy made synchronously from an already decoded atlas. */
  bitmap: ImageBitmap | OffscreenCanvas
}

export interface LoadedTileMapProject {
  atlas: File
  bitmap: ImageBitmap
  doc: TileMapDocument
  /** Decoded source sheets of a version 2 tile set by source id; empty for one-atlas projects. */
  sources: Map<string, LoadedTileSource>
}

export function closeTileSource(source: LoadedTileSource): void {
  if ('close' in source.bitmap) source.bitmap.close()
}

export function closeTileSources(sources: ReadonlyMap<string, LoadedTileSource>): void {
  for (const source of sources.values()) closeTileSource(source)
}

function base64File(png: string, name: string): File {
  const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0))
  return new File([bytes], name.slice(0, 120) || 'tileset.png', { type: 'image/png' })
}

interface LoadedAtlas {
  atlas: File
  bitmap: ImageBitmap
  sources: Map<string, LoadedTileSource>
  tileSet?: TileSetDocument
}

/** Decode every source sheet, validate the definitions and bake the atlas from them (the stored atlas is not trusted). */
async function loadTileSet(value: unknown, grid: TileMapGrid, name: string): Promise<LoadedAtlas> {
  const stored = parseStoredSources(value, MAX_BASE64_LENGTH)
  const sources = new Map<string, LoadedTileSource>()
  try {
    for (const source of stored) {
      const file = base64File(source.png, source.name)
      sources.set(source.id, { file, bitmap: await readTileAtlas(file) })
    }
    const metas = stored.map(source => {
      const { bitmap } = sources.get(source.id) ?? invalid()
      return { id: source.id, name: source.name, width: bitmap.width, height: bitmap.height }
    })
    const model = parseTileSetModel(value, metas, grid)
    const atlas = await bakeTileSet(model, new Map([...sources].map(([id, source]) => [id, source.bitmap])), grid, name)
    const bitmap = await readProjectAtlas(atlas)
    return { atlas, bitmap, sources, tileSet: { model, files: new Map([...sources].map(([id, source]) => [id, source.file])) } }
  } catch (error) {
    closeTileSources(sources)
    throw error
  }
}

interface ParsedTerrain {
  rule?: AutoRule
  relations: TerrainRelation[]
  proxies: TerrainProxies
}

/**
 * Relations of a version 3 file, or the single relation of a version 1/2 file migrated into a relation at the
 * start of the tile set (its whole-atlas rule is dropped: the same cells are then painted by tile).
 */
function parseTerrain(project: Partial<TileMapProjectFile>, rule: AutoRule | undefined, tileCount: number): ParsedTerrain {
  if (project.version !== 3) {
    const legacy = migrateLegacyRelation(project.relation, rule)
    return legacy ? { relations: [legacy], proxies: {} } : { rule, relations: [], proxies: {} }
  }
  const relations = parseRelations(project.relations, tileCount)
  if (rule && relations.length) invalid()
  return { rule, relations, proxies: parseTerrainProxies(project.terrainProxies, tileCount, relations, rule) }
}

/** Recompute autotiled layers so a file always opens consistent (a no-op for maps saved by the editor). */
function settledLayers(layers: TileLayer[], grid: TileMapGrid, terrain: ParsedTerrain, props: readonly TileProp[]): TileLayer[] {
  const { rule, relations, proxies } = terrain
  return layers.map(layer => {
    if (layer.raw) return layer
    if (rule) return { ...layer, cells: retile(layer.cells, grid.columns, rule, undefined, proxies) }
    if (!relations.length) return layer
    const covered = coveredCells(layer.placements, props, grid)
    return { ...layer, cells: retileTerrain(layer.cells, grid.columns, { relations, proxies, covered }) }
  })
}

function parseDocument(project: Partial<TileMapProjectFile>, header: ReturnType<typeof parseHeader>, loaded: LoadedAtlas): TileMapDocument {
  const layout = getAtlasGrid(loaded.bitmap, header.grid)
  if (!layout) invalid()
  const tileCount = layout.columns * layout.rows
  const props = parseProps(project.props, tileCount)
  const layers = parseLayers(project, header.grid, tileCount, props)
  const variations = parseVariations(project.variations, tileCount)
  const variationWeights = project.version === 3 ? parseVariationWeights(project.variationWeights, variations, tileCount) : {}
  const terrain = parseTerrain(project, header.autoRule, tileCount)
  const legacyFill = project.version !== 3 && terrain.relations[0] ? terrain.relations[0].fill : undefined
  if (header.autoRule) checkRuleAtlas(loaded.bitmap, header.grid, header.autoRule, layers, terrain.proxies, legacyFill)
  const settled = settledLayers(layers, header.grid, terrain, props)
  const activeLayer = settled.some(layer => layer.id === project.activeLayer) ? project.activeLayer : settled[0].id
  const syncRegions = parseSyncRegions(project.version !== 1 ? project.syncRegions : undefined, new Set(settled.map(layer => layer.id)),
    new Set(loaded.tileSet?.model.sources.map(source => source.id) ?? []), header.grid)
  const collision = readCollision(project.collision, tileCount)
  return {
    shape: header.shape, grid: header.grid, autoRule: terrain.rule, relations: terrain.relations, terrainProxies: terrain.proxies,
    layers: settled, activeLayer, variations, variationWeights, props, tileSet: loaded.tileSet, syncRegions, ...(collision ? { collision } : {}),
  }
}

/** Open a version 1 (one atlas), 2 (tile definitions) or 3 (terrain relations) project; older files migrate on load. */
export async function loadTileMapProject(file: Blob): Promise<LoadedTileMapProject> {
  if (file.size > MAX_PROJECT_BYTES) invalid()
  const value = JSON.parse(await file.text()) as Partial<TileMapProjectFile> | null
  const header = parseHeader(value)
  const project = value as Partial<TileMapProjectFile>
  const loaded: LoadedAtlas = project.version !== 1 && project.tileSet !== undefined
    ? await loadTileSet(project.tileSet, header.grid, header.name)
    : await (async () => {
      const atlas = base64File(header.png, header.name)
      return { atlas, bitmap: await readProjectAtlas(atlas), sources: new Map<string, LoadedTileSource>() }
    })()
  try {
    return { atlas: loaded.atlas, bitmap: loaded.bitmap, doc: parseDocument(project, header, loaded), sources: loaded.sources }
  } catch (error) {
    loaded.bitmap.close()
    closeTileSources(loaded.sources)
    throw error
  }
}
