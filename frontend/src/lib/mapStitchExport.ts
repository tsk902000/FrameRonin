import {
  CENTER_KEY,
  CENTER_TILE,
  DEFAULT_FEATHER,
  canvasToBlob,
  ensureImageReady,
  featheredImageCanvas,
  getBaseName,
  hasFeather,
  releaseCanvas,
  tileKey,
  type Feather,
  type LoadedImage,
  type Tile,
  type TileKey,
} from './mapStitchCore'
import type { GodotTileInput } from './mapStitchGodot'
import type { PsdLayer } from './mapStitchPsd'
import { scaleRegions, type TileRegions } from './mapStitchRegions'
import { derivedLayers, type DerivedLayer, type StitchLayer, type TileLayerImages } from './mapTileLayers'

/** Everything needed to render or export a Map Stitch project. */
export interface StitchModel {
  source: LoadedImage
  tiles: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  layers: TileLayerImages
  feathers: Partial<Record<TileKey, Feather>>
  regions: TileRegions
  order: Partial<Record<TileKey, number>>
  hidden: Partial<Record<TileKey, boolean>>
  replacePixel: Partial<Record<TileKey, boolean>>
}

export interface ExportBounds { minX: number; minY: number; unitW: number; unitH: number; width: number; height: number }
interface PixelRect { x: number; y: number; w: number; h: number }

export function tileName(key: TileKey): string {
  return key === CENTER_KEY ? 'source' : `tile_${key.replace(',', '_')}`
}

