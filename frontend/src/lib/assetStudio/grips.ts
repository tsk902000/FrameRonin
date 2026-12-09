/**
 * Where a weapon is held and where it ends. A game attaches a weapon to a hand at its grip and rotates it there, and
 * draws trails or checks hits up to its tip. Both are found along the weapon's long axis (the main direction of its
 * pixels): the view it was drawn in says which end is the handle (lower left for an inventory icon, the bottom for an
 * upright weapon, the left for a flat one), and the kind of weapon says how far along the handle a hand sits.
 * Weapons seen face on (shields, orbs, throwing stars) are held at their middle and have no tip.
 */
import { bodyOf, outlineOf, type Point } from './collision'

export interface WeaponPoints {
  /** Where a hand holds the weapon, in the sprite's pixels (y down). */
  grip: Point
  /** The far end of the blade, head or barrel; null for a weapon held at its middle. */
  tip: Point | null
  /** Convex outline of the weapon: what it hits when swung. */
  outline: Point[]
}

/** How far from the handle end a hand sits, as a share of the weapon's length. */
const GRIP_SHARE: Readonly<Record<string, number>> = {
  sword: 0.12, greatsword: 0.12, dagger: 0.15, axe: 0.12, blunt: 0.12, polearm: 0.3, bow: 0.5, thrown: 0.15, magic: 0.15,
  firearm: 0.2, exotic: 0.15,
}
const DEFAULT_SHARE = 0.15
/** Weapons always held at their middle. */
const FACE_ON = new Set(['shield'])
/** A body whose long axis is less than this many times its width is round: held at its middle. */
const ROUND = 1.6
/** Direction from the middle of a weapon toward its handle, per view (y down). */
const TOWARD_HANDLE: Readonly<Record<string, Point>> = { icon: [-Math.SQRT1_2, Math.SQRT1_2], upright: [0, 1], flat: [-1, 0] }
/** Below this agreement between the long axis and the view's direction, the view cannot tell the ends apart. */
const AXIS_AGREEMENT = 0.3
/** Share of the length at each end compared when the view cannot tell: the handle end is the thinner one. */
const END_SHARE = 0.2
/** Half the width, in pixels, of the slice across the weapon used to centre a point on it. */
const SLICE = 1.5

/** Smallest and largest of many values; a loop, because spreading a large sprite's pixels into Math.min overflows the stack. */
function extent(values: readonly number[]): [number, number] {
  let low = Infinity, high = -Infinity
  for (const value of values) { if (value < low) low = value; if (value > high) high = value }
  return [low, high]
}

/** Grip, tip and outline of one weapon sprite, or null when nothing is drawn. */
export function weaponPoints(frame: ImageData, view: string, category: string): WeaponPoints | null {
  const pixels = bodyOf(frame)
  if (!pixels.length) return null
  const { width } = frame
  const xs = pixels.map(p => p % width + 0.5), ys = pixels.map(p => Math.floor(p / width) + 0.5)
  const count = pixels.length
  const cx = xs.reduce((sum, x) => sum + x, 0) / count, cy = ys.reduce((sum, y) => sum + y, 0) / count
  let sxx = 0, syy = 0, sxy = 0
  for (let i = 0; i < count; i++) {
    const dx = xs[i]! - cx, dy = ys[i]! - cy
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy
  }
  const outline = outlineOf(pixels, width)
  const spread = Math.sqrt((sxx - syy) ** 2 + 4 * sxy * sxy)
  const major = (sxx + syy + spread) / 2, minor = (sxx + syy - spread) / 2
  // Equal spread both ways (a round body, or a single pixel) has no long axis.
  if (FACE_ON.has(category) || major <= ROUND * ROUND * minor) return { grip: [Math.round(cx), Math.round(cy)], tip: null, outline }

  // The long axis, turned to point from the handle to the tip.
  const angle = Math.atan2(2 * sxy, sxx - syy) / 2
  let u: Point = [Math.cos(angle), Math.sin(angle)]
  const toward = TOWARD_HANDLE[view] ?? TOWARD_HANDLE.icon!
  const t = (i: number) => (xs[i]! - cx) * u[0] + (ys[i]! - cy) * u[1]
  const viewAlong = u[0] * toward[0] + u[1] * toward[1]
  let along = viewAlong
  if (Math.abs(along) < AXIS_AGREEMENT) {
    const ts = pixels.map((_, i) => t(i))
    const [low, high] = extent(ts), end = (high - low) * END_SHARE
    // Positive when the high end is the thinner one: the handle lies the way u points, so u is turned round below.
    // Ends equally thick leave it to the view, however weakly it leans.
    along = ts.filter(value => value <= low + end).length - ts.filter(value => value >= high - end).length || viewAlong
  }
  if (along > 0) u = [-u[0], -u[1]]
  const v: Point = [-u[1], u[0]]
  const along2 = pixels.map((_, i) => t(i)), across = pixels.map((_, i) => (xs[i]! - cx) * v[0] + (ys[i]! - cy) * v[1])
  const [low, high] = extent(along2)
  /** The point on the weapon's centre line at `position` along its axis. */
  const at = (position: number, reach = SLICE): Point => {
    const slice = across.filter((_, i) => Math.abs(along2[i]! - position) <= reach)
    const offset = slice.length ? slice.reduce((sum, value) => sum + value, 0) / slice.length : 0
    return [cx + position * u[0] + offset * v[0], cy + position * u[1] + offset * v[1]]
  }
  const share = GRIP_SHARE[category] ?? DEFAULT_SHARE
  const grip = at(low + share * (high - low))
  // The tip is the last pixel edge along the axis, on the centre of the last few pixels.
  const tip = at(high + 0.5, SLICE * 2)
  const inside = (point: Point): Point => [Math.min(frame.width, Math.max(0, Math.round(point[0]))), Math.min(frame.height, Math.max(0, Math.round(point[1])))]
  return { grip: inside(grip), tip: inside(tip), outline }
}
