/** Splits Quick Reskin sources into agent-sized pages and rebuilds each source from the rendered pages. */
import type { ReskinSource } from './reskin'
import { bigPixelBlock, HD_PAGE_OUTPUT_HEIGHT, OUTPUT_PIXEL_LIMIT, OUTPUT_SIDE_LIMIT, SOURCE_OUTPUT_PIXEL_LIMIT, SOURCE_OUTPUT_SIDE_LIMIT, type RenderPlan } from './reskinOptions'
import { rasterDimensions } from './rasterDimensions'
import { downsampleModeCrisp } from './pixelScale'
import { reduceCells } from './workflowPixelGrid'

const MAX_RESULT_BYTES = 64 * 1024 * 1024
const ASPECT_TOLERANCE = 0.02

/** Consecutive rows [rowStart, rowEnd) of one source placed on a page. */
export interface PageSegment {
  source: number
  rowStart: number
  rowEnd: number
}

export interface ReskinPage {
  segments: PageSegment[]
  /** Source-pixel size of the packed page. */
  width: number
  height: number
  /** Output size after the render factor (before big-pixel blocks). */
  outWidth: number
  outHeight: number
  /** Generated pixels per output pixel; the agent is asked for outWidth × block by outHeight × block. */
  block: number
}

export function outputCell(source: Pick<ReskinSource, 'width' | 'height'>, factor: number): { width: number; height: number } {
  return { width: Math.max(1, Math.round(source.width * factor)), height: Math.max(1, Math.round(source.height * factor)) }
}

export function requestedSize(page: ReskinPage): { width: number; height: number } {
  return { width: page.outWidth * page.block, height: page.outHeight * page.block }
}

function groupRows(sources: readonly ReskinSource[], factor: number, paged: boolean): PageSegment[][] {
  const pages: PageSegment[][] = []
  let current: PageSegment[] = []
  let used = 0
  sources.forEach((source, index) => {
    const rowHeight = outputCell(source, factor).height
    for (let row = 0; row < source.rows; row++) {
      if (paged && used > 0 && used + rowHeight > HD_PAGE_OUTPUT_HEIGHT) {
        pages.push(current)
        current = []
        used = 0
      }
      const last = current.at(-1)
      current = last && last.source === index && last.rowEnd === row
        ? [...current.slice(0, -1), { ...last, rowEnd: row + 1 }]
        : [...current, { source: index, rowStart: row, rowEnd: row + 1 }]
      used += rowHeight
    }
  })
  return current.length ? [...pages, current] : pages
}

function measure(sources: readonly ReskinSource[], segments: PageSegment[], plan: RenderPlan): ReskinPage {
  let width = 0, height = 0, outWidth = 0, outHeight = 0
  for (const segment of segments) {
    const source = sources[segment.source]
    const out = outputCell(source, plan.factor)
    const rows = segment.rowEnd - segment.rowStart
    width = Math.max(width, source.width * source.columns)
    height += source.height * rows
    outWidth = Math.max(outWidth, out.width * source.columns)
    outHeight += out.height * rows
  }
  const block = plan.bigPixel ? bigPixelBlock(outWidth, outHeight) : 1
  const page = { segments, width, height, outWidth, outHeight, block }
  const asked = requestedSize(page)
  if ((plan.smooth || plan.bigPixel) && (Math.max(asked.width, asked.height) > OUTPUT_SIDE_LIMIT || asked.width * asked.height > OUTPUT_PIXEL_LIMIT)) {
    throw new Error(`Output page ${asked.width} × ${asked.height} px exceeds the per-page limit of ${OUTPUT_SIDE_LIMIT} px / 16 MP. Choose a smaller scale.`)
  }
  return page
}

/** Pages bound each request, not the per-source sheet rebuilt from them; check that before anything is submitted. */
function checkSourceSheets(sources: readonly ReskinSource[], factor: number): void {
  for (const source of sources) {
    const cell = outputCell(source, factor)
    const width = cell.width * source.columns, height = cell.height * source.rows
    if (Math.max(width, height) > SOURCE_OUTPUT_SIDE_LIMIT || width * height > SOURCE_OUTPUT_PIXEL_LIMIT) {
      throw new Error(`Output sheet for ${source.file.name} would be ${width} × ${height} px, over the per-source limit of ` +
        `${SOURCE_OUTPUT_SIDE_LIMIT} px / 32 MP. Choose a smaller scale or split the source into fewer frames.`)
    }
  }
}

/** Pixel reskins render everything on one page; HD modes split rows into pages of at most ~1K output pixels. */
export function planPages(sources: readonly ReskinSource[], plan: RenderPlan): ReskinPage[] {
  if (!sources.length) return []
  checkSourceSheets(sources, plan.factor)
  return groupRows(sources, plan.factor, plan.smooth).map(segments => measure(sources, segments, plan))
}

