/** Boundary helpers for image uploads used by the pixel, matte and fine-editor tools. */
export const WIDE_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.jfif', '.webp', '.bmp', '.gif'] as const
export const MAX_DECODED_PIXELS = 4096 * 4096

export type ImageInputError = 'ERR_IMAGE_TYPE' | 'ERR_IMAGE_SIZE' | 'ERR_IMAGE_DECODE' | 'ERR_IMAGE_DIMENSIONS'

export function imageInputError(error: unknown): ImageInputError | null {
  const code = error instanceof Error ? error.message : ''
  return code === 'ERR_IMAGE_TYPE' || code === 'ERR_IMAGE_SIZE' || code === 'ERR_IMAGE_DECODE' || code === 'ERR_IMAGE_DIMENSIONS'
    ? code
    : null
}

export function isAcceptedImage(file: File, extensions: readonly string[] = WIDE_IMAGE_EXTENSIONS): boolean {
  const ext = '.' + (file.name.split('.').pop() ?? '').toLowerCase()
  return extensions.includes(ext) || (file.type.startsWith('image/') && file.type !== 'image/svg+xml')
}

/** Validates type and size, decodes the first frame and returns its pixels. Throws an ImageInputError code. */
export async function readImageFile(file: File, maxMB: number, maxPixels = MAX_DECODED_PIXELS): Promise<ImageData> {
  if (!isAcceptedImage(file)) throw new Error('ERR_IMAGE_TYPE')
  if (!file.size || file.size > maxMB * 1024 * 1024) throw new Error('ERR_IMAGE_SIZE')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('ERR_IMAGE_DECODE')
  }
  try {
    if (bitmap.width < 1 || bitmap.height < 1 || bitmap.width * bitmap.height > maxPixels) throw new Error('ERR_IMAGE_DIMENSIONS')
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('ERR_IMAGE_DECODE')
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

export interface PixelRect {
  x: number
  y: number
  w: number
  h: number
}

/** Copies a rectangle (clamped to the image) into a new ImageData. */
export function cropImageData(image: ImageData, rect: PixelRect): ImageData {
  const x0 = Math.max(0, Math.min(image.width - 1, Math.floor(rect.x)))
  const y0 = Math.max(0, Math.min(image.height - 1, Math.floor(rect.y)))
  const w = Math.max(1, Math.min(image.width - x0, Math.round(rect.w)))
  const h = Math.max(1, Math.min(image.height - y0, Math.round(rect.h)))
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const start = ((y0 + y) * image.width + x0) * 4
    out.set(image.data.subarray(start, start + w * 4), y * w * 4)
  }
  return new ImageData(out, w, h)
}

export function imageDataToCanvas(image: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')?.putImageData(image, 0, 0)
  return canvas
}

export function encodePng(image: ImageData): Promise<Blob> {
  const canvas = imageDataToCanvas(image)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('ERR_IMAGE_ENCODE'))), 'image/png')
  })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function baseName(name: string | undefined, fallback: string): string {
  return name?.replace(/\.[^.]+$/, '') || fallback
}
