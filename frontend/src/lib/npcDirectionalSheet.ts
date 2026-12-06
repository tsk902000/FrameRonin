// Packs per-direction animations (Action Pack jobs, Perfect Eight Directions views) into one NPC sprite sheet with
// directional clip sets. Each source becomes one row of equal square cells; frames are scaled down to the cell
// and long clips are sampled evenly so the sheet stays inside the library limits. Mirrored sources (the sides Action
// Pack fills by flipping the opposite side) are stored as flipped frames in rows of their own.
import {
  NPC_LIMITS, type NpcClip, type NpcDirection, type NpcDirections, type NpcDirectionSet, type NpcStandardClip,
} from './npcLibrary'

/** Viewer-relative facing names used by Action Pack and Perfect Eight Directions. */
export type FacingName = 'front' | 'back' | 'left' | 'right' | 'frontLeft' | 'frontRight' | 'backLeft' | 'backRight'

/** Facing name -> screen direction of the NPC runtime (front faces the viewer, so it walks down the screen). */
export const FACING_TO_SCREEN: Readonly<Record<FacingName, NpcDirection>> = {
  front: 'down', back: 'up', left: 'left', right: 'right',
  frontLeft: 'down_left', frontRight: 'down_right', backLeft: 'up_left', backRight: 'up_right',
}

/** One animation of one action facing one direction, loaded only when the sheet is packed. */
export interface DirectionalSource {
  action: NpcStandardClip
  direction: NpcDirection
  loop: boolean
  /** Display time of one source frame in milliseconds. */
  frameMs: number
  /** Number of frames load() returns. */
  frameCount: number
  /** Sources that share one load function are decoded once per sheet. */
  load: () => Promise<readonly HTMLCanvasElement[]>
  /**
   * A copy of the opposite side: load() returns that side's frames and they are stored flipped horizontally, so the
   * direction set names a clip of real frames. Copies that would break a library limit are left out, and those sides
   * then play the opposite side mirrored, as entries registered before mirrored copies were stored do.
   */
  mirrored?: boolean
}

export interface DirectionalSheetOptions {
  /** Square cell side in pixels. */
  cell: number
  /** Most frames kept per clip; longer clips are sampled evenly. */
  maxFrames: number
}

export interface DirectionalSheet {
  sprite: Blob
  width: number
  height: number
  pivot: { x: number; y: number }
  clips: Record<string, NpcClip>
  directions: NpcDirections
  /** Clips stored as flipped copies of the opposite side. */
  flippedClips: string[]
  /** Mirrored copies left out to stay inside the library limits; those sides play mirrored. */
  droppedMirrors: number
}

export const DIRECTIONAL_CELL_SIZES = [64, 96, 128, 192, 256] as const
export const DIRECTIONAL_FRAME_LIMITS = [6, 8, 12, 18, 24, 36] as const
export const DEFAULT_DIRECTIONAL_OPTIONS: DirectionalSheetOptions = { cell: 128, maxFrames: 12 }

const DIAGONALS: ReadonlySet<NpcDirection> = new Set(['down_left', 'down_right', 'up_left', 'up_right'])

/** Clip name of one action and direction, for example "walk_down_left". */
export function directionalClipName(action: NpcStandardClip, direction: NpcDirection): string {
  return `${action}_${direction}`
}

/** Source frame indices kept when a clip of `count` frames is limited to `limit` frames. */
export function sampleFrames(count: number, limit: number): number[] {
  const kept = Math.max(1, Math.min(count, Math.floor(limit)))
  return Array.from({ length: kept }, (_, i) => Math.floor(i * count / kept))
}

/** Sheet size for the sources; throws a readable error when it breaks a library limit. */
export function directionalLayout(sources: readonly Pick<DirectionalSource, 'frameCount'>[], options: DirectionalSheetOptions): { columns: number; width: number; height: number } {
  if (!sources.length) throw new Error('No finished directions to register')
  if (sources.length > NPC_LIMITS.clips) throw new Error(`At most ${NPC_LIMITS.clips} clips fit in one NPC`)
  const columns = Math.max(...sources.map(source => sampleFrames(source.frameCount, options.maxFrames).length))
  const width = columns * options.cell, height = sources.length * options.cell
  if (width > NPC_LIMITS.side || height > NPC_LIMITS.side || width * height > NPC_LIMITS.pixels) {
    throw new Error(`The sheet would be ${width}×${height} px; choose a smaller cell or fewer frames`)
  }
  return { columns, width, height }
}

/** Frame duration range the NPC library validator accepts, in seconds. */
const FRAME_SECONDS = { min: 0.001, max: 10 } as const

/**
 * Kept frames share the source clip's total time, so each one carries its exact duration; a whole-number fps cannot
 * hold it at low rates (600 ms would round to 2 fps = 500 ms). fps stays as the rounded fallback for readers.
 */
function clipOf(source: DirectionalSource, row: number, kept: number, cell: number): NpcClip {
  const frameMs = source.frameMs * source.frameCount / kept
  const fps = Math.min(60, Math.max(1, Math.round(1000 / frameMs)))
  const duration = Math.min(FRAME_SECONDS.max, Math.max(FRAME_SECONDS.min, frameMs / 1000))
  const frames = Array.from({ length: kept }, (_, column) => ({ x: column * cell, y: row * cell, w: cell, h: cell, duration }))
  return { fps, loop: source.loop, frames }
}

