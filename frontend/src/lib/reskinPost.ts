/** Quick Reskin result post-processing: backdrop removal, anti-aliasing and reversible edge cleanup. */
import type { SequenceFrame } from './sequenceFrames'
import { sequenceOutput } from './sequenceOutput'
import type { ReskinAa } from './reskinOptions'

/** Colour distance (Euclidean RGB) still treated as the backdrop by connected removal. */
const CONNECTED_TOLERANCE = 40
/** Opaque edge pixels this close to the backdrop are treated as fringe during edge cleanup. */
const FRINGE_DISTANCE = 96
const SHARPEN_AMOUNT = 0.6

export type Rgb = readonly [number, number, number]

export function rgbOf(value: number): Rgb {
  return [value >> 16, (value >> 8) & 255, value & 255]
}

function distance(data: Uint8ClampedArray, i: number, rgb: Rgb): number {
  return Math.hypot(data[i] - rgb[0], data[i + 1] - rgb[1], data[i + 2] - rgb[2])
}

/** Clear every pixel that exactly matches the backdrop colour. */
export function removeExactColor(canvas: HTMLCanvasElement, rgb: Rgb): void {
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2]) data[i + 3] = 0
  }
  ctx.putImageData(pixels, 0, 0)
}

interface CellRect { x: number; y: number; w: number; h: number }

function floodCell(data: Uint8ClampedArray, width: number, cell: CellRect, rgb: Rgb, queue: Int32Array) {
  let tail = 0
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4
    if (!data[i + 3] || distance(data, i, rgb) > CONNECTED_TOLERANCE) return
    data[i + 3] = 0
    queue[tail++] = y * width + x
  }
  for (let x = cell.x; x < cell.x + cell.w; x++) { push(x, cell.y); push(x, cell.y + cell.h - 1) }
  for (let y = cell.y; y < cell.y + cell.h; y++) { push(cell.x, y); push(cell.x + cell.w - 1, y) }
  for (let head = 0; head < tail; head++) {
    const pixel = queue[head], x = pixel % width, y = Math.floor(pixel / width)
    if (x > cell.x) push(x - 1, y)
    if (x < cell.x + cell.w - 1) push(x + 1, y)
    if (y > cell.y) push(x, y - 1)
    if (y < cell.y + cell.h - 1) push(x, y + 1)
  }
}

/** Remove backdrop-coloured regions that touch each cell border, keeping enclosed same-colour details. */
export function removeConnectedColor(canvas: HTMLCanvasElement, columns: number, rows: number, rgb: Rgb): void {
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const queue = new Int32Array(canvas.width * canvas.height)
  const cellW = canvas.width / columns, cellH = canvas.height / rows
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const x = Math.round(col * cellW), y = Math.round(row * cellH)
    const cell = { x, y, w: Math.round((col + 1) * cellW) - x, h: Math.round((row + 1) * cellH) - y }
    if (cell.w > 0 && cell.h > 0) floodCell(pixels.data, canvas.width, cell, rgb, queue)
  }
  ctx.putImageData(pixels, 0, 0)
}

function frameFrom(frame: SequenceFrame, image: ImageData): SequenceFrame {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return { ...frame, canvas }
}

function pixelsOf(canvas: HTMLCanvasElement): ImageData {
  return canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
}

/** Unsharp mask on colour channels using a 4-neighbour Laplacian; alpha is unchanged. */
function sharpen(image: ImageData): ImageData {
  const { width, height, data } = image
  const out = new Uint8ClampedArray(data)
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = (y * width + x) * 4
    if (!data[i + 3]) continue
    for (let c = 0; c < 3; c++) {
      const around = data[i - 4 + c] + data[i + 4 + c] + data[i - width * 4 + c] + data[i + width * 4 + c]
      out[i + c] = data[i + c] + SHARPEN_AMOUNT * (4 * data[i + c] - around) / 4
    }
  }
  return new ImageData(out, width, height)
}

/** direct-aa smooths diagonal stair steps; direct-aa-sharpen also restores contrast lost by smoothing. */
export function applyAa(frames: SequenceFrame[], aa: ReskinAa): SequenceFrame[] {
  if (aa === 'none' || !frames.length) return frames
  const smoothed = sequenceOutput(frames, 'off', 1, true)
  return aa === 'direct-aa' ? smoothed : smoothed.map(frame => frameFrom(frame, sharpen(pixelsOf(frame.canvas))))
}

function clearSpecks(image: ImageData, maxArea: number): ImageData {
  const { width, data } = image
  const total = image.width * image.height
  const seen = new Uint8Array(total)
  const queue = new Int32Array(total)
  for (let seed = 0; seed < total; seed++) {
    if (seen[seed] || !data[seed * 4 + 3]) continue
    let tail = 1
    queue[0] = seed
    seen[seed] = 1
    for (let head = 0; head < tail; head++) {
      const p = queue[head], x = p % width
      for (const n of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (n < 0 || n >= total || seen[n] || !data[n * 4 + 3]) continue
        seen[n] = 1
        queue[tail++] = n
      }
    }
    if (tail <= maxArea) for (let k = 0; k < tail; k++) data[queue[k] * 4 + 3] = 0
  }
  return image
}

function touchesClear(data: Uint8ClampedArray, width: number, height: number, p: number): boolean {
  const x = p % width, y = Math.floor(p / width)
  if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return true
  return !data[(p - 1) * 4 + 3] || !data[(p + 1) * 4 + 3] || !data[(p - width) * 4 + 3] || !data[(p + width) * 4 + 3]
}

export interface EdgeCleanupOptions {
  /** Pixel art snaps alpha to 0/255; HD keeps partial alpha above the halo threshold. */
  pixelArt: boolean
  /** Generated backdrop colour, when one was requested, to strip leftover fringe. */
  backdrop?: Rgb
}

function cleanImage(image: ImageData, options: EdgeCleanupOptions): ImageData {
  const { width, height } = image
  const data = new Uint8ClampedArray(image.data)
  const halo = options.pixelArt ? 128 : 32
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < halo) data[i] = 0
    else if (options.pixelArt) data[i] = 255
  }
  if (options.backdrop) {
    const before = new Uint8ClampedArray(data)
    for (let p = 0; p < width * height; p++) {
      if (before[p * 4 + 3] && touchesClear(before, width, height, p) && distance(before, p * 4, options.backdrop) < FRINGE_DISTANCE) data[p * 4 + 3] = 0
    }
  }
  return clearSpecks(new ImageData(data, width, height), options.pixelArt ? 2 : 8)
}

/** Remove soft halos, backdrop fringe and stray specks; the caller keeps the original frames for restore. */
export function cleanEdges(frames: SequenceFrame[], options: EdgeCleanupOptions): SequenceFrame[] {
  return frames.map(frame => frameFrom(frame, cleanImage(pixelsOf(frame.canvas), options)))
}
