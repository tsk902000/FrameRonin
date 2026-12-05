import { createWorkflowNode, runWorkflowOnBlob, type WorkflowNode } from './roninProWorkflow'
import { automaticGrid, pixelGridDefaults } from './workflowPixelGrid'

/** Live optimizer settings for the RoninPro Pixel Engine workbench. */
export interface PixelEngineSettings {
  gridMode: 'auto' | 'manual'
  /** Manual cell size in source pixels (1–16). */
  cellSize: number
  /** Largest cell size the automatic detector may choose. */
  autoMax: number
  quantize: boolean
  /** Palette size (2–512). */
  colors: number
  /** Palette merge distance (1–20). */
  delta: number
  regionMerge: boolean
  /** Adjacent-colour merge distance in RGB units (0–60). */
  regionThreshold: number
  /** Remove the background connected to the top-left pixel before optimizing. */
  matte: boolean
  matteTolerance: number
}

export interface PixelEngineResult {
  /** Optimized image at the source resolution (each cell filled with one colour). */
  optimized: Blob
  /** One pixel per detected cell. */
  cells: Blob
  cellSize: number
  width: number
  height: number
  cellsWide: number
  cellsHigh: number
  colorCount: number
}

export const PIXEL_ENGINE_DEFAULTS: PixelEngineSettings = {
  gridMode: 'auto',
  cellSize: 4,
  autoMax: 16,
  quantize: true,
  colors: 64,
  delta: 2,
  regionMerge: true,
  regionThreshold: 1.3,
  matte: false,
  matteTolerance: 40,
}

export const PIXEL_ENGINE_LIMITS = {
  cellSize: [1, 16],
  autoMax: [2, 64],
  colors: [2, 512],
  delta: [1, 20],
  regionThreshold: [0, 60],
  matteTolerance: [0, 255],
} as const satisfies Record<string, readonly [number, number]>

const MAX_PIXELS = 16_000_000

function clamp(value: number, [min, max]: readonly [number, number]) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min))
}

export function normalizePixelEngineSettings(raw: PixelEngineSettings): PixelEngineSettings {
  const L = PIXEL_ENGINE_LIMITS
  return {
    ...raw,
    cellSize: Math.round(clamp(raw.cellSize, L.cellSize)),
    autoMax: Math.round(clamp(raw.autoMax, L.autoMax)),
    colors: Math.round(clamp(raw.colors, L.colors)),
    delta: Math.round(clamp(raw.delta, L.delta)),
    regionThreshold: clamp(raw.regionThreshold, L.regionThreshold),
    matteTolerance: Math.round(clamp(raw.matteTolerance, L.matteTolerance)),
  }
}

async function decode(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('Pixel Engine: 16 MP input limit')
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png'))
}

function countColors(image: ImageData): number {
  const seen = new Set<string>()
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`)
  }
  return seen.size
}

function gridNode(settings: PixelEngineSettings, cell: number): WorkflowNode {
  const node = createWorkflowNode('resizeHard')
  return {
    ...node,
    params: {
      ...pixelGridDefaults,
      px_gMode: 1,
      px_gSize: cell,
      px_recon: 1,
      px_regEn: settings.regionMerge ? 1 : 0,
      px_regTh: Math.round(settings.regionThreshold * 100),
      px_qEn: settings.quantize ? 1 : 0,
      px_qCol: settings.colors,
      px_qDel: settings.delta,
    },
  }
}

function matteNode(tolerance: number): WorkflowNode {
  const node = createWorkflowNode('matteContiguous')
  return { ...node, params: { tolerance, feather: 0 } }
}

async function upscaleCells(cells: ImageData, cell: number, width: number, height: number): Promise<Blob> {
  const small = document.createElement('canvas')
  small.width = cells.width
  small.height = cells.height
  const smallCtx = small.getContext('2d')
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')
  if (!ctx || !smallCtx) throw new Error('canvas')
  smallCtx.putImageData(cells, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small, 0, 0, cells.width * cell, cells.height * cell)
  return toPng(out)
}

/** Optional contiguous pre-matte → grid detection → cell reconstruction, region merge and palette quantize. */
export async function runPixelEngine(source: Blob, raw: PixelEngineSettings): Promise<PixelEngineResult> {
  const settings = normalizePixelEngineSettings(raw)
  const prepared = settings.matte ? await runWorkflowOnBlob(source, [matteNode(settings.matteTolerance)]) : source
  const image = await decode(prepared)
  const cell = settings.gridMode === 'manual' ? settings.cellSize : automaticGrid(image, settings.autoMax)
  const cellsBlob = await runWorkflowOnBlob(prepared, [gridNode(settings, cell)])
  const cells = await decode(cellsBlob)
  const optimized = await upscaleCells(cells, cell, image.width, image.height)
  return {
    optimized,
    cells: cellsBlob,
    cellSize: cell,
    width: image.width,
    height: image.height,
    cellsWide: cells.width,
    cellsHigh: cells.height,
    colorCount: countColors(cells),
  }
}
