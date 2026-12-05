import type { WorkflowNode, WorkflowNodeType } from './roninProWorkflow'
import { postProcessDoubleBackgroundMatte } from './doubleBackgroundMatte'

type Point = { x: number; y: number }
type Contour = { operation: 'add' | 'subtract'; points: Point[] }
type Selection = { referenceWidth: number; referenceHeight: number; contours?: Contour[]; maskPngDataUrl?: string }
export interface AdvancedFields {
  seedPoints?: Point[]
  copyOffsets?: Point[]
  complexSelection?: Selection
}

function points(value: unknown, limit: number): Point[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error('Invalid workflow point list')
  return value.map(point => {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error('Invalid workflow coordinates')
    return { x: Math.round(point.x), y: Math.round(point.y) }
  })
}

const binary = [0, 1] as const
const coordinate = [-2147483648, 2147483647] as const
const advancedRanges: Record<string, readonly [number, number]> = {
  resize256: binary, preCutOnly: binary, edgeProtectionEnabled: binary, restoreOldImage: binary,
  yituProPostprocess: binary, restoreOldImage2: binary, additionalEdgeCleanup: binary,
  normalizeFrames64: binary, autoTone: binary, connectivity: [4, 8], tolerance: [4, 72],
  adaptation: [0, 100], edgeStrength: [0, 3], edgeDepth: [1, 3], edgeColorDistance: [0, 160],
  edgeProtection: [0, 3], interiorSize: [0, 100], speckSize: [0, 12], cleanup: [0, 3],
  seedX: coordinate, seedY: coordinate, targetR: [0, 255], targetG: [0, 255], targetB: [0, 255],
  regionOffsetX: coordinate, regionOffsetY: coordinate, clearTargetFirst: binary,
  expiresAtMs: [0, Number.MAX_SAFE_INTEGER], copyOutCount: [2, 16],
}

export function advancedRange(type: WorkflowNodeType, key: string): readonly [number, number] {
  if (type === 'conditionalSuperEraser' && key === 'tolerance') return [0, 442]
  return advancedRanges[key] ?? coordinate
}

