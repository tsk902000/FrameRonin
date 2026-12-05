/** File helpers for the Building generator: downloads and wall-texture decoding. */

export const MAX_TEXTURE_BYTES = 16 * 1024 * 1024
export const MAX_LAYOUT_BYTES = 24 * 1024 * 1024
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/

export function download(name: string, data: string | Blob, type: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/** Decodes an image into a white-backed canvas of at most 512 px, used to tint wall faces. */
export async function decodeTexture(input: Blob): Promise<HTMLCanvasElement> {
  if (input.size > MAX_TEXTURE_BYTES) throw Error('Texture too large')
  const bitmap = await createImageBitmap(input)
  try {
    const target = document.createElement('canvas')
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
    target.width = Math.max(1, Math.round(bitmap.width * scale))
    target.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = target.getContext('2d')
    if (!ctx) throw Error('Canvas unavailable')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, target.width, target.height)
    ctx.drawImage(bitmap, 0, 0, target.width, target.height)
    return target
  } finally { bitmap.close() }
}

/** Decodes the optional embedded wall texture of a saved layout (PNG data URL only). */
export async function decodeEmbeddedTexture(value: unknown): Promise<HTMLCanvasElement | null> {
  if (value === undefined) return null
  if (typeof value !== 'string' || !PNG_DATA_URL.test(value)) throw Error('Invalid wall texture')
  return decodeTexture(await (await fetch(value)).blob())
}
