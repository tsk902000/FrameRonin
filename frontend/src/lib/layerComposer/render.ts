import { rasterDimensions } from '../rasterDimensions'
import { frameRefRect, gridCell, pickAsset, resolveTransform, sourceFrameIndex } from './geometry'
import type { BrushStroke, ComposeInput, FrameRef, Grid, PixelRect, Placement, SheetImage } from './types'

export const MAX_IMAGE_MB = 30
const MAX_SIDE = 8192
const MAX_PIXELS = 32_000_000
const IMAGE_PATTERN = /\.(png|jpe?g|jfif|webp|gif|bmp)$/i

export function blankCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(width))
  canvas.height = Math.max(1, Math.floor(height))
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.imageSmoothingEnabled = false
  return canvas
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is unavailable')
  ctx.imageSmoothingEnabled = false
  return ctx
}

async function checkEncodedSize(file: File): Promise<void> {
  try {
    const encoded = rasterDimensions(await file.slice(0, 256 * 1024).arrayBuffer(), file.type)
    if (encoded.width > MAX_SIDE || encoded.height > MAX_SIDE || encoded.width * encoded.height > MAX_PIXELS) throw new Error('ERR_IMAGE_SIZE')
  } catch (error) {
    // Unknown or truncated headers are checked again after decoding.
    if (error instanceof Error && error.message === 'ERR_IMAGE_SIZE') throw error
  }
}

/** Decodes an image file after checking type, byte size and pixel dimensions. */
export async function loadSheetImage(file: File): Promise<SheetImage> {
  if (!IMAGE_PATTERN.test(file.name) && !file.type.startsWith('image/')) throw new Error('ERR_IMAGE_TYPE')
  if (!file.size || file.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error('ERR_IMAGE_SIZE')
  await checkEncodedSize(file)
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('ERR_IMAGE_DECODE') })
  if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE || bitmap.width * bitmap.height > MAX_PIXELS) {
    bitmap.close()
    throw new Error('ERR_IMAGE_SIZE')
  }
  return { file, url: URL.createObjectURL(file), bitmap, width: bitmap.width, height: bitmap.height }
}

export function releaseSheetImage(image: SheetImage | null | undefined): void {
  if (!image) return
  URL.revokeObjectURL(image.url)
  image.bitmap.close()
}

