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

export async function prepareReskinSource(file: File, columns: number, rows: number, remainingFrames: number): Promise<ReskinSource> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('20 MB')
  const bytes = await file.arrayBuffer()
  const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name)
  const view = new DataView(bytes)
  const size = gif ? { width: view.getUint16(6, true), height: view.getUint16(8, true) } : rasterDimensions(bytes, file.type)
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
