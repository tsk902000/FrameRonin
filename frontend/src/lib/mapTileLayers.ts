import type { Lang } from '../i18n/locales'
import { postProcessDoubleBackgroundMatte, processDoubleBackground } from './doubleBackgroundMatte'
import { canvasToBlob, loadImageFile, type LoadedImage, type TileKey } from './mapStitchCore'
import { mapViewLabels, type MapView } from './mapView'

/**
 * Per-tile layer stack for Map Stitch.
 * overall: the full painted tile (the stitch source or a generated tile).
 * black / white: the extracted objects on pure black and on pure white, produced by the local agent.
 * object: transparent objects computed locally from the black/white pair.
 * surface: the overall tile with the objects painted out, produced by the local agent.
 * mask: derived locally from overall + object; it cannot be uploaded, generated or drawn on.
 */
export const derivedLayers = ['surface', 'object', 'black', 'white', 'mask'] as const
export type DerivedLayer = (typeof derivedLayers)[number]
export type StitchLayer = 'overall' | DerivedLayer
export const stitchLayers: readonly StitchLayer[] = ['overall', ...derivedLayers]
/** Layers without meaningful transparency, which are safe to re-encode as JPEG. */
export const opaqueLayers: readonly StitchLayer[] = ['overall', 'surface', 'black', 'white']

export type TileLayerImages = Partial<Record<TileKey, Partial<Record<DerivedLayer, LoadedImage>>>>

export function isStitchLayer(value: unknown): value is StitchLayer {
  return typeof value === 'string' && (stitchLayers as readonly string[]).includes(value)
}

export function isDerivedLayer(value: unknown): value is DerivedLayer {
  return typeof value === 'string' && (derivedLayers as readonly string[]).includes(value)
}

export interface LayerPromptSettings {
  include: string
  exclude: string
  blackExtra: string
  surfaceExtra: string
}

const defaultInclude: Record<Lang, string> = { zh: '建筑物和树木', en: 'buildings and trees', ja: '建物と樹木' }
const defaultExclude: Record<Lang, string> = {
  zh: '水面、地面、草地、石板路、杂物、碎石、废料、车辆、建筑投影',
  en: 'water, bare ground, grass, paved paths, clutter, gravel, scrap, vehicles, building shadows',
  ja: '水面、地面、草地、石畳、雑多な小物、砂利、廃材、車両、建物の影',
}

export function defaultLayerPrompts(lang: Lang): LayerPromptSettings {
  return { include: defaultInclude[lang], exclude: defaultExclude[lang], blackExtra: '', surfaceExtra: '' }
}

function joinPrompt(parts: readonly string[]): string {
  return parts.map(part => part.trim()).filter(Boolean).join('\n')
}

const KEEP_FRAMING = 'Return one image with exactly the same canvas size, framing, scale and camera as the reference. Do not move, crop, pad, rotate or re-compose anything.'

export function blackLayerPrompt(settings: LayerPromptSettings, view: MapView): string {
  return joinPrompt([
    `This reference is one tile of a ${mapViewLabels.en[view]} game map.`,
    `Isolate only these objects: ${settings.include.trim() || defaultInclude.en}. Copy each kept object pixel-for-pixel, at its original place, size, outline and colour. Do not redraw, complete or add hidden parts.`,
    settings.exclude.trim() ? `Do not keep any of the following: ${settings.exclude.trim()}.` : '',
    'Fill every other pixel with flat pure black (#000000) — no gradients, texture, glow or shadow.',
    KEEP_FRAMING,
    settings.blackExtra,
  ])
}

export function whiteLayerPrompt(): string {
  return joinPrompt([
    'The reference shows isolated map objects on a flat pure black background.',
    'Leave every object pixel exactly as it is and change only the background to flat pure white (#FFFFFF).',
    KEEP_FRAMING,
  ])
}

export function surfaceLayerPrompt(settings: LayerPromptSettings, view: MapView): string {
  return joinPrompt([
    `This reference is one tile of a ${mapViewLabels.en[view]} game map.`,
    `Remove these objects: ${settings.include.trim() || defaultInclude.en}. Repaint the area they covered with the surrounding terrain so only the open ground remains.`,
    'Keep the ground, grass, water, roads and paths that were already visible unchanged, with the same lighting and palette.',
    KEEP_FRAMING,
    settings.surfaceExtra,
  ])
}

export function agentLayerPrompt(layer: 'black' | 'white' | 'surface', settings: LayerPromptSettings, view: MapView): string {
  if (layer === 'black') return blackLayerPrompt(settings, view)
  if (layer === 'white') return whiteLayerPrompt()
  return surfaceLayerPrompt(settings, view)
}

/** Resample an image file to the given size (nearest neighbour) and return a PNG file; returns the input when it already fits. */
export async function fitImageFile(file: File, width: number, height: number, name: string): Promise<File> {
  const loaded = await loadImageFile(file)
  try {
    if (loaded.width === width && loaded.height === height) return file
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(loaded.image, 0, 0, width, height)
    return new File([await canvasToBlob(canvas)], name, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(loaded.url)
  }
}

/** Compute the transparent object layer from the black/white pair (both must share one size). */
export async function objectLayerFromPair(black: File, white: File, name: string): Promise<File> {
  const [blackImage, whiteImage] = await Promise.all([loadImageFile(black), loadImageFile(white)])
  try {
    if (blackImage.width !== whiteImage.width || blackImage.height !== whiteImage.height) {
      throw new Error('Black and white layers must have the same size')
    }
    const matte = postProcessDoubleBackgroundMatte(processDoubleBackground(blackImage.image, whiteImage.image, 50, 50))
    return new File([await canvasToBlob(matte)], name, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(blackImage.url)
    URL.revokeObjectURL(whiteImage.url)
  }
}

const MASK_COLOR_TOLERANCE = 120

/**
 * Mask pixels: white where the object layer is opaque and matches the overall layer's colour, black elsewhere.
 * Both arrays are RGBA of the same size; returns a new opaque RGBA array.
 */
export function maskPixels(overall: Uint8ClampedArray, object: Uint8ClampedArray): Uint8ClampedArray {
  if (overall.length !== object.length) throw new Error('Overall and object layers must have the same size')
  const out = new Uint8ClampedArray(overall.length)
  for (let i = 0; i < overall.length; i += 4) {
    const alpha = object[i + 3] / 255
    const distance = (Math.abs(overall[i] - object[i]) + Math.abs(overall[i + 1] - object[i + 1]) + Math.abs(overall[i + 2] - object[i + 2])) / 3
    const value = Math.round(255 * alpha * Math.max(0, 1 - distance / MASK_COLOR_TOLERANCE))
    out[i] = value
    out[i + 1] = value
    out[i + 2] = value
    out[i + 3] = 255
  }
  return out
}

function pixelsOf(image: HTMLImageElement, width: number, height: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height).data
}

export async function maskLayerFrom(overall: File, object: File, name: string): Promise<File> {
  const [overallImage, objectImage] = await Promise.all([loadImageFile(overall), loadImageFile(object)])
  try {
    const { width, height } = overallImage
    const data = maskPixels(pixelsOf(overallImage.image, width, height), pixelsOf(objectImage.image, width, height))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
    return new File([await canvasToBlob(canvas)], name, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(overallImage.url)
    URL.revokeObjectURL(objectImage.url)
  }
}
