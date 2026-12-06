import { decodeBoundedRaster } from './rasterDimensions'
import { readBoundedBlob } from './downloadPublicFile'

export const protectedAccounts: Readonly<Record<string, readonly string[]>> = {
  'three-kingdoms-cavalry': ['studio'],
  'topdown-8dir-idle': ['recharge'],
  'one-image-all-actions-pro': ['studio', 'recharge', 'legacy'],
  'one-image-battle-8dir': ['studio', 'recharge', 'legacy'],
}

export async function protectedReference(file: File) {
  const image = await decodeBoundedRaster(file, 16 * 1024 * 1024, 16 * 1024 * 1024)
  try {
    const factor = Math.min(1, 1024 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * factor))
    canvas.height = Math.max(1, Math.round(image.height * factor))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    image.close()
  }
}

export async function protectedResult(source: string, signal: AbortSignal) {
  if (!/^data:image\/(?:png|jpeg|webp);base64,/.test(source) && !source.startsWith('https://')) throw Error('Invalid image URL')
  const response = await fetch(source, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw Error('Image download failed')
  const blob = await readBoundedBlob(response, 48 * 1024 * 1024)
  const image = await decodeBoundedRaster(new File([blob], 'result', { type: blob.type.split(';')[0] }), 48 * 1024 * 1024, 32 * 1024 * 1024)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(Error('PNG export failed')), 'image/png'))
    return new File([png], 'hosted-template.png', { type: 'image/png' })
  } finally { image.close() }
}
