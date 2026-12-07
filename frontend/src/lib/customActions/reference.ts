import type { Lang } from '../../i18n/locales'
import { decodeBoundedRaster } from '../rasterDimensions'

export const REFERENCE_LIMIT = 300 * 1024
export const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_SOURCE_BYTES = 30 * 1024 * 1024
const MAX_EDGE = 1536

export type ReferenceErrorCode = 'type' | 'decode' | 'compress'

export class ReferenceError extends Error {
  readonly code: ReferenceErrorCode
  constructor(code: ReferenceErrorCode) {
    super(code)
    this.code = code
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
}

/** Prompt for a three-view character reference that every action sheet then copies. */
export function referencePrompt(description: string, background: string, backgroundName: string, caster: boolean): string {
  return [
    `Create one character reference sheet for an HD-2D pixel-art game sprite: the same character three times in one row, evenly spaced on a flat, uniform ${backgroundName} (${background}) background.`,
    'Left: front view facing the viewer. Middle: left profile. Right: back view. Full body, standing upright with relaxed arms, the same height and scale in all three.',
    `Character: ${description.trim()}.`,
    caster ? 'The character fights with spells and holds no weapon.' : '',
    'Use authentic 16-bit/32-bit HD-2D JRPG pixel art: crisp 1px dark outline, limited palette, hard pixel edges, no anti-aliasing, and a large, readable face with clear eyes.',
    'No text, labels, grid lines, borders, shadows or scenery.',
  ].filter(Boolean).join('\n')
}

/** Smallest side of a sprite picked as the reference after whole-number enlargement. */
const REFERENCE_SPRITE_SIDE = 256

/** Crops one sprite with a small margin and enlarges it by a whole factor (crisp pixels) so it reads clearly as a reference. */
export async function spriteReference(image: ImageData, box: { x0: number; y0: number; x1: number; y1: number }): Promise<File> {
  const margin = 4
  const x0 = Math.max(0, box.x0 - margin), y0 = Math.max(0, box.y0 - margin)
  const x1 = Math.min(image.width, box.x1 + margin), y1 = Math.min(image.height, box.y1 + margin)
  const w = x1 - x0, h = y1 - y0
  const crop = document.createElement('canvas')
  crop.width = w
  crop.height = h
  crop.getContext('2d')!.putImageData(image, -x0, -y0, x0, y0, w, h)
  const factor = Math.max(1, Math.min(8, Math.ceil(REFERENCE_SPRITE_SIDE / Math.max(w, h))))
  const out = document.createElement('canvas')
  out.width = w * factor
  out.height = h * factor
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(crop, 0, 0, out.width, out.height)
  const blob = await encode(out, 'image/png', 1)
  if (!blob) throw new ReferenceError('compress')
  return new File([blob], 'reference-sprite.png', { type: 'image/png' })
}

/**
 * Keeps a reference image at or below 300 KB. Larger files are downscaled and re-encoded as WebP
 * (falling back to JPEG when the browser has no WebP encoder).
 */
export async function compressReference(file: File): Promise<File> {
  if (!REFERENCE_TYPES.includes(file.type)) throw new ReferenceError('type')
  let image: ImageBitmap
  try { image = await decodeBoundedRaster(file, MAX_SOURCE_BYTES, 40_000_000) } catch { throw new ReferenceError('decode') }
  try {
    if (file.size <= REFERENCE_LIMIT) return file
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ReferenceError('compress')
    const base = Math.min(1, MAX_EDGE / Math.max(image.width, image.height))
    for (const scale of [1, 0.8, 0.64, 0.5, 0.38, 0.28]) {
      canvas.width = Math.max(1, Math.round(image.width * base * scale))
      canvas.height = Math.max(1, Math.round(image.height * base * scale))
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.9, 0.78, 0.64]) {
        const webp = await encode(canvas, 'image/webp', quality)
        const blob = webp?.type === 'image/webp' ? webp : await encode(canvas, 'image/jpeg', quality)
        if (blob && blob.size <= REFERENCE_LIMIT) {
          const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
          return new File([blob], file.name.replace(/\.[^.]+$/, '') + `-compressed.${extension}`, { type: blob.type })
        }
      }
    }
    throw new ReferenceError('compress')
  } finally {
    image.close()
  }
}

export interface NamedColor { hex: string; names: Record<Lang, string> }

export const BACKGROUND_COLORS: readonly NamedColor[] = [
  { hex: '#00ff00', names: { en: 'green', zh: '绿色', ja: '緑' } },
  { hex: '#ff00ff', names: { en: 'magenta', zh: '品红', ja: 'マゼンタ' } },
  { hex: '#0000ff', names: { en: 'blue', zh: '蓝色', ja: '青' } },
  { hex: '#00ffff', names: { en: 'cyan', zh: '青色', ja: 'シアン' } },
  { hex: '#ffffff', names: { en: 'white', zh: '白色', ja: '白' } },
  { hex: '#808080', names: { en: 'gray', zh: '灰色', ja: '灰色' } },
  { hex: '#000000', names: { en: 'black', zh: '黑色', ja: '黒' } },
  { hex: '#ff0000', names: { en: 'red', zh: '红色', ja: '赤' } },
  { hex: '#ffff00', names: { en: 'yellow', zh: '黄色', ja: '黄' } },
  { hex: '#800080', names: { en: 'purple', zh: '紫色', ja: '紫' } },
]

/** Accepts a colour name in any UI language or a #rgb / #rrggbb hex value. */
export function parseBackground(input: string): { hex: string; name: string } | null {
  const value = input.trim().toLowerCase()
  if (!value) return null
  const named = BACKGROUND_COLORS.find(color => Object.values(color.names).some(name => name.toLowerCase() === value))
  if (named) return { hex: named.hex, name: named.names.en }
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value)
  if (short) return { hex: `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`, name: 'solid colour' }
  const long = /^#?([0-9a-f]{6})$/.exec(value)
  if (long) {
    const hex = `#${long[1]}`
    return { hex, name: BACKGROUND_COLORS.find(color => color.hex === hex)?.names.en ?? 'solid colour' }
  }
  return null
}
