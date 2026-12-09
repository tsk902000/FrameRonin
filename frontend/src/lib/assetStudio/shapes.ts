import { context2d } from '../spriteCanvas'
import { defaultBlocking, footprint, tileFlags, type Blocking, type Point } from './collision'
import { defaultHit, frameHits, type FrameHit } from './hits'
import { weaponPoints, type WeaponPoints } from './grips'
import { frameRect, type ResultRow, type StudioResult } from './results'
import { VIEWS } from './settings'

/** The collision of one map object, taken from its first frame (a chest's closed state): every frame shares it. */
export interface MapShape {
  row: ResultRow
  blocking: Blocking
  /** Convex outline in the sprite's pixels (origin at its top left, y down); null without collision. */
  shape: Point[] | null
  /** RPG Maker MZ passage flag of each tile, rows from the top. */
  flags: number[][]
}

/** The pixels of one frame of a row, cut from the result sheet. */
export function framePixels(result: StudioResult, sheet: HTMLCanvasElement, row: ResultRow, frame = 0): ImageData {
  const rect = frameRect(result, row, frame)
  return context2d(sheet).getImageData(rect.x, rect.y, rect.w, rect.h)
}

export function blockingOf(row: ResultRow): Blocking {
  return row.blocking ?? defaultBlocking(row, 'topdown')
}

/** Collision of every map object of a result (objects with a size in tiles), in result order. */
export function mapShapes(result: StudioResult, sheet: HTMLCanvasElement): MapShape[] {
  if (result.kind !== 'object') return []
  return result.rows.flatMap(row => {
    if (!row.tiles) return []
    const pixels = framePixels(result, sheet, row)
    const blocking = blockingOf(row)
    const shape = footprint(pixels, row.tiles, blocking.collision)
    return [{ row, blocking, shape, flags: tileFlags(pixels, row.tiles, blocking, shape) }]
  })
}

/** The hit area of an effect, frame by frame. */
export interface EffectHit { row: ResultRow; frames: FrameHit[] }

export function hitsOf(row: ResultRow): boolean {
  return row.hit ?? defaultHit(row.category)
}

/** Hit areas of every effect of a result that has one, in result order. */
export function effectHits(result: StudioResult, sheet: HTMLCanvasElement): EffectHit[] {
  if (result.kind !== 'effect') return []
  return result.rows.filter(hitsOf).map(row => ({
    row, frames: frameHits(Array.from({ length: row.frames }, (_, frame) => framePixels(result, sheet, row, frame))),
  }))
}

/** A weapon's grip, tip and outline, frame by frame (designs differ); `placed` marks a grip set by hand. */
export interface WeaponGrip { row: ResultRow; frames: ((WeaponPoints & { placed: boolean }) | null)[] }

/** Grip, tip and outline of one frame of a weapon: detected, with a grip placed by hand taking the detected one's place. */
export function gripOf(result: StudioResult, sheet: HTMLCanvasElement, row: ResultRow, frame: number): (WeaponPoints & { placed: boolean }) | null {
  const points = weaponPoints(framePixels(result, sheet, row, frame), result.view ?? VIEWS.weapon[0]!, row.category)
  const placed = row.grips?.[frame]
  if (!points) return null
  return placed ? { ...points, grip: [placed[0], placed[1]], placed: true } : { ...points, placed: false }
}

/** Grips of every weapon of a result, in result order. */
export function weaponGrips(result: StudioResult, sheet: HTMLCanvasElement): WeaponGrip[] {
  if (result.kind !== 'weapon') return []
  return result.rows.map(row => ({ row, frames: Array.from({ length: row.frames }, (_, frame) => gripOf(result, sheet, row, frame)) }))
}
