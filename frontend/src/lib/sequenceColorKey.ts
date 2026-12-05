import { decodeBoundedRaster } from './rasterDimensions'

export interface SequenceColorKey {
  color: string
  tolerance: number
  shrink: number
  hard: boolean
}

export const defaultSequenceColorKey: SequenceColorKey = { color: '#00ff00', tolerance: 24, shrink: 0, hard: false }

function keyCell(image: ImageData, rgb: number[], settings: SequenceColorKey) {
  const { width, height, data } = image
  const threshold = settings.tolerance ** 2
  for (let i = 0; i < data.length; i += 4) {
    const distance = (data[i] - rgb[0]) ** 2 + (data[i + 1] - rgb[1]) ** 2 + (data[i + 2] - rgb[2]) ** 2
    if (distance <= threshold) data[i + 3] = 0
    else if (settings.hard) data[i + 3] = data[i + 3] >= 128 ? 255 : 0
  }
  if (!settings.shrink) return
  const alpha = new Uint8Array(width * height)
  for (let pass = 0; pass < settings.shrink; pass++) {
    for (let p = 0; p < alpha.length; p++) alpha[p] = data[4 * p + 3]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x
        data[4 * p + 3] = x === 0 || y === 0 || x === width - 1 || y === height - 1
          ? 0 : Math.min(alpha[p], alpha[p - 1], alpha[p + 1], alpha[p - width], alpha[p + width])
      }
    }
  }
}

export async function keySequenceSheet(file: File, columns: number, rows: number, settings: SequenceColorKey, signal: AbortSignal) {
  const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 32_000_000)
  const canvas = document.createElement('canvas')
  try {
    if (bitmap.width > 16384 || bitmap.height > 16384 || bitmap.width < columns || bitmap.height < rows)
      throw new Error('Invalid sheet dimensions')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    const rgb = [1, 3, 5].map(start => parseInt(settings.color.slice(start, start + 2), 16))
    for (let row = 0; row < rows; row++) {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      signal.throwIfAborted()
      const y = Math.floor(row * canvas.height / rows)
      const height = Math.floor((row + 1) * canvas.height / rows) - y
      for (let col = 0; col < columns; col++) {
        const x = Math.floor(col * canvas.width / columns)
        const width = Math.floor((col + 1) * canvas.width / columns) - x
        const image = ctx.getImageData(x, y, width, height)
        keyCell(image, rgb, settings)
        ctx.putImageData(image, x, y)
      }
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(Error('PNG export failed')), 'image/png'))
    signal.throwIfAborted()
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '-keyed.png', { type: 'image/png' })
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 1
  }
}
