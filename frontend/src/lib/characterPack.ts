import { downloadPublicFile } from './downloadPublicFile'
import { decodeBoundedRaster } from './rasterDimensions'
import { zipSource } from './npcLibraryArchive'

export type ImportedCharacter = { name: string; load: () => Promise<Blob> }
const packLimit = 64 * 1024 * 1024
const sheetLimit = 4 * 1024 * 1024

export function downloadCharacterPack(url: string, signal: AbortSignal) {
  return downloadPublicFile(url, signal, packLimit, 'free-character-pack.zip', 'application/zip')
}

function pngSheet(bytes: Uint8Array<ArrayBuffer>): Blob {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(16) !== 384 || view.getUint32(20) !== 832) throw new Error('layout')
  return new Blob([bytes], { type: 'image/png' })
}

export async function readCharacterPack(file: File): Promise<ImportedCharacter[]> {
  if (/\.(?:jpe?g|webp)$/i.test(file.name)) {
    const image = await decodeBoundedRaster(file, sheetLimit, 384 * 832)
    try {
      if (image.width !== 384 || image.height !== 832) throw new Error('layout')
      return [{ name: file.name, load: async () => file }]
    } finally { image.close() }
  }
  if (/\.png$/i.test(file.name)) {
    if (file.size > sheetLimit) throw new Error('size')
    const sheet = pngSheet(new Uint8Array(await file.arrayBuffer()))
    return [{ name: file.name, load: async () => sheet }]
  }
  const zip = await zipSource(file)
  const entries = zip.paths.filter(name => !name.startsWith('__MACOSX/') && /-frames64\.png$/i.test(name))
  if (!entries.length) throw new Error('layout')
  return entries.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(name => ({
    name, load: async () => pngSheet(new Uint8Array(await (await zip.read(name, sheetLimit)).arrayBuffer())),
  }))
}

export async function extractCharacterRow(sheet: Blob, row: number, name: string): Promise<File> {
  const image = await createImageBitmap(sheet)
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 64
  try {
    if (image.width !== 384 || image.height !== 832) throw new Error('layout')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(image, 0, row * 64, 384, 64, 0, 0, 384, 64)
  } finally { image.close() }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('png')), 'image/png'))
  const basename = name.split('/').pop()!.replace(/\.(?:png|jpe?g|webp)$/i, '')
  return new File([blob], `${basename}-row-${row + 1}.png`, { type: 'image/png' })
}