export function coversAllRows(page: ReskinPage, sources: readonly ReskinSource[]): boolean {
  return page.segments.length === sources.length &&
    page.segments.every((segment, i) => segment.source === i && segment.rowStart === 0 && segment.rowEnd === sources[i].rows)
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function pngFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise<File>((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new Error('PNG'))))
}

/** Pack the rows of one page into a motion reference (source pixels, rows stacked top to bottom). */
export async function packPage(sources: readonly ReskinSource[], page: ReskinPage, index: number): Promise<File> {
  const canvas = canvasOf(page.width, page.height)
  const ctx = canvas.getContext('2d')!
  let top = 0
  for (const segment of page.segments) {
    const source = sources[segment.source]
    const rows = segment.rowEnd - segment.rowStart
    const bitmap = await createImageBitmap(source.sheet)
    try {
      ctx.drawImage(bitmap, 0, segment.rowStart * source.height, source.columns * source.width, rows * source.height,
        0, top, source.columns * source.width, rows * source.height)
    } finally { bitmap.close() }
    top += rows * source.height
  }
  return pngFile(canvas, `source-page-${index + 1}.png`)
}

function checkProportions(size: { width: number; height: number }, page: ReskinPage, exact: boolean) {
  const { width, height } = requestedSize(page)
  const matches = exact ? size.width * height === size.height * width
    : Math.abs(size.width / size.height - width / height) <= ASPECT_TOLERANCE * (width / height)
  if (!matches) throw new Error(`Aspect ratio: ${size.width} × ${size.height} px (expected proportions of ${width} × ${height} px)`)
}

/** Snap a big-pixel render to its logical grid: one majority colour per block, binary alpha. */
function snapBigPixels(bitmap: ImageBitmap, page: ReskinPage): HTMLCanvasElement {
  const large = canvasOf(page.outWidth * page.block, page.outHeight * page.block)
  const ctx = large.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(bitmap, 0, 0, large.width, large.height)
  const cells = reduceCells(ctx.getImageData(0, 0, large.width, large.height), page.block)
  for (let i = 3; i < cells.data.length; i += 4) cells.data[i] = cells.data[i] >= 128 ? 255 : 0
  const out = canvasOf(page.outWidth, page.outHeight)
  out.getContext('2d')!.putImageData(cells, 0, 0)
  return out
}

/** Decode one generated page and resample it to the page's output size. */
export async function renderPage(file: File, page: ReskinPage, plan: RenderPlan): Promise<{ canvas: HTMLCanvasElement; generated: { width: number; height: number } }> {
  if (file.size > MAX_RESULT_BYTES) throw new Error('64 MiB')
  const size = rasterDimensions(await file.arrayBuffer(), file.type)
  checkProportions(size, page, plan.exactAspect)
  if (size.width > 16384 || size.height > 16384 || size.width * size.height > 32_000_000) throw new Error('16384 px / 32 MP')
  const bitmap = await createImageBitmap(file)
  try {
    if (plan.bigPixel) return { canvas: snapBigPixels(bitmap, page), generated: size }
    const canvas = canvasOf(page.outWidth, page.outHeight)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const largeDownscale = !plan.smooth && (size.width >= page.outWidth * 1.5 || size.height >= page.outHeight * 1.5)
    if (largeDownscale) {
      // Crisp majority-mode downscaler: zero bilinear blur, preserves 1px eyes & dark outlines!
      const src = canvasOf(size.width, size.height)
      const sctx = src.getContext('2d', { willReadFrequently: true })!
      sctx.drawImage(bitmap, 0, 0)
      const srcData = sctx.getImageData(0, 0, size.width, size.height).data
      const opaqueBg = srcData[3]! >= 240 ? { r: srcData[0]!, g: srcData[1]!, b: srcData[2]! } : undefined
      const crisp = downsampleModeCrisp(srcData, size.width, 0, 0, size.width, size.height, canvas.width, canvas.height, opaqueBg)
      ctx.putImageData(crisp, 0, 0)
      return { canvas, generated: size }
    }
    ctx.imageSmoothingEnabled = plan.smooth
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return { canvas, generated: size }
  } finally { bitmap.close() }
}

/** Blank per-source output sheets at the render factor. */
export function outputSheets(sources: readonly ReskinSource[], factor: number): HTMLCanvasElement[] {
  return sources.map(source => {
    const cell = outputCell(source, factor)
    return canvasOf(cell.width * source.columns, cell.height * source.rows)
  })
}

/** Copy each segment of a rendered page into its source's output sheet. */
export function placePage(rendered: HTMLCanvasElement, page: ReskinPage, sources: readonly ReskinSource[], sheets: HTMLCanvasElement[], factor: number): void {
  let top = 0
  for (const segment of page.segments) {
    const source = sources[segment.source]
    const cell = outputCell(source, factor)
    const rows = segment.rowEnd - segment.rowStart
    const ctx = sheets[segment.source].getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(rendered, 0, top, cell.width * source.columns, cell.height * rows,
      0, segment.rowStart * cell.height, cell.width * source.columns, cell.height * rows)
    top += cell.height * rows
  }
}