export function parseAdvancedFields(type: WorkflowNodeType, rec: Record<string, unknown>, p: Record<string, number>): AdvancedFields {
  const fields: AdvancedFields = {}
  if (!['perfectMatte', 'conditionalSuperEraser', 'complexRegionCopy', 'timeGate', 'copyBranch'].includes(type)) return fields
  for (const key of Object.keys(p)) {
    const [low, high] = advancedRange(type, key)
    p[key] = Math.max(low, Math.min(high, Math.round(p[key])))
  }
  if (type === 'perfectMatte') p.connectivity = p.connectivity < 6 ? 4 : 8
  if (type === 'conditionalSuperEraser' && rec.seedPoints !== undefined) {
    fields.seedPoints = points(rec.seedPoints, 32)
    const first = fields.seedPoints[0]
    if (first) Object.assign(p, { seedX: first.x, seedY: first.y })
  }
  if (type !== 'complexRegionCopy') return fields
  if (rec.copyOffsets !== undefined) {
    fields.copyOffsets = points(rec.copyOffsets, 32)
    const first = fields.copyOffsets[0]
    if (first) Object.assign(p, { regionOffsetX: first.x, regionOffsetY: first.y })
  }
  if (rec.complexSelection === undefined) return fields
  const selection = rec.complexSelection as Selection
  if (!selection || !Number.isSafeInteger(selection.referenceWidth) || selection.referenceWidth < 1 ||
      !Number.isSafeInteger(selection.referenceHeight) || selection.referenceHeight < 1) throw new Error('Invalid selection size')
  const clean: Selection = { referenceWidth: selection.referenceWidth, referenceHeight: selection.referenceHeight }
  if (selection.maskPngDataUrl !== undefined) {
    if (typeof selection.maskPngDataUrl !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(selection.maskPngDataUrl)) throw new Error('Invalid selection mask')
    clean.maskPngDataUrl = selection.maskPngDataUrl
  }
  if (selection.contours !== undefined) {
    if (!Array.isArray(selection.contours)) throw new Error('Invalid selection contours')
    clean.contours = selection.contours.map(contour => {
      if (!contour || !['add', 'subtract'].includes(contour.operation)) throw new Error('Invalid contour operation')
      const polygon = points(contour.points, Number.MAX_SAFE_INTEGER)
      if (polygon.length < 3) throw new Error('A contour needs three points')
      return { operation: contour.operation, points: polygon }
    })
  }
  fields.complexSelection = clean
  return fields
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function floodErase(image: ImageData, seeds: Point[], target: number[], tolerance: number, diagonal = false) {
  const { width, height, data } = image
  const queue = new Int32Array(width * height)
  const limit = tolerance * tolerance
  const matches = (i: number, color: number[]) => (data[i] - color[0]) ** 2 + (data[i+1] - color[1]) ** 2 + (data[i+2] - color[2]) ** 2 <= limit
  for (const seed of seeds) {
    if (seed.x < 0 || seed.x >= width || seed.y < 0 || seed.y >= height) continue
    const start = seed.y * width + seed.x
    if (!data[start * 4 + 3] || !matches(start * 4, target)) continue
    const color = Array.from(data.subarray(start * 4, start * 4 + 3))
    let head = 0, tail = 0
    function add(pixel: number) {
      const i = pixel * 4
      if (!data[i + 3] || !matches(i, color)) return
      data[i + 3] = 0
      queue[tail++] = pixel
    }
    add(start)
    while (head < tail) {
      const pixel = queue[head++], x = pixel % width
      if (x) add(pixel - 1)
      if (x + 1 < width) add(pixel + 1)
      for (const row of [pixel - width, pixel + width]) {
        if (row < 0 || row >= width * height) continue
        add(row)
        if (diagonal && x) add(row - 1)
        if (diagonal && x + 1 < width) add(row + 1)
      }
    }
  }
}

async function copySelection(canvas: HTMLCanvasElement, node: WorkflowNode) {
  const s = node.complexSelection
  if (!s || s.referenceWidth !== canvas.width || s.referenceHeight !== canvas.height) throw new Error('Selection dimensions must match the input image')
  const mask = canvasOf(canvas.width, canvas.height)
  const m = mask.getContext('2d')!
  if (s.maskPngDataUrl) {
    const bytes = Uint8Array.from(atob(s.maskPngDataUrl.split(',')[1]), char => char.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    try {
      if (image.width !== mask.width || image.height !== mask.height) throw new Error('Selection mask dimensions must match')
      m.drawImage(image, 0, 0)
    } finally { image.close() }
  } else {
    if (!s.contours?.length) throw new Error('Selection mask or contours required')
    for (const contour of s.contours) {
      m.globalCompositeOperation = contour.operation === 'subtract' ? 'destination-out' : 'source-over'
      m.beginPath()
      contour.points.forEach(({ x, y }, i) => i ? m.lineTo(x, y) : m.moveTo(x, y))
      m.closePath()
      m.fill()
    }
  }
  const source = canvasOf(canvas.width, canvas.height)
  const sourceCtx = source.getContext('2d')!
  sourceCtx.drawImage(canvas, 0, 0)
  sourceCtx.globalCompositeOperation = 'destination-in'
  sourceCtx.drawImage(mask, 0, 0)
  const dest = canvas.getContext('2d')!
  const offsets = node.copyOffsets?.length ? node.copyOffsets : [{ x: node.params.regionOffsetX, y: node.params.regionOffsetY }]
  for (const { x, y } of offsets) {
    if (node.params.clearTargetFirst) {
      dest.globalCompositeOperation = 'destination-out'
      dest.drawImage(mask, x, y)
    }
    dest.globalCompositeOperation = 'source-over'
    dest.drawImage(source, x, y)
  }
}

function resizeToFit(canvas: HTMLCanvasElement, side: number) {
  const scale = side / Math.max(canvas.width, canvas.height)
  const resized = canvasOf(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)))
  const ctx = resized.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(canvas, 0, 0, resized.width, resized.height)
  return resized
}

// Small enclosed background patches and isolated foreground pixels need opposite treatment.
function clearSmallComponents(image: ImageData, maxArea: number, matches: (i: number) => boolean) {
  if (maxArea <= 0) return
  const { width, height, data } = image
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(visited.length)
  for (let seed = 0; seed < visited.length; seed++) {
    if (visited[seed] || !matches(seed * 4)) continue
    let tail = 1
    queue[0] = seed
    visited[seed] = 1
    const visit = (pixel: number) => {
      if (visited[pixel] || !matches(pixel * 4)) return
      visited[pixel] = 1
      queue[tail++] = pixel
    }
    for (let head = 0; head < tail; head++) {
      const pixel = queue[head], x = pixel % width
      if (x) visit(pixel - 1)
      if (x + 1 < width) visit(pixel + 1)
      if (pixel >= width) visit(pixel - width)
      if (pixel + width < visited.length) visit(pixel + width)
    }
    if (tail <= maxArea) for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0
  }
}

