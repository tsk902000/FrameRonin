import { ruleLayout } from './autotiles'
import { projectAtlasFile } from './tileIsometric'
import { TILE_MAP_MAX_IMAGE_PIXELS, TILE_MAP_MAX_IMAGE_SIDE } from './tileMapLimits'

/**
 * Themed terrain atlas (lab "tile 16/47"): an original 128 × 128 layout reference of four 3 × 3 "island"
 * samples (base terrain surrounded by a border terrain) on a 16 px grid. A local image agent restyles it;
 * the result is hard-scaled back to 128 px and every group is expanded into a Blob 47 set (plus the pure
 * border tile) by quarter-tile composition, so four terrain relations come out of one image.
 * Scope: flat two-terrain transitions only; cliff, wall, notch and decoration groups are not produced.
 */
export const THEME_REFERENCE_SIZE = 128
export const THEME_CELL = 16
export const THEME_GROUPS = 4
export const THEME_SET_TILES = 48
export const THEME_SET_COLUMNS = 8
export const THEME_SHEET_TILES = THEME_SET_TILES * THEME_GROUPS
/** Sheet widths in tiles, narrowest first: large tiles need a wider sheet to stay within the image side limit. */
const THEME_COLUMN_CHOICES = [THEME_SET_COLUMNS, 16, 24, 48, 96]
const GROUP_SIDE = 3
const NOTCH_DIVISOR = 4

export interface ThemeGroup {
  base: string
  border: string
}

/** Placeholder colours of the reference, per group: [base, border]. */
const REFERENCE_COLOURS: readonly [string, string][] = [
  ['#4f9e3a', '#c9a36a'], ['#4f9e3a', '#3c78c8'], ['#8a8a86', '#4f9e3a'], ['#e0c27a', '#3c78c8'],
]

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Cell (column, row) of the reference where a group's nine-grid starts: top-left, top-right, bottom-left, bottom-right. */
export function groupOrigin(group: number): { x: number; y: number } {
  return { x: 1 + (group % 2) * GROUP_SIDE, y: 1 + Math.floor(group / 2) * GROUP_SIDE }
}

function hash(x: number, y: number) {
  let h = Math.imul(x + 0x3c6ef372, 0x9e3779b1) ^ Math.imul(y + 0x1b873593, 0x85ebca6b)
  h ^= h >>> 13
  return (Math.imul(h, 0xc2b2ae35) >>> 0) % 5
}

/** A little deterministic texture so the agent reads the samples as materials, not flat colour. */
function shade(ctx: Context2D, x0: number, y0: number, side: number) {
  for (let y = y0; y < y0 + side; y++) for (let x = x0; x < x0 + side; x++) {
    const n = hash(x, y)
    if (n > 1) continue
    ctx.fillStyle = n === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)'
    ctx.fillRect(x, y, 1, 1)
  }
}

/** Draw the layout reference: an empty checkered ring and four nine-grid islands. */
export function drawThemeReference(ctx: Context2D): void {
  const size = THEME_REFERENCE_SIZE
  ctx.clearRect(0, 0, size, size)
  for (let y = 0; y < size / THEME_CELL; y++) for (let x = 0; x < size / THEME_CELL; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#d9d9d9' : '#f2f2f2'
    ctx.fillRect(x * THEME_CELL, y * THEME_CELL, THEME_CELL, THEME_CELL)
  }
  REFERENCE_COLOURS.forEach(([base, border], group) => {
    const origin = groupOrigin(group)
    const x0 = origin.x * THEME_CELL, y0 = origin.y * THEME_CELL, side = GROUP_SIDE * THEME_CELL
    const band = THEME_CELL / NOTCH_DIVISOR
    ctx.fillStyle = border
    ctx.fillRect(x0, y0, side, side)
    ctx.fillStyle = base
    ctx.beginPath()
    ctx.roundRect(x0 + band, y0 + band, side - band * 2, side - band * 2, band)
    ctx.fill()
    shade(ctx, x0, y0, side)
  })
}

