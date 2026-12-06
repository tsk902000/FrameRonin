/**
 * Frame geometry for advanced reskin projects: slicing the source sheet, packing frames into request grids and
 * cutting generated grids back into per-frame PNGs that keep each frame's original box size.
 */
import { decodeBoundedRaster } from './rasterDimensions'
import { MAX_FRAME_SIDE, MAX_PROJECT_FRAMES, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS, type ChunkLayout, type FrameBox, type SliceSettings } from './reskinProject'
import { canvasBlob, cellRect, context2d, cropCanvas, cutoutBackdrop, flipCanvas, newCanvas, scaleCanvas } from './spriteCanvas'

export const SHEET_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp']
const MAX_RESULT_BYTES = 40 * 1024 * 1024
const MAX_RESULT_PIXELS = 40_000_000
const ASPECT_TOLERANCE = 0.02
/** Alpha above this counts as a drawn pixel when slicing and when checking a returned frame. */
const VISIBLE_ALPHA = 8

/** Why a sheet, slice or generated image was refused; the UI maps `kind` to a message. */
export class ProjectImageError extends Error {
  readonly kind: 'type' | 'bytes' | 'pixels' | 'decode' | 'none' | 'tooMany' | 'frameSize' | 'aspect' | 'mismatch'
  constructor(kind: ProjectImageError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

function asFile(blob: Blob, name: string): File {
  return blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'image/png' })
}

async function decode(blob: Blob, maxBytes: number, maxPixels: number): Promise<HTMLCanvasElement> {
  if (!SHEET_TYPES.includes(blob.type)) throw new ProjectImageError('type', blob.type || 'unknown type')
  if (!blob.size || blob.size > maxBytes) throw new ProjectImageError('bytes', `${blob.size} bytes`)
  let bitmap: ImageBitmap
  try { bitmap = await decodeBoundedRaster(asFile(blob, 'image'), maxBytes, maxPixels) } catch (cause) {
    throw new ProjectImageError(/dimension/i.test(String(cause)) ? 'pixels' : 'decode', cause instanceof Error ? cause.message : String(cause))
  }
  try {
    const canvas = newCanvas(bitmap.width, bitmap.height)
    context2d(canvas).drawImage(bitmap, 0, 0)
    return canvas
  } finally { bitmap.close() }
}

/** Decode an uploaded source sheet within the project limits (18 MB, 16,777,216 px). */
export function loadSheet(blob: Blob): Promise<HTMLCanvasElement> {
  return decode(blob, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS)
}

/** Decode a stored frame or design PNG. */
export function loadFrame(blob: Blob): Promise<HTMLCanvasElement> {
  return decode(blob, MAX_RESULT_BYTES, MAX_RESULT_PIXELS)
}

function alphaMap(canvas: HTMLCanvasElement): Uint8Array {
  const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  const map = new Uint8Array(canvas.width * canvas.height)
  for (let i = 0; i < map.length; i++) map[i] = data[i * 4 + 3] > VISIBLE_ALPHA ? 1 : 0
  return map
}

function runs(occupied: Uint8Array, gap: number): { start: number; end: number }[] {
  const result: { start: number; end: number }[] = []
  let start = -1, last = -1
  for (let pos = 0; pos < occupied.length; pos++) {
    if (!occupied[pos]) continue
    if (start >= 0 && pos - last > gap) { result.push({ start, end: last + 1 }); start = pos }
    if (start < 0) start = pos
    last = pos
  }
  return start >= 0 ? [...result, { start, end: last + 1 }] : result
}

function boxVisible(map: Uint8Array, width: number, box: FrameBox): boolean {
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) if (map[y * width + x]) return true
  }
  return false
}

