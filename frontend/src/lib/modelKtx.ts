import type { Texture } from '@gltf-transform/core'
import { getTextureColorSpace } from '@gltf-transform/functions'

export type TextureCompression = 'original' | 'png' | 'jpeg' | 'etc1s' | 'uastc'

function runCodec(operation: 'encode' | 'decode', bytes: Uint8Array<ArrayBuffer>, width: number, height: number, srgb = false, uastc = false) {
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const worker = new Worker(import.meta.env.BASE_URL + 'vendor/basis/texture-worker.js')
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message)) }
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data.bytes)
    }
    worker.postMessage({ operation, bytes, width, height, srgb, uastc })
  })
}

export function ktxDimensions(bytes: Uint8Array) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 80 || header.getUint32(0) !== 0xab4b5458 || header.getUint32(4) !== 0x203230bb ||
      header.getUint32(8) !== 0x0d0a1a0a || header.getUint32(12, true) !== 0 ||
      header.getUint32(28, true) || header.getUint32(32, true) || header.getUint32(36, true) !== 1)
    throw new Error('Expected a 2D Basis Universal KTX2 texture.')
  return { width: header.getUint32(20, true), height: header.getUint32(24, true) }
}

export async function decodeKtxTexture(texture: Texture, width: number, height: number) {
  const rgba = await runCodec('decode', texture.getImage()!, width, height)
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer), width, height), 0, 0)
  const png = await canvas.convertToBlob({ type: 'image/png' })
  texture.setImage(new Uint8Array(await png.arrayBuffer())).setMimeType('image/png').setURI('')
}

export async function encodeKtxTexture(texture: Texture, mode: TextureCompression, pixelated: boolean) {
  const bitmap = await createImageBitmap(new Blob([texture.getImage()!], { type: texture.getMimeType() }), { colorSpaceConversion: 'none' })
  try {
    // KHR_texture_basisu requires each base-level dimension to be a multiple of four.
    const width = Math.max(4, Math.floor(bitmap.width / 4) * 4)
    const height = Math.max(4, Math.floor(bitmap.height / 4) * 4)
    if (width * height > 16_000_000) throw new Error('KTX2 texture exceeds 16 megapixels.')
    const ctx = new OffscreenCanvas(width, height).getContext('2d')!
    ctx.imageSmoothingEnabled = !pixelated
    ctx.drawImage(bitmap, 0, 0, width, height)
    const bytes = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer)
    const encoded = await runCodec('encode', bytes, width, height, getTextureColorSpace(texture) === 'srgb', mode === 'uastc')
    texture.setImage(encoded).setMimeType('image/ktx2').setURI('')
  } finally { bitmap.close() }
}