/**
 * Draws one frame scaled into its cell, bottom-centred so the feet keep their line. A flipped frame lands where the
 * frame flipped beforehand would (as Action Pack's ZIP export mirrors whole frames).
 */
function drawCell(ctx: CanvasRenderingContext2D, frame: HTMLCanvasElement, x: number, y: number, cell: number, flip: boolean): void {
  const scale = Math.min(1, cell / Math.max(frame.width, frame.height, 1))
  const w = Math.max(1, Math.round(frame.width * scale)), h = Math.max(1, Math.round(frame.height * scale))
  const left = x + Math.floor((cell - w) / 2), top = y + cell - h
  ctx.imageSmoothingEnabled = scale < 1
  ctx.imageSmoothingQuality = 'high'
  if (!flip) {
    ctx.drawImage(frame, left, top, w, h)
    return
  }
  ctx.save()
  ctx.translate(left + w, top)
  ctx.scale(-1, 1)
  ctx.drawImage(frame, 0, 0, w, h)
  ctx.restore()
}

/** Lowest opaque row of any cell, as the shared foot pivot (bottom centre of the cell when nothing is opaque). */
function footPivot(ctx: CanvasRenderingContext2D, width: number, height: number, cell: number): { x: number; y: number } {
  const { data } = ctx.getImageData(0, 0, width, height)
  let bottom = -1
  for (let y = 0; y < height; y++) {
    const local = y % cell
    if (local <= bottom) continue
    for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 127) { bottom = local; break }
  }
  return { x: Math.round(cell / 2), y: bottom < 0 ? cell : bottom + 1 }
}

function directionSets(sources: readonly DirectionalSource[]): NpcDirections {
  const clips: Partial<Record<NpcStandardClip, NpcDirectionSet>> = {}
  for (const source of sources) clips[source.action] = { ...clips[source.action], [source.direction]: directionalClipName(source.action, source.direction) }
  return { mode: sources.some(source => DIAGONALS.has(source.direction)) ? 8 : 4, clips }
}

function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}

/** Duplicate action/direction pairs keep their first source only. */
function uniqueSources<T extends Pick<DirectionalSource, 'action' | 'direction'>>(sources: readonly T[]): T[] {
  const seen = new Set<string>()
  return sources.filter(source => {
    const key = directionalClipName(source.action, source.direction)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

type PlannedSource = Pick<DirectionalSource, 'action' | 'direction' | 'frameCount' | 'mirrored'>

/** The sources a sheet keeps and its layout (see planDirectionalSheet). */
export interface DirectionalPlan<T extends PlannedSource> {
  sources: T[]
  layout: { columns: number; width: number; height: number }
  /** Mirrored copies left out because the sheet with them would break a library limit. */
  droppedMirrors: number
}

/**
 * Keeps one source per action and direction. When the mirrored copies would push the sheet past a library limit
 * (clips, side or pixels) but the sheet fits without them, they are left out and those sides play mirrored.
 */
export function planDirectionalSheet<T extends PlannedSource>(input: readonly T[], options: DirectionalSheetOptions): DirectionalPlan<T> {
  const sources = uniqueSources(input)
  const real = sources.filter(source => !source.mirrored)
  try {
    return { sources, layout: directionalLayout(sources, options), droppedMirrors: 0 }
  } catch (error) {
    if (real.length === sources.length) throw error
    return { sources: real, layout: directionalLayout(real, options), droppedMirrors: sources.length - real.length }
  }
}

type FrameLoad = DirectionalSource['load']

/** Decodes each distinct load function once and releases its frames after the last source that uses them. */
function sharedLoads(sources: readonly DirectionalSource[]): (source: DirectionalSource) => ReturnType<FrameLoad> {
  const uses = new Map<FrameLoad, number>()
  for (const source of sources) uses.set(source.load, (uses.get(source.load) ?? 0) + 1)
  const cache = new Map<FrameLoad, ReturnType<FrameLoad>>()
  return source => {
    const frames = cache.get(source.load) ?? source.load()
    const left = (uses.get(source.load) ?? 1) - 1
    uses.set(source.load, left)
    if (left > 0) cache.set(source.load, frames)
    else cache.delete(source.load)
    return frames
  }
}

/** Loads every source one at a time and packs the kept frames into one sheet with directional clip sets. */
export async function packDirectionalSheet(input: readonly DirectionalSource[], options: DirectionalSheetOptions): Promise<DirectionalSheet> {
  const { sources, layout: { width, height }, droppedMirrors } = planDirectionalSheet(input, options)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas unavailable')
  const clips: Record<string, NpcClip> = {}
  const load = sharedLoads(sources)
  try {
    for (const [row, source] of sources.entries()) {
      const frames = await load(source)
      if (frames.length !== source.frameCount) throw new Error(`${directionalClipName(source.action, source.direction)}: expected ${source.frameCount} frames, got ${frames.length}`)
      const kept = sampleFrames(frames.length, options.maxFrames)
      kept.forEach((index, column) => drawCell(ctx, frames[index], column * options.cell, row * options.cell, options.cell, !!source.mirrored))
      clips[directionalClipName(source.action, source.direction)] = clipOf(source, row, kept.length, options.cell)
    }
    const pivot = footPivot(ctx, width, height, options.cell)
    const flippedClips = sources.filter(source => source.mirrored).map(source => directionalClipName(source.action, source.direction))
    return { sprite: await encode(canvas), width, height, pivot, clips, directions: directionSets(sources), flippedClips, droppedMirrors }
  } finally {
    canvas.width = canvas.height = 1
  }
}
