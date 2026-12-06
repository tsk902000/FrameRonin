import { ruleLayout } from './autotiles'
import { borderAnchors, type BorderKind } from './tileBorders'
import { projectAtlasFile } from './tileIsometric'
import { createProp, type TileProp } from './tileProps'
import { TILE_MAP_MAX_IMAGE_PIXELS, TILE_MAP_MAX_IMAGE_SIDE } from './tileMapLimits'
import { aspectFits, locateReference, paddedFrame, THEME_PADDING_COLOUR, type ThemeFit, type ThemeFrame } from './tileThemeFrame'
import {
  drawThemeReference, THEME_CELL, THEME_FEATURES, THEME_GROUPS, THEME_LAYOUTS, themeReferenceSize, wangPictureMask,
  type ThemeCell, type ThemeLayoutId, type ThemeNames,
} from './tileThemeLayouts'

/**
 * Themed terrain atlas (lab "tile 16/47"): a local image agent restyles an original layout reference (see
 * tileThemeLayouts), padded onto the agents' 3:2 canvas (see tileThemeFrame); the padding is cropped off the result,
 * which is hard-scaled back to the reference size and split into its groups:
 * - four flat transition sets: Blob 47 (plus the pure border tile) composed from nine-grid islands by quarter
 *   tiles, or Wang 16 cut straight from the continuous Wang pictures;
 * - mountain/cliff: a Blob 47 plateau-top set over the ground and a 3 × 3 cliff face piece (for the faces tool);
 * - notches: a cave notch and an uphill (stairway) notch, 1 × 3 props stamped into a cliff face;
 * - wall: a Blob 47 wall-top set over the ground and a 3 × 3 wall face piece;
 * - decoration: four single-tile props standing on group 1's inside terrain.
 * A 'flat' sheet holds only the four flat sets (the smaller sheet for large tiles or nearly full projects).
 */
export const BLOB_SET_TILES = 48
export const WANG_SET_TILES = 16
export const THEME_SET_COLUMNS = 8
/** Sheet widths in tiles, narrowest first: large tiles need a wider sheet to stay within the image side limit. */
const THEME_COLUMN_CHOICES = [THEME_SET_COLUMNS, 16, 24, 48, 96]
const NOTCH_DIVISOR = 4
const FACE_SIDE = 3
/** How far (relative) a restyled image's aspect ratio may drift from the reference's before its grid no longer lines up. */
export const THEME_ASPECT_TOLERANCE = 0.03

/** Which groups a themed sheet holds: everything, or only the four flat transition sets. */
export type ThemeScope = 'full' | 'flat'
export type ThemePropKind = 'cliffFace' | 'notch' | 'uphillNotch' | 'wallFace' | 'decoration'
export type ThemeSetRole = 'flat' | 'cliff' | 'wall'

export interface ThemeSetSpec {
  role: ThemeSetRole
  relation: { kind: BorderKind; base: string; border: string }
  /** Sheet index of the set's first tile. */
  local: number
}

export interface ThemePropSpec {
  kind: ThemePropKind
  name: string
  /** 0-based number among props of the same kind (decorations). */
  index: number
  columns: number
  rows: number
  /** Sheet tile indices, row-major. */
  tiles: number[]
  /** Sheet tile index of the background (decorations stand on group 1's inside terrain). */
  background?: number
}

/** What one themed sheet adds: its tiles in order, the terrain sets and the props, all as sheet tile indices. */
export interface ThemePlan {
  layout: ThemeLayoutId
  scope: ThemeScope
  tiles: number
  sets: ThemeSetSpec[]
  props: ThemePropSpec[]
}

function range(from: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => from + i)
}

