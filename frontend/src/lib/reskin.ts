import { matteGrid } from './localMatte'
import { decodeBoundedRaster, rasterDimensions } from './rasterDimensions'
import { readMotionGifWithMetadata, readSequenceSheet, sequenceAtlas, type SequenceFrame } from './sequenceFrames'

export const reskinColors = {
  white: 0xffffff, green: 0x00ff00, blue: 0x0000ff, purple: 0x800080,
  red: 0xff0000, yellow: 0xffff00, cyan: 0x00ffff, magenta: 0xff00ff,
}
type ReskinColor = keyof typeof reskinColors
export type ReskinBackground = 'transparent' | 'auto' | ReskinColor

export async function chooseReskinColor(files: File[]): Promise<ReskinColor> {
  const names = Object.keys(reskinColors) as ReskinColor[]
  const candidates = names.map(name => reskinColors[name])
  const nearest = names.map(() => Infinity)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  for (const file of files) {
    const image = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32_000_000)
    try {
      canvas.width = image.width
      canvas.height = Math.min(64, image.height)
      for (let y = 0; y < image.height; y += canvas.height) {
        const h = Math.min(canvas.height, image.height - y)
        ctx.clearRect(0, 0, canvas.width, h)
        ctx.drawImage(image, 0, y, canvas.width, h, 0, 0, canvas.width, h)
        const pixels = ctx.getImageData(0, 0, canvas.width, h).data
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i+3] <= 32) continue
          for (let n = 0; n < candidates.length; n++) {
            const color = candidates[n]
            const distance = (pixels[i] - (color >> 16)) ** 2 + (pixels[i+1] - ((color >> 8) & 255)) ** 2 +
              (pixels[i+2] - (color & 255)) ** 2
            nearest[n] = Math.min(nearest[n], distance)
          }
        }
      }
    } finally { image.close() }
  }
  if (!Number.isFinite(nearest[0])) throw new Error('Automatic background selection needs visible motion or appearance pixels.')
  return names[nearest.indexOf(Math.max(...nearest))]
}

export interface ReskinSource {
  file: File
  sheet: File
  columns: number
  rows: number
  width: number
  height: number
  delays: number[]
  gifLoopCount?: number | null
}

/** Divide occupied rows, then columns within each row, at transparent gutters. */
function occupiedRuns(occupied: Uint8Array, gap: number) {
  const result: { start: number; end: number }[] = []
  let start = -1, last = -1
  for (let pos = 0; pos < occupied.length; pos++) {
    if (!occupied[pos]) continue
    if (start < 0 || pos - last > gap) {
      if (start >= 0) result.push({ start, end: last + 1 })
      start = pos
    }
    last = pos
  }
  if (start >= 0) result.push({ start, end: last + 1 })
  return result
}

async function splitAlpha(file: File, size: { width: number; height: number }, gap: number, remaining: number): Promise<ReskinSource> {
  if (size.width * size.height > 16_000_000 || Math.max(size.width, size.height) > 16384) throw new Error('16 MP / 16384 px')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')!
  try { ctx.drawImage(bitmap, 0, 0) } finally { bitmap.close() }
  const { data } = ctx.getImageData(0, 0, size.width, size.height)
  const rowsUsed = new Uint8Array(size.height)
  for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) {
    if (data[(y * size.width + x) * 4 + 3]) { rowsUsed[y] = 1; break }
  }
  const boxes = []
  for (const row of occupiedRuns(rowsUsed, gap)) {
    const columnsUsed = new Uint8Array(size.width)
    for (let y = row.start; y < row.end; y++) for (let x = 0; x < size.width; x++) {
      if (data[(y * size.width + x) * 4 + 3]) columnsUsed[x] = 1
    }
    for (const column of occupiedRuns(columnsUsed, gap)) {
      const w = column.end - column.start, h = row.end - row.start
      if (w > 64 || h > 64) throw new Error(file.name + ': ' + w + ' × ' + h + ' px (64 × 64 max)')
      boxes.push({ x: column.start, y: row.start, w, h })
      if (boxes.length > remaining) throw new Error('Frame limit: ' + remaining)
    }
  }
  if (!boxes.length) throw new Error('No visible frames')
  const width = Math.max(...boxes.map(b => b.w)), height = Math.max(...boxes.map(b => b.h))
  const columns = Math.ceil(Math.sqrt(boxes.length)), rows = Math.ceil(boxes.length / columns)
  const atlas = document.createElement('canvas')
  atlas.width = width * columns
  atlas.height = height * rows
  const out = atlas.getContext('2d')!
  boxes.forEach((b, i) => out.drawImage(canvas, b.x, b.y, b.w, b.h,
    (i % columns) * width + Math.floor((width - b.w) / 2), Math.floor(i / columns) * height + height - b.h, b.w, b.h))
  return { file, sheet: await pngFile(atlas, file.name + '-split.png'), width, height, columns, rows, delays: boxes.map(() => 100) }
}

