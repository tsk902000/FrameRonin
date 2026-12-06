import { HIGH_PIXEL_HEIGHT, LOGICAL_CANVAS, SINGLE_CANVAS, type StarterTemplate } from './starterTemplates'
import {
  alphaBounds, canvasBlob, context2d, cropCanvas, cutoutBackdrop, hasTransparency, loadCanvas, newCanvas, scaleCanvas,
  type PixelRect,
} from './spriteCanvas'
import { automaticGrid, reduceCells } from './workflowPixelGrid'

export type FitMode = 'fixed-height' | 'trimmed' | 'classic'

/** One processed result of a draw: a single sprite, a sheet piece or one of the high-pixel versions. */
export interface StarterPiece {
  canvas: HTMLCanvasElement
  label?: 'adaptive' | 'tall'
}

function visible(canvas: HTMLCanvasElement): PixelRect {
  const bounds = alphaBounds(canvas)
  if (!bounds) throw new Error('The character image is empty.')
  return bounds
}

/** Square canvas of the target height, trimmed sprite of that height, or the untouched source size. */
export function fitCharacter(canvas: HTMLCanvasElement, height: number, mode: FitMode): HTMLCanvasElement {
  visible(canvas)
  if (mode === 'classic') return canvas
  if (mode === 'trimmed') return trimToHeight(canvas, height)
  const scale = height / Math.max(canvas.width, canvas.height)
  const width = Math.max(1, Math.round(canvas.width * scale))
  const tall = Math.max(1, Math.round(canvas.height * scale))
  const out = newCanvas(height, height)
  const context = context2d(out)
  context.imageSmoothingEnabled = false
  context.drawImage(canvas, Math.floor((height - width) / 2), Math.floor((height - tall) / 2), width, tall)
  if (!alphaBounds(out)) throw new Error('The character vanished at this resolution.')
  return out
}

/** Crops to the visible character and scales it to exactly the given height. */
export function trimToHeight(canvas: HTMLCanvasElement, height: number): HTMLCanvasElement {
  const bounds = visible(canvas)
  const width = Math.max(1, Math.round(bounds.width * height / bounds.height))
  if (width > 4096) throw new Error('The cropped character is too wide to export.')
  return scaleCanvas(cropCanvas(canvas, bounds), width, height)
}

/** Keeps the whole composition, background included, scaled so the canvas is the given height. */
export function fitSourceHeight(canvas: HTMLCanvasElement, height: number): HTMLCanvasElement {
  const width = Math.max(1, Math.round(canvas.width * height / canvas.height))
  if (width > 4096) throw new Error('The image is too wide to export.')
  return scaleCanvas(canvas, width, height)
}

/** Reduces a generated sheet to its logical canvas (256 px by default), using the majority colour of each source block. */
export function normalizeSheet(canvas: HTMLCanvasElement, logical: number = LOGICAL_CANVAS): HTMLCanvasElement {
  const longest = Math.max(canvas.width, canvas.height)
  if (longest <= logical) return canvas
  const block = longest / logical
  if (Number.isInteger(block)) {
    const reduced = reduceCells(context2d(canvas).getImageData(0, 0, canvas.width, canvas.height), block)
    return imageCanvas(reduced)
  }
  return scaleCanvas(canvas, canvas.width / block, canvas.height / block)
}

function labelComponents(data: Uint8ClampedArray, width: number, height: number): PixelRect[] {
  const labels = new Int32Array(width * height).fill(-1)
  const queue = new Int32Array(width * height)
  const boxes: PixelRect[] = []
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] >= 0 || !data[start * 4 + 3]) continue
    let left = width, top = height, right = 0, bottom = 0, read = 0, write = 0
    labels[start] = boxes.length
    queue[write++] = start
    while (read < write) {
      const index = queue[read++]
      const x = index % width, y = (index - x) / width
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const next = ny * width + nx
        if (labels[next] < 0 && data[next * 4 + 3]) { labels[next] = boxes.length; queue[write++] = next }
      }
    }
    boxes.push({ x: left, y: top, width: right - left + 1, height: bottom - top + 1 })
  }
  return boxes
}

function near(a: PixelRect, b: PixelRect, gap: number): boolean {
  return a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap && a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap
}

function union(a: PixelRect, b: PixelRect): PixelRect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

/** Merges boxes closer than the gap, so a detached weapon or hat stays with its character. */
function mergeBoxes(boxes: PixelRect[], gap: number): PixelRect[] {
  let merged = [...boxes]
  let changed = true
  while (changed) {
    changed = false
    const next: PixelRect[] = []
    for (const box of merged) {
      const index = next.findIndex(other => near(other, box, gap))
      if (index < 0) next.push(box)
      else { next[index] = union(next[index], box); changed = true }
    }
    merged = next
  }
  return merged
}

/** Orders pieces in reading order: rows by vertical overlap, then left to right. */
function readingOrder(boxes: PixelRect[]): PixelRect[] {
  const rows: PixelRect[][] = []
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) {
    const row = rows.find(entry => entry.some(other => box.y < other.y + other.height && other.y < box.y + box.height))
    if (row) row.push(box)
    else rows.push([box])
  }
  return rows.flatMap(row => row.sort((a, b) => a.x - b.x))
}

/** Splits a transparent sheet into its separate characters, dropping specks below the minimum area. */
export function splitCharacters(canvas: HTMLCanvasElement, gap = 2, minArea = 12): PixelRect[] {
  const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  const boxes = mergeBoxes(labelComponents(data, canvas.width, canvas.height), gap).filter(box => box.width * box.height >= minArea)
  return readingOrder(boxes)
}

function imageCanvas(image: ImageData): HTMLCanvasElement {
  const out = newCanvas(image.width, image.height)
  context2d(out).putImageData(image, 0, 0)
  return out
}

