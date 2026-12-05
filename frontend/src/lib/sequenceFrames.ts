import { rasterDimensions } from './rasterDimensions'
import JSZip from 'jszip'
import { decompressFrame, parseGIF, type ParsedGif } from 'gifuct-js'
// @ts-expect-error gifenc does not ship declarations
import { GIFEncoder, quantize, applyPalette } from 'gifenc'

export interface SequenceFrame {
  sourceIndex?: number
  canvas: HTMLCanvasElement
  delay: number
  /** Pixels were changed in the result editor and differ from the source sheet cell. */
  edited?: boolean
}

export function checkCanvasSize(width: number, height: number) {
  if (width < 1 || height < 1 || width > 16384 || height > 16384 || width * height > 32_000_000) {
    throw new Error(width + ' x ' + height + ' (max. 16384 px / 32 MP)')
  }
}

function canvas(width: number, height: number) {
  checkCanvasSize(width, height)
  const result = document.createElement('canvas')
  result.width = width
  result.height = height
  return result
}

export async function readMotionGif(file: File, maxFrames = 1000): Promise<SequenceFrame[]> {
  return (await readMotionGifWithMetadata(file, maxFrames)).frames
}

export async function readMotionGifWithMetadata(file: File, maxFrames = 1000, bytes?: ArrayBuffer) {
  if (file.size > 20 * 1024 * 1024) throw new Error('20 MB')
  return decodeMotionGif(parseMotionGif(bytes ?? await file.arrayBuffer()), maxFrames)
}

type GifImage = Extract<ParsedGif['frames'][number], { image: unknown }>

export interface ParsedMotionGif {
  gif: ParsedGif
  images: GifImage[]
  width: number
  height: number
}

/** Parses the GIF structure without decoding pixels, so callers can check its size and frame count first. */
export function parseMotionGif(bytes: ArrayBuffer): ParsedMotionGif {
  const gif = parseGIF(bytes)
  const { width, height } = gif.lsd
  const images = gif.frames.filter((frame): frame is GifImage => 'image' in frame)
  if (gif.header.signature !== 'GIF' || !images.length || !width || !height) throw new Error('GIF')
  return { gif, images, width, height }
}

/**
 * Composites every frame in order (disposal needs them all) but only returns the frames in `keep`;
 * the 32 MP budget applies to the returned frames. `totalDelay` covers every frame.
 */
export function decodeMotionGif({ gif, images, width, height }: ParsedMotionGif, maxFrames = 1000, keep?: ReadonlySet<number>) {
  let loopCount: number | null = null
  for (const frame of gif.frames) {
    if (!('application' in frame)) continue
    const { id, blocks } = frame.application
    if ((id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') && blocks.length >= 3 && blocks[0] === 1) {
      loopCount = blocks[1] | (blocks[2] << 8)
      break
    }
  }
  const { backgroundColorIndex } = gif.lsd
  if (images.length > maxFrames) throw new Error('Frame limit: ' + maxFrames)
  const kept = keep ? images.filter((_, index) => keep.has(index)).length : images.length
  if (width * height * kept > 32_000_000 || images.length > 1000) throw new Error('32 MP / 1000 frames')
  const stage = canvas(width, height)
  const context = stage.getContext('2d')!
  const background = gif.gct?.[backgroundColorIndex]
  function restoreBackground(x: number, y: number, w: number, h: number, transparent: boolean) {
    context.clearRect(x, y, w, h)
    if (background && !transparent) {
      context.fillStyle = 'rgb(' + background.join(',') + ')'
      context.fillRect(x, y, w, h)
    }
  }
  restoreBackground(0, 0, width, height, Boolean(images[0].gce?.extras.transparentColorGiven))
  const frames: SequenceFrame[] = []
  let totalDelay = 0
  images.forEach((image, index) => {
    const d = image.image.descriptor
    if (!d.width || !d.height || d.left + d.width > width || d.top + d.height > height) throw new Error('GIF')
    const frame = decompressFrame(image, gif.gct, true)
    const before = frame.disposalType === 3 ? context.getImageData(d.left, d.top, d.width, d.height) : null
    const patch = canvas(d.width, d.height)
    const patchContext = patch.getContext('2d')!
    const pixels = patchContext.createImageData(d.width, d.height)
    pixels.data.set(frame.patch)
    patchContext.putImageData(pixels, 0, 0)
    context.drawImage(patch, d.left, d.top)
    const delay = frame.delay || 100
    totalDelay += delay
    if (!keep || keep.has(index)) {
      const output = canvas(width, height)
      output.getContext('2d')!.drawImage(stage, 0, 0)
      frames.push({ canvas: output, delay })
    }
    if (before) context.putImageData(before, d.left, d.top)
    if (frame.disposalType === 2) restoreBackground(d.left, d.top, d.width, d.height, frame.transparentIndex !== undefined)
  })
  return { frames, loopCount, totalDelay }
}

export async function readSequenceSheet(file: File, cols: number, rows: number) {
  if (file.size > 64 * 1024 * 1024) throw new Error('64 MiB')
  const encoded = rasterDimensions(await file.arrayBuffer(), file.type)
  checkCanvasSize(encoded.width, encoded.height)
  const img = await createImageBitmap(file)
  try {
    checkCanvasSize(Math.ceil(img.width / cols) * cols, Math.ceil(img.height / rows) * rows)
    if (img.width < cols || img.height < rows) throw new Error('PNG')
    return Array.from({length: cols * rows}, (_, i) => {
      const col = i % cols, row = Math.floor(i / cols)
      const x = Math.floor(col * img.width / cols), y = Math.floor(row * img.height / rows)
      const w = Math.floor((col + 1) * img.width / cols) - x, h = Math.floor((row + 1) * img.height / rows) - y
      const out = canvas(Math.ceil(img.width / cols), Math.ceil(img.height / rows))
      out.getContext('2d')!.drawImage(img, x, y, w, h, 0, 0, w, h)
      return { canvas: out, delay: 100, sourceIndex: i }
    })
  } finally { img.close() }
}

export async function sequenceAtlas(frames: SequenceFrame[], columns = Math.ceil(Math.sqrt(frames.length))) {
  const {width, height} = frames[0].canvas
  const atlas = canvas(width * columns, height * Math.ceil(frames.length / columns))
  const ctx = atlas.getContext('2d')!
  frames.forEach((frame, index) => ctx.drawImage(frame.canvas, index % columns * width, Math.floor(index / columns) * height))
  return new Promise<Blob>((resolve, reject) => atlas.toBlob(b => b ? resolve(b) : reject(new Error('PNG'))))
}

export async function posePair(start: File, end: File) {
  const first = (await readSequenceSheet(start, 1, 1))[0].canvas
  const last = (await readSequenceSheet(end, 1, 1))[0].canvas
  const sheet = canvas(first.width + last.width, Math.max(first.height, last.height))
  const ctx = sheet.getContext('2d')!
  ctx.drawImage(first, 0, 0)
  ctx.drawImage(last, first.width, 0)
  const blob = await new Promise<Blob>((resolve, reject) => sheet.toBlob(b => b ? resolve(b) : reject(new Error('PNG'))))
  return new File([blob], 'start-and-end-poses.png', { type: 'image/png' })
}

export interface GifWriter {
  add: (source: HTMLCanvasElement, delay: number) => void
  finish: () => Blob
  /** Frames that held more than 255 opaque colours in exact mode and were quantized instead. */
  approximated: () => number
}

export interface GifWriterOptions {
  /** Keep every colour of a frame with at most 255 opaque colours (no quantizing, no dithering). */
  exactColors?: boolean
}

interface IndexedFrame { palette: number[][]; indices: Uint8Array }

/** GIF colours per frame: 256 entries, one of them the transparent index 0. */
const GIF_OPAQUE_COLORS = 255

/** Palette built from the frame's own opaque colours (index 0 is transparent), or null past 255 colours. */
export function exactGifPalette(rgba: Uint8ClampedArray): IndexedFrame | null {
  const lookup = new Map<number, number>()
  const palette: number[][] = [[0, 0, 0]]
  const indices = new Uint8Array(rgba.length / 4)
  for (let i = 0; i < indices.length; i++) {
    const o = 4 * i
    if (rgba[o + 3] < 128) continue
    const key = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]
    let index = lookup.get(key)
    if (index === undefined) {
      if (palette.length > GIF_OPAQUE_COLORS) return null
      index = palette.length
      lookup.set(key, index)
      palette.push([rgba[o], rgba[o + 1], rgba[o + 2]])
    }
    indices[i] = index
  }
  return { palette, indices }
}

