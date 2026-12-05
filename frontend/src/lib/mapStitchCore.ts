/** Shared geometry, image and download helpers for Map Stitch (v1). */
import { rasterDimensions } from './rasterDimensions'

export type Side = 'top' | 'right' | 'bottom' | 'left'
export type TileKey = string
export type ExpandSplit = 4 | 8 | 12

export interface LoadedImage {
  file: File
  url: string
  image: HTMLImageElement
  width: number
  height: number
}

export interface Tile {
  x: number
  y: number
  w: number
  h: number
}

export type Feather = Record<Side, number>

export const CENTER_KEY: TileKey = '0,0'
export const CENTER_TILE: Tile = { x: 0, y: 0, w: 1, h: 1 }
export const DEFAULT_FEATHER: Feather = { top: 0, right: 0, bottom: 0, left: 0 }
export const FEATHER_STEP = 5
export const MAX_FEATHER = 50

export function tileKey(x: number, y: number): TileKey {
  const fmt = (n: number) => {
    const fixed = n.toFixed(4).replace(/\.?0+$/, '')
    return fixed === '-0' ? '0' : fixed
  }
  return `${fmt(x)},${fmt(y)}`
}

export function hasFeather(feather: Feather): boolean {
  return feather.top !== 0 || feather.right !== 0 || feather.bottom !== 0 || feather.left !== 0
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function loadImageFile(file: File): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      resolve({ file, url, image, width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片读取失败'))
    }
    image.src = url
  })
}

/** Largest image (decoded pixels) accepted from a saved state or Godot ZIP: 512 MB of RGBA. */
export const MAX_ARCHIVE_IMAGE_PIXELS = 128 * 1024 * 1024

function sniffRasterType(bytes: Uint8Array): string {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value)
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (starts(0xff, 0xd8)) return 'image/jpeg'
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (starts(0x42, 0x4d)) return 'image/bmp'
  return ''
}

/** Encoded width and height read from the file header, without decoding the pixels. */
function encodedSize(bytes: Uint8Array): { width: number; height: number } {
  const type = sniffRasterType(bytes)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (type === 'image/gif' && bytes.byteLength >= 10) return { width: view.getUint16(6, true), height: view.getUint16(8, true) }
  if (type === 'image/bmp' && bytes.byteLength >= 26) return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) }
  if (!type || type === 'image/gif' || type === 'image/bmp') throw new Error('不支持的图片格式（仅支持 PNG / JPG / WebP / GIF / BMP）')
  return rasterDimensions(bytes, type)
}

/**
 * Decode an image from an untrusted archive. The header is checked against the pixel budget first, so a small
 * file that declares huge dimensions is rejected before the browser allocates its bitmap.
 */
export async function loadBoundedImageFile(file: File, maxPixels = MAX_ARCHIVE_IMAGE_PIXELS): Promise<LoadedImage> {
  const { width, height } = encodedSize(new Uint8Array(await file.arrayBuffer()))
  if (!width || !height || width * height > maxPixels) throw new Error(`图片尺寸超出上限：${file.name} ${width} × ${height}`)
  const loaded = await loadImageFile(file)
  if (loaded.width * loaded.height > maxPixels) {
    URL.revokeObjectURL(loaded.url)
    throw new Error(`图片尺寸超出上限：${file.name}`)
  }
  return loaded
}

/** Drop a scratch canvas's backing store now instead of waiting for garbage collection. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))), type, quality)
  })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function ensureImageReady(image: HTMLImageElement): Promise<void> {
  if (image.complete && image.naturalWidth > 0) return
  if (typeof image.decode === 'function') {
    await image.decode()
    return
  }
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('图片读取失败'))
  })
}

export function getBaseName(file: File | null): string {
  return file?.name.replace(/\.[^.]+$/, '') || 'map_tile'
}

export function safeFilename(value: string): string {
  return value.replace(/[^a-z0-9._-]+/gi, '_').replace(/^_+|_+$/g, '') || 'tile'
}

function featherAlpha(distancePct: number, featherPct: number): number {
  if (featherPct <= 0) return 1
  const endPct = Math.max(0, Math.min(MAX_FEATHER, featherPct))
  const startPct = Math.max(0, endPct - FEATHER_STEP)
  if (distancePct <= startPct) return 0
  if (distancePct >= endPct) return 1
  return (distancePct - startPct) / Math.max(0.0001, endPct - startPct)
}

export function featheredImageCanvas(image: CanvasImageSource, width: number, height: number, feather: Feather): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, width, height)
  const imageData = ctx.getImageData(0, 0, width, height)
  const data = imageData.data
  const xDenom = Math.max(1, width - 1)
  const yDenom = Math.max(1, height - 1)
  for (let y = 0; y < height; y++) {
    const yAlpha = featherAlpha((y / yDenom) * 100, feather.top) * featherAlpha(((height - 1 - y) / yDenom) * 100, feather.bottom)
    for (let x = 0; x < width; x++) {
      const alpha = yAlpha * featherAlpha((x / xDenom) * 100, feather.left) * featherAlpha(((width - 1 - x) / xDenom) * 100, feather.right)
      const index = (y * width + x) * 4 + 3
      data[index] = Math.round((data[index] ?? 0) * alpha)
    }
  }
  ctx.putImageData(imageData, 0, 0)
  return canvas
}

/** Decoded RGBA bytes for a set of images, counting each object URL once. */
export function decodedImageBytes(images: ReadonlyArray<LoadedImage | null | undefined>): { count: number; bytes: number } {
  const seen = new Set<string>()
  let bytes = 0
  for (const image of images) {
    if (!image || seen.has(image.url)) continue
    seen.add(image.url)
    bytes += image.width * image.height * 4
  }
  return { count: seen.size, bytes }
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(0, Math.round(bytes / 1024))} KB`
}