/** The sheet plan of a layout: sets and props in the order `buildThemeSheet` writes their tiles. */
export function themePlan(id: ThemeLayoutId, names: ThemeNames, propName: (kind: ThemePropKind, index: number) => string,
  scope: ThemeScope = 'full'): ThemePlan {
  const kind = THEME_LAYOUTS[id].flat
  const span = kind === 'blob' ? BLOB_SET_TILES : WANG_SET_TILES
  const ground = names.groups[0]?.base ?? ''
  const sets: ThemeSetSpec[] = names.groups.slice(0, THEME_GROUPS).map((group, index) => ({
    role: 'flat', relation: { kind, base: group.base, border: group.border }, local: index * span,
  }))
  let next = THEME_GROUPS * span
  if (scope === 'flat') return { layout: id, scope, tiles: next, sets, props: [] }
  sets.push({ role: 'cliff', relation: { kind: 'blob', base: names.cliff, border: ground }, local: next })
  sets.push({ role: 'wall', relation: { kind: 'blob', base: names.wall, border: ground }, local: next + BLOB_SET_TILES })
  next += BLOB_SET_TILES * 2
  const take = (count: number) => {
    const tiles = range(next, count)
    next += count
    return tiles
  }
  const groundTile = borderAnchors(kind).full
  const piece = (kind: ThemePropKind, columns: number, rows: number, index = 0, background?: number): ThemePropSpec => ({
    kind, name: propName(kind, index), index, columns, rows, tiles: take(columns * rows), ...(background === undefined ? {} : { background }),
  })
  const props = [
    piece('cliffFace', FACE_SIDE, FACE_SIDE), piece('notch', 1, FACE_SIDE), piece('uphillNotch', 1, FACE_SIDE), piece('wallFace', FACE_SIDE, FACE_SIDE),
    ...range(0, THEME_FEATURES.decorations.count).map(index => piece('decoration', 1, 1, index, groundTile)),
  ]
  return { layout: id, scope, tiles: next, sets, props }
}

/** The plan's props as tile set props, once the sheet's first tile has landed at `first`. */
export function themeTileProps(plan: ThemePlan, first: number): TileProp[] {
  return plan.props.map(spec => createProp(spec.name, { columns: spec.columns, rows: spec.rows, tiles: spec.tiles.map(tile => tile + first) },
    spec.background === undefined ? undefined : spec.background + first))
}

/** The padded canvas a layout's reference is sent on (the agents' 3:2 shape). */
export function themeFrame(id: ThemeLayoutId): ThemeFrame {
  return paddedFrame(themeReferenceSize(id))
}