function quantizedFrame(rgba: Uint8ClampedArray): IndexedFrame {
  const palette: number[][] = quantize(rgba, GIF_OPAQUE_COLORS)
  const indices: Uint8Array = applyPalette(rgba, palette)
  for (let i = 0; i < indices.length; i++) indices[i] = rgba[4 * i + 3] < 128 ? 0 : indices[i] + 1
  return { palette: [[0, 0, 0], ...palette], indices }
}

/** Encodes frames one at a time (alpha < 128 becomes transparent); `repeat` 0 loops forever, -1 plays once. */
export function createGifWriter(repeat = 0, options: GifWriterOptions = {}): GifWriter {
  const encoder = GIFEncoder()
  let approximated = 0
  return {
    add(source, delay) {
      const {width, height} = source
      const rgba = source.getContext('2d')!.getImageData(0, 0, width, height).data
      const exact = options.exactColors ? exactGifPalette(rgba) : null
      if (options.exactColors && !exact) approximated++
      const { palette, indices } = exact ?? quantizedFrame(rgba)
      encoder.writeFrame(indices, width, height, {palette, delay, transparent: true, transparentIndex: 0, dispose: 2, repeat})
    },
    finish() {
      encoder.finish()
      return new Blob([encoder.bytes()], { type: 'image/gif' })
    },
    approximated: () => approximated,
  }
}

export function sequenceGif(frames: SequenceFrame[], repeat = 0) {
  return encodeSequenceGif(frames, repeat).blob
}

/** The GIF plus how many frames could not keep their exact colours (always 0 unless `exactColors`). */
export function encodeSequenceGif(frames: readonly SequenceFrame[], repeat = 0, options: GifWriterOptions = {}): { blob: Blob; approximated: number } {
  const writer = createGifWriter(repeat, options)
  for (const {canvas: source, delay} of frames) writer.add(source, delay)
  return { blob: writer.finish(), approximated: writer.approximated() }
}

export async function sequenceArchive(frames: SequenceFrame[], columns: number, gifLoopCount?: number | null) {
  const zip = new JSZip()
  zip.file('sequence.png', await sequenceAtlas(frames, columns))
  const timing = []
  for (const [index, frame] of frames.entries()) {
    const name = 'frame_' + String(index + 1).padStart(4, '0') + '.png'
    const png = await new Promise<Blob>((resolve, reject) => frame.canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG'))))
    zip.file(name, png)
    timing.push({ file: name, durationMs: frame.delay })
  }
  zip.file('sequence.json', JSON.stringify({ columns, rows: Math.ceil(frames.length / columns), gifLoopCount, frames: timing }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}