export async function prepareReskinSource(file: File, columns: number, rows: number, remainingFrames: number, alphaGap?: number): Promise<ReskinSource> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('20 MB')
  const bytes = await file.arrayBuffer()
  const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name)
  const view = new DataView(bytes)
  const size = gif ? { width: view.getUint16(6, true), height: view.getUint16(8, true) } : rasterDimensions(bytes, file.type)
  if (!gif && alphaGap !== undefined) return splitAlpha(file, size, Math.max(1, Math.min(64, Math.round(alphaGap))), remainingFrames)
  const width = size.width / (gif ? 1 : columns)
  const height = size.height / (gif ? 1 : rows)
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 64 || height > 64) {
    throw new Error(`${file.name}: ${size.width} × ${size.height} px / ${gif ? '1 × 1' : columns + ' × ' + rows} = ${width} × ${height} px`)
  }
  if (!gif) {
    if (columns * rows > remainingFrames) throw new Error('Frame limit: ' + remainingFrames)
    const bitmap = await createImageBitmap(file)
    try {
      if (bitmap.width !== size.width || bitmap.height !== size.height) throw new Error(file.name + ' (orientation)')
    } finally { bitmap.close() }
    return {file, sheet: file, columns, rows, width, height, delays: Array<number>(columns * rows).fill(100)}
  }
  const { frames, loopCount } = await readMotionGifWithMetadata(file, remainingFrames, bytes)
  columns = Math.ceil(Math.sqrt(frames.length))
  rows = Math.ceil(frames.length / columns)
  const blob = await sequenceAtlas(frames, columns)
  return {file, sheet: new File([blob], file.name + '.png', {type: 'image/png'}), columns, rows, width, height, gifLoopCount: loopCount, delays: frames.map(frame => frame.delay)}
}

export async function packReskinSources(sources: ReskinSource[]) {
  const width = Math.max(...sources.map(s => s.width * s.columns))
  const height = sources.reduce((sum, s) => sum + s.height * s.rows, 0)
  if (width > 16384 || height > 16384 || width * height > 32_000_000) throw new Error('16384 px / 32 MP')
  if (sources.length === 1) return {file: sources[0].sheet, width, height}
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  let top = 0
  for (const source of sources) {
    const bitmap = await createImageBitmap(source.sheet)
    try { canvas.getContext('2d')!.drawImage(bitmap, 0, top) } finally { bitmap.close() }
    top += source.height * source.rows
  }
  return {file: await pngFile(canvas, 'source-sequences.png'), width, height}
}

function pngFile(canvas: HTMLCanvasElement, name: string) {
  return new Promise<File>((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, {type: 'image/png'})) : reject(new Error('PNG'))))
}

export async function validateReskinOverlay(file: File, width: number, height: number) {
  if (file.type !== 'image/png') throw new Error('Effect overlay requires a PNG')
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('Effect overlay exceeds 20 MiB')
  const chunks = new DataView(await file.arrayBuffer())
  // APNG places its animation control chunk before the first IDAT.
  for (let offset = 8; offset + 12 <= chunks.byteLength;) {
    const type = chunks.getUint32(offset + 4)
    if (type === 0x6163544c) throw new Error('Effect overlay requires a still PNG')
    if (type === 0x49444154) break
    offset += 12 + chunks.getUint32(offset)
  }
  const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 32_000_000)
  try {
    if (bitmap.width !== width || bitmap.height !== height) {
      throw new Error(`Effect overlay: ${bitmap.width} × ${bitmap.height} px (expected ${width} × ${height} px)`)
    }
  } finally { bitmap.close() }
}

export async function unpackReskin(file: File, sources: ReskinSource[], width: number, height: number, effect?: File, cutoutColor?: ReskinColor | 'ai', signal?: AbortSignal) {
  if (cutoutColor === 'ai' && (sources.reduce((n,s) => n + s.delays.length, 0) > 1000 ||
      Math.max(width,height) > 16384 || width * height > 32_000_000)) throw Error('Local AI limit: 1000 frames / 32 MP.')
  if (file.size > 64 * 1024 * 1024) throw new Error('64 MiB')
  const size = rasterDimensions(await file.arrayBuffer(), file.type)
  if (size.width * height !== size.height * width) throw new Error(`Aspect ratio: ${size.width} × ${size.height} px (expected proportions of ${width} × ${height} px)`)
  if (size.width > 16384 || size.height > 16384 || size.width * size.height > 32_000_000) throw new Error('16384 px / 32 MP')
  const bitmap = await createImageBitmap(file)
  let overlay: ImageBitmap | undefined
  try {
    if (effect) overlay = await createImageBitmap(effect)
    let top = 0
    const results = []
    for (const source of sources) {
      const canvas = document.createElement('canvas')
      canvas.width = source.width * source.columns
      canvas.height = source.height * source.rows
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bitmap, 0, -top, width, height)
      if (cutoutColor === 'ai') {
        await matteGrid(canvas, source.columns, source.rows, source.delays.length, signal)
      } else if (cutoutColor) {
        const rgb = reskinColors[cutoutColor]
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 0; i < pixels.data.length; i += 4) {
          const data = pixels.data
          if (data[i] === (rgb >> 16) && data[i+1] === ((rgb >> 8) & 255) && data[i+2] === (rgb & 255)) data[i+3] = 0
        }
        ctx.putImageData(pixels, 0, 0)
      }
      if (overlay) ctx.drawImage(overlay, 0, -top)
      top += canvas.height
      const sheet = await pngFile(canvas, source.file.name + '-reskin.png')
      const cells = await readSequenceSheet(sheet, source.columns, source.rows)
      const frames: SequenceFrame[] = source.delays.map((delay, index) => ({...cells[index], delay}))
      results.push({source, file: sheet, frames})
    }
    return { results, generatedSize: size }
  } finally { overlay?.close(); bitmap.close() }
}