function padded(reference: OffscreenCanvas, frame: ThemeFrame): OffscreenCanvas {
  const canvas = new OffscreenCanvas(frame.width, frame.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.fillStyle = THEME_PADDING_COLOUR
  ctx.fillRect(0, 0, frame.width, frame.height)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(reference, frame.inner.x, frame.inner.y, frame.inner.width, frame.inner.height)
  return canvas
}

/**
 * The reference as a PNG file (sent to the image agent and offered for download). `pad` scales it by a whole factor
 * onto the agents' 3:2 canvas between flat padding bands, so the agent keeps the layout instead of re-framing it.
 */
export async function themeReferenceFile(id: ThemeLayoutId, pad = false): Promise<File> {
  const { width, height } = themeReferenceSize(id)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  drawThemeReference(ctx, id)
  const output = pad ? padded(canvas, themeFrame(id)) : canvas
  const name = `terrain-layout-${id}${pad ? '-3x2' : ''}.png`
  return new File([await output.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' })
}

type Nine = readonly ImageData[]

function cellPixels(image: ImageData, cell: ThemeCell): ImageData {
  const out = new ImageData(THEME_CELL, THEME_CELL)
  const sx = cell.x * THEME_CELL, sy = cell.y * THEME_CELL
  for (let y = 0; y < THEME_CELL; y++) {
    const from = ((sy + y) * image.width + sx) * 4
    out.data.set(image.data.subarray(from, from + THEME_CELL * 4), y * THEME_CELL * 4)
  }
  return out
}

/** Nine-grid cells (NW, N, NE, W, C, E, SW, S, SE) of an island of `columns × rows` cells: its corners, edge middles and centre. */
function islandNine(image: ImageData, origin: ThemeCell, columns: number, rows: number): Nine {
  const xs = [0, Math.floor(columns / 2), columns - 1], ys = [0, Math.floor(rows / 2), rows - 1]
  return Array.from({ length: 9 }, (_, index) => cellPixels(image, { x: origin.x + xs[index % 3], y: origin.y + ys[Math.floor(index / 3)] }))
}

const NW = 0, N = 1, NE = 2, W = 3, C = 4, E = 5, SW = 6, S = 7, SE = 8
// Quarter tiles: [vertical side bit, horizontal side bit, diagonal bit, corner cell,
//   cell when only the vertical side is open, cell when only the horizontal side is open, corner x, corner y]
const QUARTERS = [
  [1, 8, 128, NW, N, W, 0, 0], [1, 2, 16, NE, N, E, 1, 0], [4, 8, 64, SW, S, W, 0, 1], [4, 2, 32, SE, S, E, 1, 1],
] as const

/** Tile side of the nine-grid cells (even; default THEME_CELL) and the inside-corner notch radius in pixels. */
export interface BlobComposeOptions {
  size?: number
  notch?: number
}

/** One Blob 47 tile composed from quarter tiles of the nine-grid; inside corners cut a notch of border terrain. */
export function composeBlobTile(mask: number, nine: Nine, options: BlobComposeOptions = {}): ImageData {
  const size = options.size ?? THEME_CELL
  const out = new ImageData(size, size)
  const half = size / 2, notch = options.notch ?? size / NOTCH_DIVISOR
  for (const [vertical, horizontal, diagonal, corner, verticalOpen, horizontalOpen, kx, ky] of QUARTERS) {
    const a = (mask & vertical) !== 0, b = (mask & horizontal) !== 0
    const source = a && b ? C : a ? horizontalOpen : b ? verticalOpen : corner
    const inner = a && b && !(mask & diagonal)
    for (let y = ky * half; y < (ky + 1) * half; y++) for (let x = kx * half; x < (kx + 1) * half; x++) {
      const dx = kx ? size - 0.5 - x : x + 0.5, dy = ky ? size - 0.5 - y : y + 0.5
      const from = nine[inner && dx * dx + dy * dy < notch * notch ? corner : source]
      const i = (y * size + x) * 4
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

function blobSet(nine: Nine): ImageData[] {
  return [...ruleLayout('terrain47').masks.map(mask => composeBlobTile(mask, nine)), composeBorderTile(nine)]
}

/** A Wang 16 set cut from a 4 × 4 Wang picture: tile `mask` is the picture cell with those corners. */
function wangSet(image: ImageData, origin: ThemeCell): ImageData[] {
  const tiles: ImageData[] = Array(WANG_SET_TILES)
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) tiles[wangPictureMask(x, y)] = cellPixels(image, { x: origin.x + x, y: origin.y + y })
  return tiles
}

/** Every tile of a layout's sheet in plan order, 16 px each. */
export function themeTiles(image: ImageData, id: ThemeLayoutId, scope: ThemeScope = 'full'): ImageData[] {
  const layout = THEME_LAYOUTS[id]
  const flat = layout.flatOrigins.flatMap(origin => layout.flat === 'blob' ? blobSet(islandNine(image, origin, 3, 3)) : wangSet(image, origin))
  return scope === 'flat' ? flat : [...flat, ...featureTiles(image, layout.features)]
}

/** Tiles of the feature block in plan order: cliff top and wall top sets, then the face, notch and decoration props. */
function featureTiles(image: ImageData, block: ThemeCell): ImageData[] {
  const f = THEME_FEATURES
  const at = (x: number, y: number): ThemeCell => ({ x: block.x + x, y: block.y + y })
  const faceColumn = (column: number) => range(0, FACE_SIDE).map(row => cellPixels(image, at(f.cliffFace.x + column, f.cliffFace.y + row)))
  const cliffPiece = range(0, FACE_SIDE * FACE_SIDE).map(i => cellPixels(image, at(f.cliffFace.x + f.cliffPiece[i % FACE_SIDE], f.cliffFace.y + Math.floor(i / FACE_SIDE))))
  const wallPiece = range(0, FACE_SIDE * FACE_SIDE).map(i => cellPixels(image, at(f.wallFace.x + i % FACE_SIDE, f.wallFace.y + Math.floor(i / FACE_SIDE))))
  return [
    ...blobSet(islandNine(image, at(f.mesa.x, f.mesa.y), f.mesa.columns, f.mesa.rows)),
    ...blobSet(islandNine(image, at(f.wall.x, f.wall.y), f.wall.columns, f.wall.rows)),
    ...cliffPiece, ...faceColumn(f.notch), ...faceColumn(f.uphillNotch), ...wallPiece,
    ...range(0, f.decorations.count).map(i => cellPixels(image, at(f.decorations.x + i, f.decorations.y))),
  ]
}

export interface ThemeSheetOptions {
  tileWidth: number
  tileHeight: number
  /** Isometric projects get the tiles projected into diamonds of the project's tile size (2:1, 3:1, 4:1 …). */
  isometric: boolean
  layout: ThemeLayoutId
  scope: ThemeScope
  /** The reference was sent on the padded 3:2 canvas (`themeReferenceFile(id, true)`). */
  padded?: boolean
}

/** Largest restyled image read back, in pixels (agent results are far smaller). */
const MAX_RESULT_PIXELS = 64 * 1024 * 1024

/** Whether an image of this size keeps the layout reference's aspect ratio, within THEME_ASPECT_TOLERANCE. */
export function themeAspectFits(size: { width: number; height: number }, id: ThemeLayoutId): boolean {
  return aspectFits(size, themeReferenceSize(id), THEME_ASPECT_TOLERANCE)
}

/**
 * Find the layout on a restyled image (dropping the agent padding or letterbox bands; see `locateReference`) and
 * hard-scale it to the reference size (nearest neighbour). Another shape is read approximately, never refused.
 */
async function referencePixels(image: Blob, id: ThemeLayoutId, pad: boolean): Promise<Omit<ThemeSheetBuild, 'file'> & { pixels: ImageData }> {
  const { width, height } = themeReferenceSize(id)
  const bitmap = await createImageBitmap(image)
  try {
    if (bitmap.width * bitmap.height > MAX_RESULT_PIXELS) throw new Error('THEME_IMAGE_TOO_LARGE')
    const full = new OffscreenCanvas(bitmap.width, bitmap.height)
    const fullCtx = full.getContext('2d', { willReadFrequently: true })
    if (!fullCtx) throw new Error('CANVAS_UNAVAILABLE')
    fullCtx.drawImage(bitmap, 0, 0)
    const located = locateReference(fullCtx.getImageData(0, 0, full.width, full.height), { width, height }, pad ? themeFrame(id) : null)
    const { x, y, width: w, height: h } = located.rect
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(full, x, y, w, h, 0, 0, width, height)
    return { pixels: ctx.getImageData(0, 0, width, height), fit: located.fit, size: { width: full.width, height: full.height } }
  } finally {
    bitmap.close()
  }
}

/**
 * Tiles per row of a themed sheet of `tiles` tiles at this tile size (8 when it fits), or undefined when the sheet
 * cannot fit within the image side and pixel limits at all. Tile i of the sheet is always cell i.
 */
export function themeSheetColumns(size: { tileWidth: number; tileHeight: number }, tiles: number): number | undefined {
  return THEME_COLUMN_CHOICES.find(columns => {
    const width = columns * size.tileWidth, height = Math.ceil(tiles / columns) * size.tileHeight
    return width <= TILE_MAP_MAX_IMAGE_SIDE && height <= TILE_MAP_MAX_IMAGE_SIDE && width * height <= TILE_MAP_MAX_IMAGE_PIXELS
  })
}

/** A composed themed sheet and how the restyled image was read back. */
export interface ThemeSheetBuild {
  file: File
  fit: ThemeFit
  /** Pixel size of the restyled image. */
  size: { width: number; height: number }
}

/** Turn a restyled reference into one sheet at the project's tile size, `themeSheetColumns` wide, in plan order. */
export async function buildThemeSheet(image: Blob, options: ThemeSheetOptions): Promise<ThemeSheetBuild> {
  const { pixels, fit, size } = await referencePixels(image, options.layout, !!options.padded)
  const tiles = themeTiles(pixels, options.layout, options.scope)
  const columns = themeSheetColumns(options, tiles.length)
  if (!columns) throw new Error('THEME_SHEET_TOO_LARGE')
  const sets = new OffscreenCanvas(columns * THEME_CELL, Math.ceil(tiles.length / columns) * THEME_CELL)
  const setsCtx = sets.getContext('2d')
  if (!setsCtx) throw new Error('CANVAS_UNAVAILABLE')
  tiles.forEach((tile, cell) => setsCtx.putImageData(tile, (cell % columns) * THEME_CELL, Math.floor(cell / columns) * THEME_CELL))
  const side = options.isometric ? options.tileHeight : undefined
  const width = side ?? options.tileWidth, height = side ?? options.tileHeight
  const scaled = new OffscreenCanvas(columns * width, sets.height / THEME_CELL * height)
  const ctx = scaled.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sets, 0, 0, scaled.width, scaled.height)
  const file = new File([await scaled.convertToBlob({ type: 'image/png' })], 'themed-terrain.png', { type: 'image/png' })
  return { file: side ? await projectAtlasFile(file, side, { tileWidth: options.tileWidth, tileHeight: options.tileHeight }) : file, fit, size }
}
