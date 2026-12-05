import { isAutoRule, ruleLayout, retile, type AutoRule } from './autotiles'
import { borderAnchors, borderRule, isBorderEdgeStyle, BORDER_EDGE_MAX, BORDER_EDGE_MIN, type BorderRelation } from './tileBorders'
import { isoTileError, isTileMapShape, type TileMapShape } from './tileIsometric'
import {
  newLayerId, TILE_LAYER_NAME_LENGTH, TILE_MAP_MAX_LAYERS, TILE_MAP_MAX_VARIANTS, type TileLayer, type TileVariations,
} from './tileLayers'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'
import { parseProps, type TileProp } from './tileProps'
export { TILE_MAP_MAX_ATLAS_BYTES } from './tileMapLimits'
export const TILE_MAP_MAX_SIDE = 64
export const TILE_MAP_MAX_TILE_SIZE = 128
export const TILE_MAP_MAX_PALETTE_TILES = 1024
const MAX_IMAGE_SIDE = 4096
const MAX_BASE64_LENGTH = Math.ceil(TILE_MAP_MAX_ATLAS_BYTES / 3) * 4
const MAX_TERRAIN_NAME = 40
export const EMPTY_TILE = -1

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

/** Everything that describes a map apart from the atlas image itself. */
export interface TileMapDocument {
  shape: TileMapShape
  grid: TileMapGrid
  autoRule?: AutoRule
  relation?: BorderRelation
  layers: TileLayer[]
  activeLayer?: string
  variations: TileVariations
  props: TileProp[]
}

interface StoredLayer {
  id?: unknown
  name?: unknown
  visible?: unknown
  cells?: unknown
}

