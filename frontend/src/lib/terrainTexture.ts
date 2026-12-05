// Material slot textures: imported images become square power-of-two PNGs (optionally blended so they
// tile), and procedural noise textures are made from a slot colour.
import { rasterDimensions } from './rasterDimensions'
import type { Rgb } from './terrainPaint'
import { bytesToBase64, PNG_DATA_URL } from './terrainProject'
import { nameSeed, noiseTexture } from './terrainSplat'

export const TEXTURE_IMPORT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export const MAX_TEXTURE_FILE_BYTES = 20 * 1024 * 1024
export const MAX_TEXTURE_PIXELS = 40_000_000
export const TEXTURE_SIZE = 512
const MIN_TEXTURE_SIZE = 8

export interface SlotTexture { dataUrl: string; mean: Rgb }

/**
 * Cross-fades the outer band of a square RGBA image with the image shifted by half its size. The edges then
 * show pixels that were neighbours in the middle of the source, so the result repeats without seams.
 */
export function blendTileEdges(rgba: Uint8ClampedArray, size: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba.length)
  const half = size >> 1, centre = size / 2
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.max(Math.abs(x + 0.5 - centre), Math.abs(y + 0.5 - centre)) / centre
    const t = Math.min(1, Math.max(0, (d - 0.5) / 0.5)), w = t * t * (3 - 2 * t)
    const i = (y * size + x) * 4, j = (((y + half) % size) * size + (x + half) % size) * 4
    for (let c = 0; c < 4; c++) out[i + c] = rgba[i + c] * (1 - w) + rgba[j + c] * w
  }
  return out
}

export function meanColor(rgba: Uint8ClampedArray): Rgb {
  const sum = [0, 0, 0]
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += rgba[i + c]
  const count = Math.max(1, rgba.length / 4)
  return [Math.round(sum[0] / count), Math.round(sum[1] / count), Math.round(sum[2] / count)]
}

function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the texture')), 'image/png'))
}

/** Validates an image file and turns its centre square into a PNG of up to 512 × 512 pixels. */
export async function textureFromFile(file: File, tileable: boolean): Promise<SlotTexture> {
  if (!(TEXTURE_IMPORT_TYPES as readonly string[]).includes(file.type) || file.size > MAX_TEXTURE_FILE_BYTES) throw new Error('Unsupported texture file')
  const { width, height } = rasterDimensions(await file.arrayBuffer(), file.type)
  if (!width || !height || width * height > MAX_TEXTURE_PIXELS || Math.min(width, height) < MIN_TEXTURE_SIZE) throw new Error('Invalid texture size')
  const bitmap = await createImageBitmap(file)
  try {
    const crop = Math.min(width, height), size = Math.min(TEXTURE_SIZE, 2 ** Math.floor(Math.log2(crop)))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, size, size)
    const pixels = ctx.getImageData(0, 0, size, size)
    const result = tileable ? new ImageData(blendTileEdges(pixels.data, size), size, size) : pixels
    ctx.putImageData(result, 0, 0)
    const bytes = new Uint8Array(await (await canvasPng(canvas)).arrayBuffer())
    return { dataUrl: PNG_DATA_URL + bytesToBase64(bytes), mean: meanColor(result.data) }
  } finally {
    bitmap.close()
  }
}

/** A 128 × 128 tileable noise texture around the slot colour, seeded by the slot name. */
export function noiseTextureUrl(rgb: Rgb, name: string): string {
  return PNG_DATA_URL + bytesToBase64(noiseTexture(rgb, nameSeed(name)))
}
