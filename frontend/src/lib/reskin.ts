import { rasterDimensions } from './rasterDimensions'
import { readMotionGif, readSequenceSheet, sequenceAtlas, type SequenceFrame } from './sequenceFrames'

export interface ReskinSource {
  file: File
  sheet: File
  columns: number
  rows: number
  width: number
  height: number
  delays: number[]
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
  const frames = await readMotionGif(file, remainingFrames)
  columns = Math.ceil(Math.sqrt(frames.length))
  rows = Math.ceil(frames.length / columns)
  const blob = await sequenceAtlas(frames, columns)
  return {file, sheet: new File([blob], file.name + '.png', {type: 'image/png'}), columns, rows, width, height, delays: frames.map(frame => frame.delay)}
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

export async function unpackReskin(file: File, sources: ReskinSource[], width: number, height: number) {
  if (file.size > 64 * 1024 * 1024) throw new Error('64 MiB')
  const size = rasterDimensions(await file.arrayBuffer(), file.type)
  if (size.width * height !== size.height * width) throw new Error(`Aspect ratio: ${size.width} × ${size.height} px (expected proportions of ${width} × ${height} px)`)
  if (size.width > 16384 || size.height > 16384 || size.width * size.height > 32_000_000) throw new Error('16384 px / 32 MP')
  const bitmap = await createImageBitmap(file)
  try {
    let top = 0
    const results = []
    for (const source of sources) {
      const canvas = document.createElement('canvas')
      canvas.width = source.width * source.columns
      canvas.height = source.height * source.rows
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bitmap, 0, -top, width, height)
      top += canvas.height
      const sheet = await pngFile(canvas, source.file.name + '-reskin.png')
      const cells = await readSequenceSheet(sheet, source.columns, source.rows)
      const frames: SequenceFrame[] = source.delays.map((delay, index) => ({...cells[index], delay}))
      results.push({source, file: sheet, frames})
    }
    return { results, generatedSize: size }
  } finally { bitmap.close() }
}