interface TileMapProjectFile extends TileMapGrid {
  version: 1
  shape?: TileMapShape
  autoRule?: AutoRule
  relation?: BorderRelation
  atlas: { name: string; png: string }
  /** Bottom layer, kept for readers of the single-layer format. */
  cells: number[]
  layers?: StoredLayer[]
  activeLayer?: string
  variations?: Record<string, number[]>
  props?: TileProp[]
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

export async function readTileAtlas(file: Blob): Promise<ImageBitmap> {
  if (file.size < 24 || file.size > TILE_MAP_MAX_ATLAS_BYTES) throw new Error('INVALID_TILE_ATLAS')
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

export async function saveTileMapProject(doc: TileMapDocument, atlas: File): Promise<Blob> {
  const project: TileMapProjectFile = {
    version: 1,
    shape: doc.shape,
    ...doc.grid,
    autoRule: doc.autoRule,
    relation: doc.relation,
    cells: doc.layers[0]?.cells ?? [],
    layers: doc.layers.map(({ id, name, visible, cells }) => ({ id, name, visible, cells })),
    activeLayer: doc.activeLayer,
    variations: variationsForFile(doc.variations),
    props: doc.props,
    atlas: { name: atlas.name, png: await atlasBase64(atlas) },
  }
  return new Blob([JSON.stringify(project)], { type: 'application/json' })
}

function invalid(): never {
  throw new Error('INVALID_TILE_PROJECT')
}

function validCells(value: unknown, length: number, tileCount: number): value is number[] {
  return Array.isArray(value) && value.length === length
    && value.every(cell => Number.isInteger(cell) && cell >= EMPTY_TILE && cell < tileCount)
}

function parseLayers(value: Partial<TileMapProjectFile>, length: number, tileCount: number): TileLayer[] {
  const stored: StoredLayer[] = value.layers ?? [{ cells: value.cells }]
  if (!Array.isArray(stored) || stored.length < 1 || stored.length > TILE_MAP_MAX_LAYERS) invalid()
  const seen = new Set<string>()
  return stored.map((layer, index) => {
    if (!layer || typeof layer !== 'object' || !validCells(layer.cells, length, tileCount)) invalid()
    const id = typeof layer.id === 'string' && /^[\w-]{1,64}$/.test(layer.id) && !seen.has(layer.id) ? layer.id : newLayerId()
    seen.add(id)
    const name = typeof layer.name === 'string' && layer.name.trim() ? layer.name.slice(0, TILE_LAYER_NAME_LENGTH) : `Layer ${index + 1}`
    return { id, name, visible: layer.visible !== false, cells: [...layer.cells] }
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

function parseRelation(value: unknown, rule: AutoRule | undefined): BorderRelation | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object') invalid()
  const relation = value as Partial<BorderRelation>
  const kind = relation.kind
  if ((kind !== 'blob' && kind !== 'wang') || rule !== borderRule(kind)) invalid()
  const anchors = borderAnchors(kind)
  const name = (n: unknown): n is string => typeof n === 'string' && n.length > 0 && n.length <= MAX_TERRAIN_NAME
  if (!name(relation.base) || !name(relation.border) || relation.fill !== anchors.fill || relation.full !== anchors.full
    || typeof relation.edge !== 'number' || relation.edge < BORDER_EDGE_MIN || relation.edge > BORDER_EDGE_MAX
    || !isBorderEdgeStyle(relation.style) || typeof relation.outline !== 'boolean') invalid()
  return {
    kind, base: relation.base, border: relation.border, fill: anchors.fill, full: anchors.full,
    edge: relation.edge, style: relation.style, outline: relation.outline,
  }
}

function parseHeader(value: Partial<TileMapProjectFile> | null) {
  if (!value || value.version !== 1 || !value.atlas || typeof value.atlas.name !== 'string'
    || typeof value.atlas.png !== 'string' || value.atlas.png.length > MAX_BASE64_LENGTH
    || value.atlas.png.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.atlas.png)) invalid()
  const grid = { columns: value.columns, rows: value.rows, tileWidth: value.tileWidth, tileHeight: value.tileHeight } as TileMapGrid
  const shape = value.shape ?? 'orthogonal'
  if (!validTileMapGrid(grid) || !isTileMapShape(shape) || (shape === 'isometric' && isoTileError(grid))) invalid()
  const autoRule = value.autoRule
  if (autoRule !== undefined && !isAutoRule(autoRule)) invalid()
  return { grid, shape, autoRule, png: value.atlas.png, name: value.atlas.name }
}

function checkRuleAtlas(bitmap: ImageBitmap, grid: TileMapGrid, rule: AutoRule, layers: TileLayer[], fill?: number) {
  const layout = ruleLayout(rule)
  if (bitmap.width !== layout.columns * grid.tileWidth || bitmap.height < layout.rows * grid.tileHeight) invalid()
  if (layers.some(layer => layer.cells.some(cell => cell >= layout.masks.length && cell !== fill))) invalid()
}

export interface LoadedTileMapProject {
  atlas: File
  bitmap: ImageBitmap
  doc: TileMapDocument
}

export async function loadTileMapProject(file: Blob): Promise<LoadedTileMapProject> {
  if (file.size > MAX_BASE64_LENGTH + 512 * 1024) invalid()
  const value = JSON.parse(await file.text()) as Partial<TileMapProjectFile> | null
  const header = parseHeader(value)
  const project = value as Partial<TileMapProjectFile>
  const bytes = Uint8Array.from(atob(header.png), (character) => character.charCodeAt(0))
  const atlas = new File([bytes], header.name.slice(0, 120) || 'tileset.png', { type: 'image/png' })
  const bitmap = await readTileAtlas(atlas)
  try {
    const layout = getAtlasGrid(bitmap, header.grid)
    if (!layout) invalid()
    const tileCount = layout.columns * layout.rows
    const layers = parseLayers(project, header.grid.columns * header.grid.rows, tileCount)
    const relation = parseRelation(project.relation, header.autoRule)
    const variations = parseVariations(project.variations, tileCount)
    const props = parseProps(project.props, tileCount)
    const rule = header.autoRule
    if (rule) checkRuleAtlas(bitmap, header.grid, rule, layers, relation?.fill)
    const ruled = rule ? layers.map(layer => ({ ...layer, cells: retile(layer.cells, header.grid.columns, rule, relation?.fill) })) : layers
    const activeLayer = ruled.some(layer => layer.id === project.activeLayer) ? project.activeLayer : ruled[0].id
    return { atlas, bitmap, doc: { shape: header.shape, grid: header.grid, autoRule: rule, relation, layers: ruled, activeLayer, variations, props } }
  } catch (error) {
    bitmap.close()
    throw error
  }
}
