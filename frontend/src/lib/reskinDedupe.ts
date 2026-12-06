/** Quick Reskin: send repeated or mirrored frames blank, then rebuild them from the generated frame they repeat. */
import { dedupeContext, drawFrame, FrameDedupeError, findFrameRepeats, readFramePixels, type FramePixels } from './frameDedupe'
import type { ReskinSource } from './reskin'
import { outputCell } from './reskinPages'

/** One frame of one source (0-based). */
export interface ReskinFrameRef {
  source: number
  frame: number
}

/** `target` is rebuilt from the generated `from` frame, flipped left-right when `mirrored`. */
export interface ReskinRepeat {
  target: ReskinFrameRef
  from: ReskinFrameRef
  mirrored: boolean
}

export interface ReskinDedupePlan {
  repeats: ReskinRepeat[]
  /** Sheet to send for each source: repeated cells cleared, or the original sheet when nothing repeats. */
  sheets: File[]
}

interface SheetPixels {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
}

function cellOrigin(columns: number, frame: number, width: number, height: number): { x: number; y: number } {
  return { x: (frame % columns) * width, y: Math.floor(frame / columns) * height }
}

function failure(stage: 'detect' | 'rebuild', cause: unknown): FrameDedupeError {
  return cause instanceof FrameDedupeError ? cause : new FrameDedupeError(stage, cause instanceof Error ? cause.message : String(cause))
}

async function readSheet(sheet: File): Promise<SheetPixels> {
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(sheet) } catch (cause) { throw failure('detect', cause) }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = dedupeContext(canvas, 'detect')
    context.drawImage(bitmap, 0, 0)
    return { canvas, context }
  } finally { bitmap.close() }
}

function encode(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' }))
    : reject(new FrameDedupeError('detect', 'The browser could not encode the request sheet.'))))
}

async function blankTargets(source: ReskinSource, pixels: SheetPixels, targets: readonly ReskinRepeat[]): Promise<File> {
  if (!targets.length) return source.sheet
  for (const { target } of targets) {
    const { x, y } = cellOrigin(source.columns, target.frame, source.width, source.height)
    pixels.context.clearRect(x, y, source.width, source.height)
  }
  return encode(pixels.canvas, source.file.name + '-dedupe.png')
}

/** Find repeated and mirrored frames across all sources and clear them from copies of the source sheets. */
export async function planReskinDedupe(sources: readonly ReskinSource[]): Promise<ReskinDedupePlan> {
  const sheets: SheetPixels[] = []
  const refs: ReskinFrameRef[] = []
  const frames: FramePixels[] = []
  for (const [index, source] of sources.entries()) {
    const pixels = await readSheet(source.sheet)
    sheets.push(pixels)
    for (let frame = 0; frame < source.delays.length; frame++) {
      const { x, y } = cellOrigin(source.columns, frame, source.width, source.height)
      refs.push({ source: index, frame })
      frames.push(readFramePixels(pixels.context, x, y, source.width, source.height))
    }
  }
  const repeats = findFrameRepeats(frames).map(repeat => ({ target: refs[repeat.target], from: refs[repeat.from], mirrored: repeat.mirrored }))
  const blanked = await Promise.all(sources.map((source, index) =>
    blankTargets(source, sheets[index], repeats.filter(repeat => repeat.target.source === index))))
  return { repeats, sheets: blanked }
}

function copyCell(sheet: HTMLCanvasElement, x: number, y: number, width: number, height: number): HTMLCanvasElement {
  const piece = document.createElement('canvas')
  piece.width = width
  piece.height = height
  dedupeContext(piece, 'rebuild').drawImage(sheet, x, y, width, height, 0, 0, width, height)
  return piece
}

/** Redraw every repeated frame on the rebuilt output sheets from the generated frame it repeats. */
export function rebuildReskinRepeats(sheets: readonly HTMLCanvasElement[], sources: readonly ReskinSource[], repeats: readonly ReskinRepeat[], factor: number): void {
  try {
    for (const repeat of repeats) {
      const from = sources[repeat.from.source], target = sources[repeat.target.source]
      const fromCell = outputCell(from, factor), targetCell = outputCell(target, factor)
      const origin = cellOrigin(from.columns, repeat.from.frame, fromCell.width, fromCell.height)
      const piece = copyCell(sheets[repeat.from.source], origin.x, origin.y, fromCell.width, fromCell.height)
      const place = cellOrigin(target.columns, repeat.target.frame, targetCell.width, targetCell.height)
      drawFrame(dedupeContext(sheets[repeat.target.source], 'rebuild'), piece, place.x, place.y, targetCell.width, targetCell.height, repeat.mirrored)
    }
  } catch (cause) { throw failure('rebuild', cause) }
}
