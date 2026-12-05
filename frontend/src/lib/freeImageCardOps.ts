import { asFile, type ImageCard } from './freeImageCanvas'
import { clampParam, type CardNodeSpec } from './freeImageNodes'

/** Pixel-exact card operations: grid split, element extraction, alpha binarization and single blueprint nodes. */

export interface PixelBox { x: number; y: number; w: number; h: number }

export const MAX_SPLIT_PIECES = 100
const MAX_ELEMENTS = 400

function context2d(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas unavailable')
  return ctx
}

function pngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}

export async function cardImageData(card: Pick<ImageCard, 'data' | 'name'>): Promise<ImageData> {
  const bitmap = await createImageBitmap(asFile(card))
  try {
    const ctx = context2d(bitmap.width, bitmap.height)
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally { bitmap.close() }
}

async function pngFromPixels(pixels: ImageData, name: string): Promise<File> {
  const ctx = context2d(pixels.width, pixels.height)
  ctx.putImageData(pixels, 0, 0)
  return new File([await pngBlob(ctx.canvas)], name, { type: 'image/png' })
}

function cropPixels(source: ImageData, box: PixelBox): ImageData {
  const out = new ImageData(box.w, box.h)
  for (let row = 0; row < box.h; row++) {
    const from = ((box.y + row) * source.width + box.x) * 4
    out.data.set(source.data.subarray(from, from + box.w * 4), row * box.w * 4)
  }
  return out
}

export function baseName(card: Pick<ImageCard, 'name'>): string {
  return card.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'card'
}

/** Returns a problem key when a rows × cols split is not allowed, otherwise null. */
export function splitProblem(width: number, height: number, rows: number, cols: number): 'invalid' | null {
  const valid = Number.isInteger(rows) && Number.isInteger(cols) && rows >= 1 && cols >= 1 &&
    rows * cols <= MAX_SPLIT_PIECES && rows <= height && cols <= width
  return valid ? null : 'invalid'
}

export function gridBoxes(width: number, height: number, rows: number, cols: number): PixelBox[] {
  const boxes: PixelBox[] = []
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor(r * height / rows), y1 = Math.floor((r + 1) * height / rows)
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * width / cols), x1 = Math.floor((c + 1) * width / cols)
      boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
    }
  }
  return boxes
}

export async function cropCardBoxes(card: ImageCard, boxes: readonly PixelBox[], label: (index: number) => string): Promise<File[]> {
  const pixels = await cardImageData(card)
  const files: File[] = []
  for (const [index, box] of boxes.entries()) {
    if (box.w < 1 || box.h < 1 || box.x < 0 || box.y < 0 || box.x + box.w > pixels.width || box.y + box.h > pixels.height) throw new Error('Invalid crop box')
    files.push(await pngFromPixels(cropPixels(pixels, box), `${baseName(card)}-${label(index)}.png`))
  }
  return files
}

export function splitCard(card: ImageCard, rows: number, cols: number): Promise<File[]> {
  if (splitProblem(card.width, card.height, rows, cols)) return Promise.reject(new Error('Invalid split grid'))
  return cropCardBoxes(card, gridBoxes(card.width, card.height, rows, cols), index => `r${Math.floor(index / cols) + 1}c${index % cols + 1}`)
}

function labelComponents(data: ImageData, threshold: number): PixelBox[] {
  const { width, height } = data
  const seen = new Uint8Array(width * height)
  const stack = new Int32Array(width * height)
  const boxes: PixelBox[] = []
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || data.data[start * 4 + 3] <= threshold) continue
    let top = 0, minX = width, minY = height, maxX = 0, maxY = 0
    stack[top++] = start
    seen[start] = 1
    while (top) {
      const index = stack[--top], x = index % width, y = (index - x) / width
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, next = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[next] || data.data[next * 4 + 3] <= threshold) continue
        seen[next] = 1
        stack[top++] = next
      }
    }
    boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 })
    if (boxes.length > MAX_ELEMENTS * 8) throw new Error('Too many separate elements')
  }
  return boxes
}

function near(a: PixelBox, b: PixelBox, gap: number): boolean {
  return a.x <= b.x + b.w + gap && b.x <= a.x + a.w + gap && a.y <= b.y + b.h + gap && b.y <= a.y + a.h + gap
}

function union(a: PixelBox, b: PixelBox): PixelBox {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

/** Bounding boxes of opaque islands separated by transparent gaps; specks below `minArea` are dropped. */
export function findElementBoxes(data: ImageData, options: { threshold?: number; gap?: number; minArea?: number } = {}): PixelBox[] {
  const { threshold = 0, gap = 1, minArea = 4 } = options
  let boxes = labelComponents(data, threshold)
  let merged = true
  while (merged) {
    merged = false
    const next: PixelBox[] = []
    for (const box of boxes) {
      const hit = next.findIndex(other => near(other, box, gap))
      if (hit >= 0) { next[hit] = union(next[hit], box); merged = true } else next.push(box)
    }
    boxes = next
  }
  const result = boxes.filter(box => box.w * box.h >= minArea).sort((a, b) => a.y - b.y || a.x - b.x)
  if (result.length > MAX_ELEMENTS) throw new Error('Too many separate elements')
  return result
}

/** Alpha below the threshold becomes 0, everything else 255; colour channels are kept. */
export function binarizeAlpha(source: ImageData, threshold: number): ImageData {
  const out = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = out.data[i] < threshold || out.data[i] === 0 ? 0 : 255
  return out
}

export async function alphaBinarizeCard(card: ImageCard, threshold: number): Promise<File> {
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 255) throw new Error('Invalid alpha threshold')
  return pngFromPixels(binarizeAlpha(await cardImageData(card), threshold), `${baseName(card)}-alpha${threshold}.png`)
}

/** Runs one blueprint node with clamped parameters and returns its output file. */
export async function runCardNode(card: ImageCard, spec: CardNodeSpec, values: Readonly<Record<string, number>>): Promise<File> {
  const { buildDefaultRearrangeGrid, createWorkflowNode, runWorkflowOnBlob } = await import('./roninProWorkflow')
  const node = createWorkflowNode(spec.type)
  const params = { ...node.params }
  for (const param of spec.params) params[param.key] = clampParam(param, values[param.key] ?? params[param.key] ?? param.min)
  const configured = spec.type === 'customGridRearrange'
    ? { ...node, params, rearrangeGrid: buildDefaultRearrangeGrid(params.outRows, params.outCols, params.splitCols, params.splitRows) }
    : { ...node, params }
  const blob = await runWorkflowOnBlob(asFile(card), [configured])
  const extension = blob.type === 'image/jpeg' ? 'jpg' : 'png'
  return new File([blob], `${baseName(card)}-${spec.type}.${extension}`, { type: blob.type || 'image/png' })
}
