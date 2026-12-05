import JSZip from 'jszip'

export type ImportedCharacter = { name: string; load: () => Promise<Blob> }
const packLimit = 64 * 1024 * 1024
const sheetLimit = 4 * 1024 * 1024

export async function downloadCharacterPack(url: string, signal: AbortSignal): Promise<File> {
  const response = await fetch(url, { credentials: 'omit', signal })
  if (!response.ok || !response.body) throw new Error('download')
  if (Number(response.headers.get('Content-Length')) > packLimit) {
    await response.body.cancel()
    throw new Error('size')
  }
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > packLimit) {
        await reader.cancel()
        throw new Error('size')
      }
      chunks.push(new Uint8Array(value))
    }
  } finally { reader.releaseLock() }
  return new File(chunks, 'free-character-pack.zip', { type: 'application/zip' })
}

function pngSheet(bytes: Uint8Array<ArrayBuffer>): Blob {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(16) !== 384 || view.getUint32(20) !== 832) throw new Error('layout')
  return new Blob([bytes], { type: 'image/png' })
}

async function archiveSheet(entry: JSZip.JSZipObject) {
  // JSZip exposes per-entry streaming at runtime but omits it from JSZipObject's declaration.
  const streamable = entry as JSZip.JSZipObject & { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> }
  const stream = streamable.internalStream('uint8array')
  const bytes = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const chunks: Uint8Array[] = []
    let length = 0
    stream.on('data', chunk => {
      length += chunk.length
      if (length > sheetLimit) { stream.pause(); reject(new Error('size')); return }
      chunks.push(chunk)
    }).on('error', reject).on('end', () => {
      const result = new Uint8Array(length)
      let offset = 0
      for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length }
      resolve(result)
    }).resume()
  })
  return pngSheet(bytes)
}

export async function readCharacterPack(file: File): Promise<ImportedCharacter[]> {
  if (/\.png$/i.test(file.name)) {
    if (file.size > sheetLimit) throw new Error('size')
    const sheet = pngSheet(new Uint8Array(await file.arrayBuffer()))
    return [{ name: file.name, load: async () => sheet }]
  }
  if (file.size > packLimit) throw new Error('size')
  const zip = await JSZip.loadAsync(file)
  const entries = Object.values(zip.files).filter(entry => !entry.dir && !entry.name.startsWith('__MACOSX/') && /-frames64\.png$/i.test(entry.name))
  if (!entries.length || entries.length > 512) throw new Error('layout')
  return entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(entry => ({
    name: entry.name, load: () => archiveSheet(entry),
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
  const basename = name.split('/').pop()!.replace(/\.png$/i, '')
  return new File([blob], `${basename}-row-${row + 1}.png`, { type: 'image/png' })
}