function cleanMatteEdges(image: ImageData, background: number[], p: Record<string, number>) {
  const { width, height, data } = image
  const limit = p.edgeColorDistance * (1 - (p.edgeProtectionEnabled ? p.edgeProtection : 0) / 5)
  for (let pass = 0; pass < p.edgeDepth; pass++) {
    const original = new Uint8ClampedArray(data)
    for (let i = 0; i < data.length; i += 4) {
      if (!original[i + 3]) continue
      const pixel = i / 4, x = pixel % width
      const hasClearNeighbor = (x > 0 && !original[i - 1]) || (x < width - 1 && !original[i + 7]) ||
        (pixel >= width && !original[i - width * 4 + 3]) || (pixel < width * (height - 1) && !original[i + width * 4 + 3])
      if (!hasClearNeighbor) continue
      const distance = Math.hypot(...background.map((c, k) => original[i+k] - c))
      if (distance >= limit || !limit) continue
      const alpha = Math.max(0, 1 - (1 - distance / limit) * (p.edgeStrength + p.cleanup) / 3)
      data[i + 3] = original[i + 3] * alpha
      if (!p.restoreOldImage && alpha > 0) for (let c = 0; c < 3; c++) {
        data[i + c] = (original[i + c] - (1 - alpha) * background[c]) / alpha
      }
    }
  }
}

function perfectMatte(canvas: HTMLCanvasElement, p: Record<string, number>) {
  if (p.resize256) canvas = resizeToFit(canvas, 256)
  const ctx = canvas.getContext('2d')!
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const seeds: Point[] = []
  for (let x = 0; x < image.width; x++) seeds.push({ x, y: 0 }, { x, y: image.height - 1 })
  for (let y = 1; y < image.height - 1; y++) seeds.push({ x: 0, y }, { x: image.width - 1, y })
  const data = image.data
  let target = Array.from(data.subarray(0, 3))
  if (p.autoTone && data[3]) {
    // A median border sample resists small foreground objects touching a corner.
    const offsets = seeds.map(({ x, y }) => (y * image.width + x) * 4).filter(i => data[i + 3])
    target = target.map((_, c) => offsets.map(i => data[i + c]).sort((a,b) => a-b)[Math.floor(offsets.length / 2)])
  }
  const distances = seeds.map(({ x, y }) => {
    const i = (y * image.width + x) * 4
    return Math.hypot(...target.map((v, c) => v - data[i + c]))
  }).sort((a,b) => a-b)
  const tolerance = p.tolerance + Math.min(48, distances[Math.floor(distances.length * 0.75)]) * p.adaptation / 100
  const opaqueCorner = !!data[3]
  if (opaqueCorner) {
    floodErase(image, seeds, target, tolerance, p.connectivity === 8)
    if (!p.preCutOnly) {
      clearSmallComponents(image, p.interiorSize, i => !!data[i + 3] && Math.hypot(...target.map((v,c) => v-data[i+c])) <= tolerance)
      cleanMatteEdges(image, target, p)
      clearSmallComponents(image, p.speckSize, i => !!data[i + 3])
    }
  }
  ctx.putImageData(image, 0, 0)
  if (p.yituProPostprocess) {
    if (p.additionalEdgeCleanup && opaqueCorner) {
      cleanMatteEdges(image, target, p)
      ctx.putImageData(image, 0, 0)
    }
    const repaired = postProcessDoubleBackgroundMatte(canvas)
    if (p.restoreOldImage2) {
      const restored = repaired.getContext('2d')!
      restored.globalCompositeOperation = 'source-atop'
      restored.drawImage(canvas, 0, 0)
      restored.globalCompositeOperation = 'source-over'
    }
    canvas = repaired
    if (p.normalizeFrames64) canvas = resizeToFit(canvas, 64)
  }
  return canvas
}

export async function runAdvancedImageNode(blob: Blob, node: WorkflowNode): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  let canvas = canvasOf(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')!
  try { ctx.drawImage(bitmap, 0, 0) } finally { bitmap.close() }
  const p = node.params
  if (node.type === 'complexRegionCopy') await copySelection(canvas, node)
  else if (node.type === 'conditionalSuperEraser') {
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    floodErase(image, node.seedPoints?.length ? node.seedPoints : [{ x: p.seedX, y: p.seedY }],
      [p.targetR, p.targetG, p.targetB], Math.max(0, Math.min(442, p.tolerance)))
    ctx.putImageData(image, 0, 0)
  } else canvas = perfectMatte(canvas, p)
  return new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG encoding failed')), 'image/png'))
}
