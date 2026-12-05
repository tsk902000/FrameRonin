import { isAutoRule, ruleLayout, retile, type AutoRule } from './autotiles'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'
export { TILE_MAP_MAX_ATLAS_BYTES } from './tileMapLimits'
export const TILE_MAP_MAX_SIDE = 64
export const TILE_MAP_MAX_TILE_SIZE = 128
export const TILE_MAP_MAX_PALETTE_TILES = 1024
const MAX_IMAGE_SIDE = 4096
const MAX_BASE64_LENGTH = Math.ceil(TILE_MAP_MAX_ATLAS_BYTES / 3) * 4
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

interface TileMapProject extends TileMapGrid {
  version: 1
  autoRule?: AutoRule
  atlas: { name: string; png: string }
  cells: number[]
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

export function getAtlasGrid(image: ImageDimensions, settings: TileMapGrid) {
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

export async function packSpacedAtlas(file: File, grid: TileMapGrid, spacing: AtlasSpacing, rule?: AutoRule) {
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

export function drawTileMap(ctx: CanvasRenderingContext2D, atlas: ImageBitmap | undefined, grid: TileMapGrid, cells: number[]) {
  ctx.clearRect(0, 0, grid.columns * grid.tileWidth, grid.rows * grid.tileHeight)
  if (!atlas) return
  const layout = getAtlasGrid(atlas, grid)
  if (!layout) return
  ctx.imageSmoothingEnabled = false
  cells.forEach((tile, index) => {
    if (tile < 0) return
    ctx.drawImage(
      atlas,
      (tile % layout.columns) * grid.tileWidth,
      Math.floor(tile / layout.columns) * grid.tileHeight,
      grid.tileWidth,
      grid.tileHeight,
      (index % grid.columns) * grid.tileWidth,
      Math.floor(index / grid.columns) * grid.tileHeight,
      grid.tileWidth,
      grid.tileHeight,
    )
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

export async function saveTileMapProject(grid: TileMapGrid, cells: number[], atlas: File, autoRule?: AutoRule): Promise<Blob> {
  const project: TileMapProject = {
    version: 1,
    ...grid,
    autoRule,
    cells,
    atlas: { name: atlas.name, png: await atlasBase64(atlas) },
  }
  return new Blob([JSON.stringify(project)], { type: 'application/json' })
}

export async function loadTileMapProject(file: Blob) {
  if (file.size > MAX_BASE64_LENGTH + 128 * 1024) throw new Error('INVALID_TILE_PROJECT')
  const value = JSON.parse(await file.text()) as Partial<TileMapProject> | null
  if (!value || value.version !== 1 || !value.atlas || typeof value.atlas.name !== 'string'
    || typeof value.atlas.png !== 'string' || value.atlas.png.length > MAX_BASE64_LENGTH
    || value.atlas.png.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.atlas.png)) {
    throw new Error('INVALID_TILE_PROJECT')
  }
  const grid = {
    columns: value.columns,
    rows: value.rows,
    tileWidth: value.tileWidth,
    tileHeight: value.tileHeight,
  } as TileMapGrid
  if (!validTileMapGrid(grid) || !Array.isArray(value.cells) || value.cells.length !== grid.columns * grid.rows) {
    throw new Error('INVALID_TILE_PROJECT')
  }
  const decoded = atob(value.atlas.png)
  const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0))
  const atlas = new File([bytes], value.atlas.name.slice(0, 120) || 'tileset.png', { type: 'image/png' })
  const bitmap = await readTileAtlas(atlas)
  const layout = getAtlasGrid(bitmap, grid)
  if (!layout || !value.cells.every((cell) => Number.isInteger(cell) && cell >= EMPTY_TILE && cell < layout.columns * layout.rows)) {
    bitmap.close()
    throw new Error('INVALID_TILE_PROJECT')
  }
  const autoRule = value.autoRule
  if (autoRule !== undefined) {
    if (!isAutoRule(autoRule) || bitmap.width !== ruleLayout(autoRule).columns * grid.tileWidth
      || bitmap.height !== ruleLayout(autoRule).rows * grid.tileHeight
      || value.cells.some(cell => cell >= ruleLayout(autoRule).masks.length)) {
      bitmap.close()
      throw new Error('INVALID_TILE_PROJECT')
    }
  }
  return { atlas, bitmap, grid, autoRule, cells: autoRule ? retile(value.cells, grid.columns, autoRule) : value.cells }
}