/** The reference as a PNG file (sent to the image agent and offered for download). */
export async function themeReferenceFile(): Promise<File> {
  const canvas = new OffscreenCanvas(THEME_REFERENCE_SIZE, THEME_REFERENCE_SIZE)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  drawThemeReference(ctx)
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'terrain-layout-reference.png', { type: 'image/png' })
}

type Nine = readonly ImageData[]

/** Nine-grid cells of a group, row-major (NW, N, NE, W, C, E, SW, S, SE), from the 128 px image. */
function nineGrid(image: ImageData, group: number): Nine {
  const origin = groupOrigin(group)
  return Array.from({ length: 9 }, (_, index) => {
    const cell = new ImageData(THEME_CELL, THEME_CELL)
    const sx = (origin.x + index % 3) * THEME_CELL, sy = (origin.y + Math.floor(index / 3)) * THEME_CELL
    for (let y = 0; y < THEME_CELL; y++) {
      const from = ((sy + y) * image.width + sx) * 4
      cell.data.set(image.data.subarray(from, from + THEME_CELL * 4), y * THEME_CELL * 4)
    }
    return cell
  })
}

const NW = 0, N = 1, NE = 2, W = 3, C = 4, E = 5, SW = 6, S = 7, SE = 8
// Quarter tiles: [vertical side bit, horizontal side bit, diagonal bit, corner cell,
//   cell when only the vertical side is open, cell when only the horizontal side is open, corner x, corner y]
const QUARTERS = [
  [1, 8, 128, NW, N, W, 0, 0], [1, 2, 16, NE, N, E, 1, 0], [4, 8, 64, SW, S, W, 0, 1], [4, 2, 32, SE, S, E, 1, 1],
] as const

/** One Blob 47 tile composed from quarter tiles of the nine-grid; inside corners cut a notch of border terrain. */
export function composeBlobTile(mask: number, nine: Nine): ImageData {
  const out = new ImageData(THEME_CELL, THEME_CELL)
  const half = THEME_CELL / 2, notch = THEME_CELL / NOTCH_DIVISOR
  for (const [vertical, horizontal, diagonal, corner, verticalOpen, horizontalOpen, kx, ky] of QUARTERS) {
    const a = (mask & vertical) !== 0, b = (mask & horizontal) !== 0
    const source = a && b ? C : a ? horizontalOpen : b ? verticalOpen : corner
    const inner = a && b && !(mask & diagonal)
    for (let y = ky * half; y < (ky + 1) * half; y++) for (let x = kx * half; x < (kx + 1) * half; x++) {
      const dx = kx ? THEME_CELL - 0.5 - x : x + 0.5, dy = ky ? THEME_CELL - 0.5 - y : y + 0.5
      const from = nine[inner && dx * dx + dy * dy < notch * notch ? corner : source]
      const i = (y * THEME_CELL + x) * 4
      out.data.set(from.data.subarray(i, i + 4), i)
    }
  }
  return out
}

/** The pure border tile: the border corner of the NW cell, mirrored across the tile so it repeats without seams. */
export function composeBorderTile(nine: Nine): ImageData {
  const out = new ImageData(THEME_CELL, THEME_CELL)
  const band = THEME_CELL / NOTCH_DIVISOR
  const mirror = (value: number) => {
    const period = value % (band * 2)
    return period < band ? period : band * 2 - 1 - period
  }
  for (let y = 0; y < THEME_CELL; y++) for (let x = 0; x < THEME_CELL; x++) {
    const from = (mirror(y) * THEME_CELL + mirror(x)) * 4
    out.data.set(nine[NW].data.subarray(from, from + 4), (y * THEME_CELL + x) * 4)
  }
  return out
}

export interface ThemeSheetOptions {
  tileWidth: number
  tileHeight: number
  /** Isometric projects get the sets projected into 2:1 diamonds (tile width must be twice the height). */
  isometric: boolean
}

