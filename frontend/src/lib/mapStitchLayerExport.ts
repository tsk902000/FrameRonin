import JSZip from 'jszip'
import type { Layer, Psd } from 'ag-psd'
import { CENTER_KEY, canvasToBlob, ensureImageReady, featheredImageCanvas, hasFeather, releaseCanvas, tileKey, type Feather, type Tile, type TileKey } from './mapStitchCore'
import {
  completedTiles,
  createStitchedCanvas,
  exportBounds,
  featherFor,
  hasLayerImages,
  layerImageFor,
  splitCutouts,
  tileName,
  type ExportBounds,
  type StitchModel,
} from './mapStitchExport'
import { stitchLayers, type StitchLayer } from './mapTileLayers'

/** Stitched PNG and layered PSD exports covering every Map Stitch layer type. */

/** Widest PSD side Photoshop opens (larger documents need PSB). */
export const PSD_MAX_SIDE = 30000
/** Largest PSD this exporter writes. */
export const PSD_MAX_BYTES = 2 * 1024 * 1024 * 1024
/**
 * Most RGBA canvas bytes (tile layers, their masks and the composite) held while the PSD is written. ag-psd keeps
 * every compressed channel and a doubling output buffer on top of them, so the peak is a few times this.
 */
export const PSD_CANVAS_BUDGET = 1024 * 1024 * 1024
const PSD_MIME = 'image/vnd.adobe.photoshop'

export type PsdFailure = 'empty' | 'tooWide' | 'tooLarge' | 'memory'

/** A PSD export failure with a reason the UI can explain. */
export class MapPsdError extends Error {
  readonly reason: PsdFailure
  constructor(reason: PsdFailure, detail = '') {
    super(detail || reason)
    this.name = 'MapPsdError'
    this.reason = reason
  }
}

/** PSD group names, one group per layer type. */
export const PSD_GROUP_NAMES: Readonly<Record<StitchLayer, string>> = {
  overall: 'Overall', surface: 'Surface', object: 'Objects', black: 'Black', white: 'White', mask: 'Mask',
}
/** Bottom-to-top group order, so Photoshop lists Overall first and Objects above Surface. */
const GROUP_ORDER: readonly StitchLayer[] = ['mask', 'white', 'black', 'surface', 'object', 'overall']

/** Stitched PNG of one layer, or null when no tile has an image on it. */
export async function stitchedLayerPng(model: StitchModel, layer: StitchLayer): Promise<Blob | null> {
  const canvas = await createStitchedCanvas(model, layer)
  if (!canvas) return null
  try {
    return await canvasToBlob(canvas)
  } finally {
    releaseCanvas(canvas)
  }
}

export interface LayerPngZip { blob: Blob; layers: StitchLayer[] }

/** One stitched PNG per layer that has images, stored without recompression (PNG is already compressed). */
export async function stitchedLayersZip(model: StitchModel, baseName: string): Promise<LayerPngZip | null> {
  const zip = new JSZip()
  const layers: StitchLayer[] = []
  for (const layer of stitchLayers) {
    const png = await stitchedLayerPng(model, layer)
    if (!png) continue
    zip.file(`${baseName}_${layer}.png`, png)
    layers.push(layer)
  }
  if (!layers.length) return null
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'STORE' }), layers }
}

interface Placement { tile: Tile; key: TileKey; left: number; top: number; width: number; height: number; feather: Feather | null }

function placementOf(model: StitchModel, tile: Tile, bounds: ExportBounds): Placement {
  const key = tileKey(tile.x, tile.y)
  const feather = featherFor(model, key)
  return {
    tile, key,
    left: Math.round((tile.x - bounds.minX) * bounds.unitW), top: Math.round((tile.y - bounds.minY) * bounds.unitH),
    width: Math.max(1, Math.round(tile.w * bounds.unitW)), height: Math.max(1, Math.round(tile.h * bounds.unitH)),
    // The main image is never feathered in the stitch, so it gets no mask either.
    feather: key !== CENTER_KEY && hasFeather(feather) ? feather : null,
  }
}

/**
 * Canvas bytes held while writing: the composite plus every tile layer, each a 4-byte RGBA canvas, and every mask,
 * which is an RGBA canvas too. The uncompressed PSD (masks stored as one channel) is never larger than this.
 */
function canvasBytes(model: StitchModel, places: readonly Placement[], bounds: ExportBounds): number {
  let bytes = bounds.width * bounds.height * 4
  for (const layer of stitchLayers) {
    for (const place of places) {
      if (layerImageFor(model, place.key, layer)) bytes += place.width * place.height * (place.feather ? 8 : 4)
    }
  }
  return bytes
}

function blankCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('画布创建失败')
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