/** Rows of frames separated by transparent gutters, then frames within each row; boxes keep the row's full height. */
function autoBoxes(map: Uint8Array, width: number, height: number, gap: number): FrameBox[] {
  const rowsUsed = new Uint8Array(height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (map[y * width + x]) { rowsUsed[y] = 1; break }
  return runs(rowsUsed, gap).flatMap(band => {
    const columnsUsed = new Uint8Array(width)
    for (let y = band.start; y < band.end; y++) for (let x = 0; x < width; x++) if (map[y * width + x]) columnsUsed[x] = 1
    return runs(columnsUsed, gap).map(column => ({ x: column.start, y: band.start, width: column.end - column.start, height: band.end - band.start }))
  })
}

/** Equal cells in reading order; fully transparent cells are skipped. */
function gridBoxes(map: Uint8Array, width: number, height: number, columns: number, rows: number): FrameBox[] {
  if (columns > width || rows > height) throw new ProjectImageError('frameSize', `${columns} × ${rows}`)
  return Array.from({ length: columns * rows }, (_, index) => cellRect(width, height, index, columns, rows))
    .filter(box => boxVisible(map, width, box))
}

/** Split the sheet into frame boxes by the chosen slicing method. */
export function sliceFrames(sheet: HTMLCanvasElement, slice: SliceSettings): FrameBox[] {
  const map = alphaMap(sheet)
  const boxes = slice.method === 'auto' ? autoBoxes(map, sheet.width, sheet.height, slice.gap)
    : gridBoxes(map, sheet.width, sheet.height, slice.columns, slice.method === 'horizontal' ? 1 : slice.rows)
  if (!boxes.length) throw new ProjectImageError('none', 'No frames')
  if (boxes.length > MAX_PROJECT_FRAMES) throw new ProjectImageError('tooMany', `${boxes.length} frames`)
  const largest = boxes.find(box => box.width > MAX_FRAME_SIDE || box.height > MAX_FRAME_SIDE)
  if (largest) throw new ProjectImageError('frameSize', `${largest.width} × ${largest.height} px`)
  return boxes
}

/** Request cell size shared by every chunk of a project: the largest frame box. */
export function projectCell(boxes: readonly FrameBox[]): { width: number; height: number } {
  return { width: Math.max(...boxes.map(box => box.width)), height: Math.max(...boxes.map(box => box.height)) }
}

export function chunkLayout(count: number, cell: { width: number; height: number }): ChunkLayout {
  const columns = Math.max(1, Math.ceil(Math.sqrt(count)))
  return { columns, rows: Math.max(1, Math.ceil(count / columns)), cellWidth: cell.width, cellHeight: cell.height }
}

/** Frames sit centred horizontally on the cell's bottom edge, so feet share one ground line. */
function placement(box: Pick<FrameBox, 'width' | 'height'>, layout: ChunkLayout, slot: number): { x: number; y: number } {
  return {
    x: (slot % layout.columns) * layout.cellWidth + Math.floor((layout.cellWidth - box.width) / 2),
    y: Math.floor(slot / layout.columns) * layout.cellHeight + layout.cellHeight - box.height,
  }
}

export function cropFrames(sheet: HTMLCanvasElement, boxes: readonly FrameBox[], indices: readonly number[]): HTMLCanvasElement[] {
  return indices.map(index => cropCanvas(sheet, boxes[index]))
}

/** Pack frame canvases (null = empty cell) into one request grid. */
export function packCanvases(frames: readonly (HTMLCanvasElement | null)[], layout: ChunkLayout): HTMLCanvasElement {
  const out = newCanvas(layout.columns * layout.cellWidth, layout.rows * layout.cellHeight)
  const context = context2d(out)
  context.imageSmoothingEnabled = false
  frames.forEach((frame, slot) => {
    if (!frame) return
    const at = placement(frame, layout, slot)
    context.drawImage(frame, at.x, at.y)
  })
  return out
}

export async function packedFile(frames: readonly (HTMLCanvasElement | null)[], layout: ChunkLayout, name: string): Promise<File> {
  return new File([await canvasBlob(packCanvases(frames, layout))], name, { type: 'image/png' })
}

function checkAspect(width: number, height: number, layout: ChunkLayout): void {
  const expected = (layout.columns * layout.cellWidth) / (layout.rows * layout.cellHeight)
  if (Math.abs(width / height - expected) > ASPECT_TOLERANCE * expected) {
    throw new ProjectImageError('aspect', `${width} × ${height} px (expected proportions of ${layout.columns * layout.cellWidth} × ${layout.rows * layout.cellHeight} px)`)
  }
}

function hasVisible(canvas: HTMLCanvasElement): boolean {
  const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] > VISIBLE_ALPHA) return true
  return false
}

/**
 * Cut a generated grid back into frames. The image is resampled (nearest neighbour) to the packed size, a solid
 * backdrop is removed, and every frame keeps its source box size. Empty cells come back as null.
 */
export async function unpackChunk(image: Blob, layout: ChunkLayout, boxes: readonly FrameBox[]): Promise<(Blob | null)[]> {
  const decoded = await loadFrame(image)
  checkAspect(decoded.width, decoded.height, layout)
  const grid = cutoutBackdrop(scaleCanvas(decoded, layout.columns * layout.cellWidth, layout.rows * layout.cellHeight, false))
  return Promise.all(boxes.map(async (box, slot) => {
    const at = placement(box, layout, slot)
    const frame = cropCanvas(grid, { x: at.x, y: at.y, width: box.width, height: box.height })
    return hasVisible(frame) ? canvasBlob(frame) : null
  }))
}

/** Frame PNG flipped left-right (for mirrored repeats). */
export async function mirroredFrame(blob: Blob): Promise<Blob> {
  return canvasBlob(flipCanvas(await loadFrame(blob)))
}

/** Draw each frame at its box on a sheet-sized canvas. */
export async function composeFrames(width: number, height: number, boxes: readonly FrameBox[], frames: readonly (Blob | null)[]): Promise<HTMLCanvasElement> {
  const out = newCanvas(width, height)
  const context = context2d(out)
  context.imageSmoothingEnabled = false
  for (const [index, blob] of frames.entries()) {
    if (!blob || !boxes[index]) continue
    const frame = await loadFrame(blob)
    context.drawImage(frame, boxes[index].x, boxes[index].y)
  }
  return out
}

export async function frameCanvases(frames: readonly (Blob | null)[], indices: readonly number[]): Promise<(HTMLCanvasElement | null)[]> {
  return Promise.all(indices.map(index => frames[index] ? loadFrame(frames[index]!) : Promise.resolve(null)))
}