/** Detects the art-pixel grid of an upscaled sprite and reduces it to one pixel per cell, trimmed. */
export function adaptivePixelGrid(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const image = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
  const reduced = imageCanvas(reduceCells(image, automaticGrid(image, 16)))
  return cropCanvas(reduced, visible(reduced))
}

/** Turns one generated image into the template's outputs. */
export function processStarterImage(raw: HTMLCanvasElement, template: StarterTemplate, height: number, sampleHeight?: number): StarterPiece[] {
  if (template.id === 'source-height') return [{ canvas: fitSourceHeight(raw, height) }]
  if (template.id === 'single-128') {
    // Back to the 128 px logical canvas first, then trimmed to the character and its gear.
    const cut = cutoutBackdrop(normalizeSheet(raw, SINGLE_CANVAS))
    return [{ canvas: cropCanvas(cut, visible(cut)) }]
  }
  if (template.kind === 'sheet') {
    const sheet = cutoutBackdrop(normalizeSheet(raw))
    const pieces = splitCharacters(sheet).map(rect => ({ canvas: cropCanvas(sheet, rect) }))
    if (!pieces.length) throw new Error('No characters were found on the sheet.')
    return pieces
  }
  const cut = cutoutBackdrop(raw)
  if (template.kind === 'dual') {
    return [{ canvas: adaptivePixelGrid(cut), label: 'adaptive' }, { canvas: trimToHeight(cut, HIGH_PIXEL_HEIGHT), label: 'tall' }]
  }
  if (template.id === 'custom-height') return [{ canvas: trimToHeight(cut, sampleHeight ?? height) }]
  const mode: FitMode = template.id === 'trimmed' ? 'trimmed' : template.id === 'classic' ? 'classic' : 'fixed-height'
  return [{ canvas: fitCharacter(cut, height, mode) }]
}

function borderColor(data: Uint8ClampedArray, width: number, height: number): [number, number, number] {
  const counts = new Map<number, number>()
  const add = (index: number) => {
    const key = (data[index * 4] << 16) | (data[index * 4 + 1] << 8) | data[index * 4 + 2]
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1) }
  const key = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  return [(key >> 16) & 255, (key >> 8) & 255, key & 255]
}

function floodRegion(start: number, width: number, height: number, inside: (index: number) => boolean, seen: Uint8Array, queue: Int32Array): number {
  let read = 0, write = 0
  seen[start] = 1
  queue[write++] = start
  while (read < write) {
    const index = queue[read++]
    const x = index % width
    const visit = (next: number) => { if (!seen[next] && inside(next)) { seen[next] = 1; queue[write++] = next } }
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index < (height - 1) * width) visit(index + width)
  }
  return write
}

/** The original already has transparency, so there is no opaque background version to repair from. */
export class NoBackgroundVersionError extends Error {
  constructor() {
    super('The original already has transparency, so there is no background version to repair from.')
  }
}

/**
 * Re-cuts the transparent sprite from the opaque original: removes the backdrop reachable from the border and
 * larger background pockets enclosed by the outline, but keeps small light details such as eye whites.
 */
export function repairCutout(raw: HTMLCanvasElement, tolerance = 40): HTMLCanvasElement {
  if (hasTransparency(raw)) throw new NoBackgroundVersionError()
  const { width, height } = raw
  const out = newCanvas(width, height)
  const context = context2d(out)
  context.drawImage(raw, 0, 0)
  const pixels = context.getImageData(0, 0, width, height)
  const data = pixels.data
  const color = borderColor(data, width, height)
  const distance = (index: number) => (data[index * 4] - color[0]) ** 2 + (data[index * 4 + 1] - color[1]) ** 2 + (data[index * 4 + 2] - color[2]) ** 2
  const loose = (index: number) => distance(index) <= tolerance ** 2
  const seen = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  const clear = (count: number) => { for (let i = 0; i < count; i++) data[queue[i] * 4 + 3] = 0 }
  const border = [...Array(width).keys()].flatMap(x => [x, (height - 1) * width + x]).concat([...Array(height).keys()].flatMap(y => [y * width, y * width + width - 1]))
  for (const start of border) if (!seen[start] && loose(start)) clear(floodRegion(start, width, height, loose, seen, queue))
  const pocket = Math.max(16, Math.round(width * height * 0.0015))
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !loose(start)) continue
    const count = floodRegion(start, width, height, loose, seen, queue)
    let exact = 0
    for (let i = 0; i < count; i++) if (distance(queue[i]) <= 12 ** 2) exact++
    if (count >= pocket && exact / count >= 0.95) clear(count)
  }
  context.putImageData(pixels, 0, 0)
  return out
}

/** Shrinks a reference until its PNG fits the byte budget, keeping the original when it already fits. */
export async function compressReference(file: File, maxBytes = 300 * 1024): Promise<File> {
  if (file.size <= maxBytes) return file
  let canvas = await loadCanvas(file, 30 * 1024 * 1024, 40_000_000)
  for (let attempt = 0; attempt < 12; attempt++) {
    canvas = scaleCanvas(canvas, canvas.width * 0.8, canvas.height * 0.8, true)
    if (Math.min(canvas.width, canvas.height) < 32) break
    const blob = await canvasBlob(canvas)
    if (blob.size <= maxBytes) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' })
  }
  throw new Error('The reference could not be compressed below 300 KB. Choose a smaller image.')
}

/** Measures the visible height of a size sample after removing a flat backdrop. */
export async function measureSample(file: File): Promise<number> {
  const canvas = await loadCanvas(file, 4 * 1024 * 1024, 2048 * 2048)
  return visible(cutoutBackdrop(canvas)).height
}
