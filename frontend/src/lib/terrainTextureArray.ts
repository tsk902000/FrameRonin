// Packs material slot textures into one Texture2DArray strip, so a splat material can give every slot a texture with
// a single sampler instead of one sampler per slot (Godot's Compatibility renderer leaves the material 7 samplers).
import { fitTextureBudget, textureBudget, type SlotArray, type SplatSlot } from './terrainSplat'
import { encodePng } from './worldRasters'

/** Largest layer side; slot textures are at most 512 × 512 already. */
export const MAX_ARRAY_LAYER = 512
const MIN_ARRAY_LAYER = 8

export interface PreparedSlots {
  slots: SplatSlot[]
  /** Present when the textures are packed into one array. */
  slotArray?: SlotArray
}

type Decode = (png: Uint8Array) => Promise<ImageBitmap>

const browserDecode: Decode | null = typeof createImageBitmap === 'function'
  ? png => createImageBitmap(new Blob([png.slice().buffer], { type: 'image/png' }))
  : null

function layerCanvas(size: number, layers: number): OffscreenCanvas | HTMLCanvasElement | null {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(size, size * layers)
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size * layers
  return canvas
}

/**
 * Decodes every slot texture and stacks them as square layers of one size (the largest texture, a power of two up to
 * 512). Returns null where images cannot be decoded (outside a browser) or a texture is unreadable.
 */
export async function packSlotTextures(slots: readonly SplatSlot[], decode: Decode | null = browserDecode): Promise<SlotArray | null> {
  const textured = slots.map((slot, s) => slot.texture ? s : -1).filter(s => s >= 0)
  if (!decode || !textured.length) return null
  const bitmaps: ImageBitmap[] = []
  try {
    for (const s of textured) bitmaps.push(await decode(slots[s].texture!))
    const largest = Math.max(...bitmaps.map(b => Math.max(b.width, b.height)))
    const size = Math.min(MAX_ARRAY_LAYER, Math.max(MIN_ARRAY_LAYER, 2 ** Math.round(Math.log2(Math.max(1, largest)))))
    const canvas = layerCanvas(size, bitmaps.length)
    const ctx = canvas?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined
    if (!canvas || !ctx) return null
    bitmaps.forEach((bitmap, layer) => ctx.drawImage(bitmap, 0, layer * size, size, size))
    const pixels = ctx.getImageData(0, 0, size, size * bitmaps.length).data
    const layers = slots.map((_, s) => textured.indexOf(s))
    return { size, layers, png: encodePng(size, size * bitmaps.length, 6, 8, new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length)) }
  } catch {
    return null
  } finally {
    bitmaps.forEach(b => b.close())
  }
}

/**
 * Keeps one sampler per textured slot while they fit the sampler budget. Beyond it, every texture goes into one
 * Texture2DArray (all slots keep their textures); without image decoding the extra textures fall back to colours.
 */
export async function prepareSlotTextures(wanted: readonly SplatSlot[], tint: boolean, wetness: boolean, decode: Decode | null = browserDecode): Promise<PreparedSlots> {
  if (wanted.filter(s => s.texture).length <= textureBudget(wanted.length, tint, wetness)) return { slots: [...wanted] }
  const slotArray = await packSlotTextures(wanted, decode)
  return slotArray ? { slots: [...wanted], slotArray } : { slots: fitTextureBudget(wanted, tint, wetness) }
}