/** The centre tile followed by every other tile, stably sorted by the per-tile stacking order. */
export function orderedTiles(tiles: Record<TileKey, Tile>, order: Partial<Record<TileKey, number>>): Tile[] {
  const all = [CENTER_TILE, ...Object.values(tiles)]
  return all
    .map((tile, index) => ({ tile, index, rank: order[tileKey(tile.x, tile.y)] ?? 0 }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(item => item.tile)
}

export function overallFor(model: Pick<StitchModel, 'source' | 'uploads'>, key: TileKey): LoadedImage | null {
  return key === CENTER_KEY ? model.source : model.uploads[key] ?? null
}

export function layerImageFor(model: Pick<StitchModel, 'source' | 'uploads' | 'layers'>, key: TileKey, layer: StitchLayer): LoadedImage | null {
  return layer === 'overall' ? overallFor(model, key) : model.layers[key]?.[layer] ?? null
}

export function featherFor(model: Pick<StitchModel, 'feathers'>, key: TileKey): Feather {
  return model.feathers[key] ?? DEFAULT_FEATHER
}

export function completedTiles(model: StitchModel): Tile[] {
  return orderedTiles(model.tiles, model.order).filter(tile => overallFor(model, tileKey(tile.x, tile.y)))
}

export function tilesIntersect(a: Tile, b: Tile): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

export function intersectionArea(a: Tile, b: Tile): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

export function exportBounds(source: LoadedImage, items: readonly Tile[]): ExportBounds | null {
  if (!items.length) return null
  const minX = Math.min(...items.map(tile => tile.x)), maxX = Math.max(...items.map(tile => tile.x + tile.w))
  const minY = Math.min(...items.map(tile => tile.y)), maxY = Math.max(...items.map(tile => tile.y + tile.h))
  return {
    minX, minY, unitW: source.width, unitH: source.height,
    width: Math.max(1, Math.round((maxX - minX) * source.width)),
    height: Math.max(1, Math.round((maxY - minY) * source.height)),
  }
}

/**
 * Layer-based formats use source-over. Omit pixels hidden by later, unedited split crops so a
 * half-transparent seam stays half-transparent on composition.
 */
export function splitCutouts(model: StitchModel, tile: Tile, preview = false): PixelRect[] {
  const { source, replacePixel, uploads, hidden } = model
  if (!Object.values(replacePixel).some(Boolean)) return []
  const left = Math.round(tile.x * source.width), top = Math.round(tile.y * source.height)
  const width = Math.round(tile.w * source.width), height = Math.round(tile.h * source.height)
  const all = orderedTiles(model.tiles, model.order)
  const index = all.findIndex(item => item.x === tile.x && item.y === tile.y)
  return all.slice(index + 1).flatMap(next => {
    const key = tileKey(next.x, next.y)
    if (!replacePixel[key] || !uploads[key] || (preview && hidden[key]) || hasFeather(featherFor(model, key))) return []
    const x = Math.round(next.x * source.width) - left, y = Math.round(next.y * source.height) - top
    const x0 = Math.max(0, x), y0 = Math.max(0, y)
    const w = Math.min(width, x + Math.round(next.w * source.width)) - x0
    const h = Math.min(height, y + Math.round(next.h * source.height)) - y0
    return w > 0 && h > 0 ? [{ x: x0, y: y0, w, h }] : []
  })
}

function drawableFor(model: StitchModel, key: TileKey, image: LoadedImage, width: number, height: number): CanvasImageSource {
  const feather = featherFor(model, key)
  return key === CENTER_KEY || !hasFeather(feather) ? image.image : featheredImageCanvas(image.image, width, height, feather)
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('画布创建失败')
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

export async function createStitchedCanvas(model: StitchModel): Promise<HTMLCanvasElement | null> {
  const items = completedTiles(model)
  const bounds = exportBounds(model.source, items)
  if (!bounds) return null
  const { canvas, ctx } = makeCanvas(bounds.width, bounds.height)
  for (const tile of items) {
    const key = tileKey(tile.x, tile.y)
    const image = overallFor(model, key)
    if (!image) continue
    await ensureImageReady(image.image)
    const left = Math.round((tile.x - bounds.minX) * bounds.unitW), top = Math.round((tile.y - bounds.minY) * bounds.unitH)
    const drawWidth = Math.max(1, Math.round(tile.w * bounds.unitW)), drawHeight = Math.max(1, Math.round(tile.h * bounds.unitH))
    const drawable = drawableFor(model, key, image, drawWidth, drawHeight)
    // Original map crops share exact pixels. Repainting their alpha would darken the seams.
    if (model.replacePixel[key] && drawable === image.image) ctx.clearRect(left, top, drawWidth, drawHeight)
    ctx.drawImage(drawable, left, top, drawWidth, drawHeight)
  }
  return canvas
}

/** Overall layer of one tile as drawn in the stitch (feathered, with later split crops cut out). */
function renderTile(model: StitchModel, tile: Tile, width: number, height: number): HTMLCanvasElement {
  const key = tileKey(tile.x, tile.y)
  const image = overallFor(model, key)
  const { canvas, ctx } = makeCanvas(width, height)
  if (!image) return canvas
  const drawable = drawableFor(model, key, image, width, height)
  ctx.drawImage(drawable, 0, 0, width, height)
  if (drawable instanceof HTMLCanvasElement) releaseCanvas(drawable)
  for (const r of splitCutouts(model, tile)) ctx.clearRect(r.x, r.y, r.w, r.h)
  return canvas
}

export function createPsdLayers(model: StitchModel): PsdLayer[] | null {
  const items = completedTiles(model)
  const bounds = exportBounds(model.source, items)
  if (!bounds) return null
  return items.map(tile => {
    const key = tileKey(tile.x, tile.y)
    void overallFor(model, key)?.image.decode?.().catch(() => undefined)
    const width = Math.max(1, Math.round(tile.w * bounds.unitW)), height = Math.max(1, Math.round(tile.h * bounds.unitH))
    const canvas = renderTile(model, tile, width, height)
    return {
      name: tileName(key),
      left: Math.round((tile.x - bounds.minX) * bounds.unitW),
      top: Math.round((tile.y - bounds.minY) * bounds.unitH),
      imageData: canvas.getContext('2d')!.getImageData(0, 0, width, height),
    }
  })
}

export async function createTileTemplate(model: StitchModel, key: TileKey, maxPixels = Infinity, layout = model.tiles, uploads = model.uploads): Promise<File | null> {
  const tile = layout[key]
  if (!tile) return null
  const { source } = model
  const width = Math.max(1, Math.round(tile.w * source.width)), height = Math.max(1, Math.round(tile.h * source.height))
  if (width * height > maxPixels) return null
  const neighbors = [CENTER_TILE, ...Object.values(layout)].flatMap(other => {
    const otherKey = tileKey(other.x, other.y)
    const image = otherKey === CENTER_KEY ? source : uploads[otherKey]
    return otherKey !== key && image && tilesIntersect(tile, other) ? [{ image, tile: other }] : []
  })
  if (!neighbors.length) return null
  const { canvas, ctx } = makeCanvas(width, height)
  for (const neighbor of neighbors) {
    ctx.drawImage(neighbor.image.image,
      Math.round((neighbor.tile.x - tile.x) * source.width), Math.round((neighbor.tile.y - tile.y) * source.height),
      Math.max(1, Math.round(neighbor.tile.w * source.width)), Math.max(1, Math.round(neighbor.tile.h * source.height)))
  }
  return new File([await canvasToBlob(canvas)], `${getBaseName(source.file)}_${key.replace(',', '_')}_overlap_template.png`, { type: 'image/png' })
}

/** Draw into a scratch canvas, encode it as PNG and release the canvas straight away. */
async function scaledBlob(drawable: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const { canvas, ctx } = makeCanvas(width, height)
  try {
    ctx.drawImage(drawable, 0, 0, width, height)
    return await canvasToBlob(canvas)
  } finally {
    releaseCanvas(canvas)
  }
}

/** Layers a lean export still needs: the Objects node and the region cutouts read only these. */
const LEAN_LAYERS: readonly DerivedLayer[] = ['object', 'mask']

async function renderBlob(model: StitchModel, tile: Tile, image: LoadedImage, size: { fullW: number; fullH: number; width: number; height: number }, reuse: boolean): Promise<Blob> {
  // An untouched PNG at full size is exported as is, without another canvas and PNG encode.
  if (reuse && image.file.type === 'image/png' && image.width === size.width && image.height === size.height) return image.file
  const rendered = renderTile(model, tile, size.fullW, size.fullH)
  try {
    return await scaledBlob(rendered, size.width, size.height)
  } finally {
    releaseCanvas(rendered)
  }
}

async function godotTile(model: StitchModel, tile: Tile, bounds: ExportBounds, scale: number, lean: boolean): Promise<GodotTileInput> {
  const key = tileKey(tile.x, tile.y)
  const image = overallFor(model, key)!
  await ensureImageReady(image.image)
  const fullW = Math.max(1, Math.round(tile.w * bounds.unitW)), fullH = Math.max(1, Math.round(tile.h * bounds.unitH))
  const width = Math.max(1, Math.round(fullW * scale)), height = Math.max(1, Math.round(fullH * scale))
  const altered = (key !== CENTER_KEY && hasFeather(featherFor(model, key))) || splitCutouts(model, tile).length > 0
  const layers: Partial<Record<DerivedLayer, Blob>> = {}
  for (const layer of lean ? LEAN_LAYERS : derivedLayers) {
    const layerImage = model.layers[key]?.[layer]
    if (layerImage) layers[layer] = await scaledBlob(layerImage.image, width, height)
  }
  return {
    key, name: tileName(key), tile, feather: featherFor(model, key), order: model.order[key] ?? 0,
    pixel: { x: Math.round((tile.x - bounds.minX) * bounds.unitW * scale), y: Math.round((tile.y - bounds.minY) * bounds.unitH * scale), width, height },
    render: await renderBlob(model, tile, image, { fullW, fullH, width, height }, lean && !altered && scale === 1),
    // A lean export skips the unaltered copy; the manifest then marks the render as baked.
    raw: altered && !lean ? await scaledBlob(image.image, width, height) : undefined,
    baked: altered && lean ? true : undefined,
    layers,
    regions: scale === 1 ? model.regions[key] ?? [] : scaleRegions(model.regions[key] ?? [], scale, width, height),
  }
}

/**
 * Per-tile Godot export input, in draw order, scaled by the given factor. A lean export keeps only what the
 * scene uses (render, object and mask layers), for recovering from a failed export.
 */
export async function godotTiles(model: StitchModel, scale: number, lean = false): Promise<GodotTileInput[]> {
  const items = completedTiles(model)
  const bounds = exportBounds(model.source, items)
  if (!bounds) return []
  const out: GodotTileInput[] = []
  for (const tile of items) out.push(await godotTile(model, tile, bounds, scale, lean))
  return out
}