/** Hard-scale an image to the 128 px reference size (nearest neighbour) and read its pixels. */
async function referencePixels(image: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(image)
  try {
    const canvas = new OffscreenCanvas(THEME_REFERENCE_SIZE, THEME_REFERENCE_SIZE)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(bitmap, 0, 0, THEME_REFERENCE_SIZE, THEME_REFERENCE_SIZE)
    return ctx.getImageData(0, 0, THEME_REFERENCE_SIZE, THEME_REFERENCE_SIZE)
  } finally {
    bitmap.close()
  }
}

/**
 * Tiles per row of the themed sheet for this tile size (8 when it fits), or undefined when four sets of 48 tiles
 * cannot fit in one sheet within the image side and pixel limits at all. Tile i of the sheet is always cell i.
 */
export function themeSheetColumns(size: { tileWidth: number; tileHeight: number }): number | undefined {
  return THEME_COLUMN_CHOICES.find(columns => {
    const width = columns * size.tileWidth, height = Math.ceil(THEME_SHEET_TILES / columns) * size.tileHeight
    return width <= TILE_MAP_MAX_IMAGE_SIDE && height <= TILE_MAP_MAX_IMAGE_SIDE && width * height <= TILE_MAP_MAX_IMAGE_PIXELS
  })
}

/** Compose four Blob 47 sets (48 tiles each: the masks, then the border tile), row-major `columns` per row, at 16 px. */
function composeSets(pixels: ImageData, columns: number): OffscreenCanvas {
  const masks = ruleLayout('terrain47').masks
  const canvas = new OffscreenCanvas(columns * THEME_CELL, Math.ceil(THEME_SHEET_TILES / columns) * THEME_CELL)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  for (let group = 0; group < THEME_GROUPS; group++) {
    const nine = nineGrid(pixels, group)
    const tiles = [...masks.map(mask => composeBlobTile(mask, nine)), composeBorderTile(nine)]
    tiles.forEach((tile, index) => {
      const cell = group * THEME_SET_TILES + index
      ctx.putImageData(tile, (cell % columns) * THEME_CELL, Math.floor(cell / columns) * THEME_CELL)
    })
  }
  return canvas
}

/** Turn a restyled reference into one sheet of four terrain sets at the project's tile size, `themeSheetColumns` wide. */
export async function buildThemeSheet(image: Blob, options: ThemeSheetOptions): Promise<File> {
  const columns = themeSheetColumns(options)
  if (!columns) throw new Error('THEME_SHEET_TOO_LARGE')
  const sets = composeSets(await referencePixels(image), columns)
  const side = options.isometric ? options.tileHeight : undefined
  const width = side ?? options.tileWidth, height = side ?? options.tileHeight
  const scaled = new OffscreenCanvas(sets.width / THEME_CELL * width, sets.height / THEME_CELL * height)
  const ctx = scaled.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sets, 0, 0, scaled.width, scaled.height)
  const file = new File([await scaled.convertToBlob({ type: 'image/png' })], 'themed-terrain.png', { type: 'image/png' })
  return side ? projectAtlasFile(file, side) : file
}

/** The agent request: restyle the reference without moving anything. */
export function themePrompt(theme: string, groups: readonly ThemeGroup[]): string {
  const where = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
  return [
    `Restyle the attached tile layout reference into a ${theme.trim() || 'fantasy'} pixel-art terrain set.`,
    'It is 128 × 128 pixels on a 16-pixel grid. Keep the layout exactly: the outer ring of cells stays an empty checkerboard,',
    'and each of the four 3 × 3 groups stays an island of one terrain surrounded by a band of another terrain.',
    ...groups.map((group, index) => `Group ${index + 1} (${where[index]}): ${group.base} inside, ${group.border} around it.`),
    'Only change materials and colours. Keep the edges seamless where cells meet. No text, grid lines, objects, characters or new shapes.',
  ].join('\n')
}