/** Unfeathered tile pixels with the later split crops cut out, so stacked layers compose exactly like the stitch. */
function tilePixels(model: StitchModel, place: Placement, image: CanvasImageSource): HTMLCanvasElement {
  const { canvas, ctx } = blankCanvas(place.width, place.height)
  ctx.drawImage(image, 0, 0, place.width, place.height)
  for (const r of splitCutouts(model, place.tile)) ctx.clearRect(r.x, r.y, r.w, r.h)
  return canvas
}

/** Grey layer mask (white shows, black hides) carrying the tile's feather ramp, editable in Photoshop. */
export function featherMaskCanvas(width: number, height: number, feather: Feather): HTMLCanvasElement {
  const white = blankCanvas(width, height)
  white.ctx.fillStyle = '#ffffff'
  white.ctx.fillRect(0, 0, width, height)
  const ramp = featheredImageCanvas(white.canvas, width, height, feather)
  releaseCanvas(white.canvas)
  const ctx = ramp.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('画布创建失败')
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i + 3]
    data[i] = value
    data[i + 1] = value
    data[i + 2] = value
    data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return ramp
}

function tileLayer(model: StitchModel, place: Placement, layer: StitchLayer, image: CanvasImageSource, owned: HTMLCanvasElement[]): Layer {
  const canvas = tilePixels(model, place, image)
  owned.push(canvas)
  const box = { left: place.left, top: place.top, right: place.left + place.width, bottom: place.top + place.height }
  const name = layer === 'overall' ? tileName(place.key) : `${tileName(place.key)}_${layer}`
  if (!place.feather) return { name, ...box, canvas }
  const mask = featherMaskCanvas(place.width, place.height, place.feather)
  owned.push(mask)
  return { name, ...box, canvas, mask: { ...box, canvas: mask, defaultColor: 255 } }
}

/** One group per layer type with one layer per tile; only the visible type's group is shown. */
async function layerGroups(model: StitchModel, places: readonly Placement[], visible: StitchLayer, owned: HTMLCanvasElement[]): Promise<Layer[]> {
  const groups: Layer[] = []
  for (const layer of GROUP_ORDER) {
    const children: Layer[] = []
    for (const place of places) {
      const image = layerImageFor(model, place.key, layer)
      if (!image) continue
      await ensureImageReady(image.image)
      children.push(tileLayer(model, place, layer, image.image, owned))
    }
    if (children.length) groups.push({ name: PSD_GROUP_NAMES[layer], hidden: layer !== visible, opened: layer === visible, children })
  }
  return groups
}

function asPsdError(error: unknown): unknown {
  if (error instanceof MapPsdError) return error
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return /RangeError|allocation|out of memory|array buffer|array length/i.test(text) ? new MapPsdError('memory', text) : error
}

/**
 * Layered PSD of the stitched map: a group per layer type (non-active types hidden), one RLE-compressed layer per
 * tile, feathering as editable layer masks and the active layer's stitch as the composite. Throws MapPsdError.
 */
export async function stitchedPsd(model: StitchModel, activeLayer: StitchLayer): Promise<Blob> {
  const items = completedTiles(model)
  const bounds = exportBounds(model.source, items)
  if (!bounds) throw new MapPsdError('empty')
  if (bounds.width > PSD_MAX_SIDE || bounds.height > PSD_MAX_SIDE) throw new MapPsdError('tooWide')
  const places = items.map(tile => placementOf(model, tile, bounds))
  if (canvasBytes(model, places, bounds) > PSD_CANVAS_BUDGET) throw new MapPsdError('tooLarge')
  const visible = hasLayerImages(model, activeLayer) ? activeLayer : 'overall'
  const owned: HTMLCanvasElement[] = []
  try {
    const children = await layerGroups(model, places, visible, owned)
    const composite = await createStitchedCanvas(model, visible)
    if (!composite) throw new MapPsdError('empty')
    owned.push(composite)
    const { writePsdUint8Array } = await import('ag-psd')
    const psd: Psd = { width: bounds.width, height: bounds.height, canvas: composite, children }
    // Without the compress option ag-psd writes every layer, mask and the composite with PackBits RLE.
    // The Uint8Array view skips the full-size copy writePsd would make of the output buffer.
    const bytes = writePsdUint8Array(psd, { noBackground: true })
    // The canvases are no longer needed: free them before the Blob copies the bytes.
    owned.splice(0).forEach(releaseCanvas)
    if (bytes.byteLength > PSD_MAX_BYTES) throw new MapPsdError('tooLarge')
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: PSD_MIME })
  } catch (error) {
    throw asPsdError(error)
  } finally {
    owned.forEach(releaseCanvas)
  }
}