export function cropRect(sheet: SheetImage, rect: PixelRect, width = rect.w, height = rect.h): HTMLCanvasElement {
  const canvas = blankCanvas(width, height)
  context2d(canvas).drawImage(sheet.bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
  return canvas
}

export function gridFrame(sheet: SheetImage, grid: Grid, index: number): HTMLCanvasElement {
  return cropRect(sheet, gridCell(grid, index))
}

export function characterFrame(input: Pick<ComposeInput, 'character' | 'characterGrid' | 'frameW' | 'frameH'>, ref: FrameRef): HTMLCanvasElement {
  const rect = frameRefRect(ref, input.characterGrid)
  return rect ? cropRect(input.character, rect, input.frameW, input.frameH) : blankCanvas(input.frameW, input.frameH)
}

export function drawPlaced(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement,
  placement: Placement, offsetX: number, offsetY: number, alpha = 1): void {
  const t = resolveTransform(placement, image.width, image.height)
  ctx.save()
  ctx.globalAlpha *= Math.min(1, Math.max(0, alpha))
  ctx.translate(t.x + t.pivotX + offsetX, t.y + t.pivotY + offsetY)
  ctx.rotate(t.rotationRad)
  ctx.scale(t.scale, t.scale)
  ctx.drawImage(image, -t.pivotX, -t.pivotY)
  ctx.restore()
}

export function strokePath(ctx: CanvasRenderingContext2D, stroke: BrushStroke, offsetX = 0, offsetY = 0): void {
  const [first, ...rest] = stroke.points
  if (!first) return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(1, stroke.size)
  if (!rest.length) {
    ctx.beginPath()
    ctx.arc(first.x + offsetX, first.y + offsetY, Math.max(0.5, stroke.size / 2), 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(first.x + offsetX, first.y + offsetY)
  for (const point of rest) ctx.lineTo(point.x + offsetX, point.y + offsetY)
  ctx.stroke()
}

/** Character pixels that must cover the weapon: the whole frame when "behind", else rects and brush strokes. */
export function occlusionMask(character: HTMLCanvasElement, placement: Placement): HTMLCanvasElement | null {
  if (placement.behind) return character
  if (!placement.rects.length && !placement.strokes.length) return null
  const mask = blankCanvas(character.width, character.height)
  const mctx = context2d(mask)
  mctx.fillStyle = '#fff'
  mctx.strokeStyle = '#fff'
  for (const rect of placement.rects) mctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  for (const stroke of placement.strokes) strokePath(mctx, stroke)
  const out = blankCanvas(character.width, character.height)
  const octx = context2d(out)
  octx.drawImage(character, 0, 0)
  octx.globalCompositeOperation = 'destination-in'
  octx.drawImage(mask, 0, 0)
  return out
}

export interface FrameLayers {
  character: HTMLCanvasElement
  weapon: HTMLCanvasElement
  effect: HTMLCanvasElement
  occlusion: HTMLCanvasElement
  composite: HTMLCanvasElement
  weaponFrame: number | null
  effectFrame: number | null
}

function placedLayer(input: ComposeInput, index: number, kind: 'weapon' | 'effect') {
  const placement = (kind === 'weapon' ? input.placements : input.effectPlacements)[index]
  const picked = pickAsset(placement, kind === 'weapon' ? input.weapons : input.effects)
  const canvas = blankCanvas(input.viewport.width, input.viewport.height)
  if (!picked || !placement) return { canvas, frame: null }
  const frame = sourceFrameIndex(index, picked.grid.frameCount, picked.asset.frameMode)
  const alpha = kind === 'effect' ? placement.opacity : 1
  drawPlaced(context2d(canvas), gridFrame(picked.asset.sheet, picked.grid, frame), placement, -input.viewport.originX, -input.viewport.originY, alpha)
  return { canvas, frame }
}

/** Renders the four layers and the composite (character → weapon → effect → occlusion) of one output frame. */
export function composeFrame(input: ComposeInput, index: number): FrameLayers {
  const { width, height, originX, originY } = input.viewport
  const ref = input.frames[index] ?? { kind: 'grid', index: 0 }
  const source = characterFrame(input, ref)
  const character = blankCanvas(width, height)
  context2d(character).drawImage(source, -originX, -originY)
  const weapon = placedLayer(input, index, 'weapon')
  const effect = placedLayer(input, index, 'effect')
  const occlusion = blankCanvas(width, height)
  const mask = input.placements[index] ? occlusionMask(source, input.placements[index]) : null
  if (mask && weapon.frame !== null) context2d(occlusion).drawImage(mask, -originX, -originY)
  const composite = blankCanvas(width, height)
  const cctx = context2d(composite)
  for (const layer of [character, weapon.canvas, effect.canvas, occlusion]) cctx.drawImage(layer, 0, 0)
  return { character, weapon: weapon.canvas, effect: effect.canvas, occlusion, composite, weaponFrame: weapon.frame, effectFrame: effect.frame }
}

/**
 * Largest packed sheet side. Godot's GL Compatibility renderer (used by the exported project) often
 * caps textures at 8192 px, and larger canvases fail silently in some browsers.
 */
export const MAX_SHEET_SIDE = 8192
/** Pixels of all layer sheets rendered for one export (about 640 MB of RGBA). */
export const MAX_RENDER_PIXELS = 160_000_000
/** Rendering yields to the browser after this much work so the page stays responsive. */
const YIELD_AFTER_MS = 12

export interface SheetLayout {
  columns: number
  rows: number
}

/**
 * Sheet grid for `count` frames of `width`×`height`: at least `requested` columns, raised until the
 * sheet is at most MAX_SHEET_SIDE tall. Null when no column count keeps both sides within the limit.
 */
export function fitSheetLayout(count: number, width: number, height: number, requested: number): SheetLayout | null {
  const frames = Math.max(1, count)
  const maxRows = Math.floor(MAX_SHEET_SIDE / Math.max(1, height))
  if (maxRows < 1) return null
  const asked = Math.max(1, Math.min(Number.isFinite(requested) ? Math.floor(requested) : 1, frames))
  const columns = Math.max(asked, Math.ceil(frames / maxRows))
  if (columns * width > MAX_SHEET_SIDE) return null
  return { columns, rows: Math.ceil(frames / columns) }
}

export type LayerName = 'character' | 'weapon' | 'effect' | 'occlusion' | 'composite'

/** Packed sheets of the requested layers; single frames are cut from them on demand (see `sheetFrame`). */
export interface RenderedSheets {
  sheets: Partial<Record<LayerName, HTMLCanvasElement>>
  columns: number
  rows: number
  frameCount: number
  frameWidth: number
  frameHeight: number
}

/** Throws when the requested layer sheets would exceed the pixel budget or the sheet size limit. */
export function planRender(input: ComposeInput, columns: number, layerCount: number): SheetLayout {
  const { width, height } = input.viewport
  const layout = fitSheetLayout(input.frames.length, width, height, columns)
  if (!layout) throw new Error('SHEET_TOO_LARGE')
  if (layout.columns * width * layout.rows * height * Math.max(1, layerCount) > MAX_RENDER_PIXELS) throw new Error('RENDER_TOO_LARGE')
  return layout
}

function nextTask(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0))
}

/** Renders the given layers frame by frame straight into their sheets, yielding between frames. */
export async function renderSheets(input: ComposeInput, columns: number, layers: readonly LayerName[]): Promise<RenderedSheets> {
  const { width, height } = input.viewport
  const layout = planRender(input, columns, layers.length)
  const sheets: Partial<Record<LayerName, HTMLCanvasElement>> = {}
  for (const layer of layers) sheets[layer] = blankCanvas(layout.columns * width, layout.rows * height)
  let started = performance.now()
  for (let i = 0; i < input.frames.length; i++) {
    const frame = composeFrame(input, i)
    const x = (i % layout.columns) * width
    const y = Math.floor(i / layout.columns) * height
    for (const layer of layers) context2d(sheets[layer] as HTMLCanvasElement).drawImage(frame[layer], x, y)
    if (performance.now() - started > YIELD_AFTER_MS) {
      await nextTask()
      started = performance.now()
    }
  }
  return { sheets, ...layout, frameCount: input.frames.length, frameWidth: width, frameHeight: height }
}

export function renderedSheet(rendered: RenderedSheets, layer: LayerName): HTMLCanvasElement {
  const sheet = rendered.sheets[layer]
  if (!sheet) throw new Error(`Layer ${layer} was not rendered`)
  return sheet
}

/** One output frame of a rendered layer, cut from its sheet. */
export function sheetFrame(rendered: RenderedSheets, layer: LayerName, index: number): HTMLCanvasElement {
  const { columns, frameWidth: w, frameHeight: h } = rendered
  const canvas = blankCanvas(w, h)
  context2d(canvas).drawImage(renderedSheet(rendered, layer), (index % columns) * w, Math.floor(index / columns) * h, w, h, 0, 0, w, h)
  return canvas
}

export function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png'))
}
