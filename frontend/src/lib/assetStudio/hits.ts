/**
 * Where an effect hits. An attack effect is not a solid thing: it hurts where its bright core is, and only while that
 * core is strong. So each frame's hit area is the outline of its core (its soft glow and stray sparks left out), and
 * a frame is active only when its core is a fair share of the animation's strongest one: the faint first hint and the
 * fading last frames hit nothing.
 */
import { bodyOutline, type Point } from './collision'

/** Pixels at least this opaque are the effect's core; its softer glow does not hit. */
const CORE_ALPHA = 160
/** An effect that is glow all through (a mist, an aura) has no core; its glow down to this opacity hits instead. */
const GLOW_ALPHA = 64
/** A frame hits when its core is at least this share of the largest core of the animation. */
const ACTIVE_SHARE = 0.3
/** Effect categories that are scenery rather than attacks or spells: they hit nothing unless asked to. */
const SCENERY = new Set(['ambient'])

export interface FrameHit {
  /** Whether this frame hits. */
  active: boolean
  /** Outline of the frame's core in its pixels (y down), also for frames too faint to hit; null when it has none. */
  shape: Point[] | null
}

/** Whether an effect of this category has a hit area by default. */
export function defaultHit(category: string): boolean {
  return !SCENERY.has(category)
}

/** The hit area of every frame of one effect animation, from the frames' pixels. */
export function frameHits(frames: readonly ImageData[]): FrameHit[] {
  const strong = frames.map(frame => bodyOutline(frame, CORE_ALPHA))
  const cores = strong.some(Boolean) ? strong : frames.map(frame => bodyOutline(frame, GLOW_ALPHA))
  const peak = Math.max(0, ...cores.map(core => core?.pixels ?? 0))
  return cores.map(core => ({ active: !!core && core.pixels >= peak * ACTIVE_SHARE, shape: core?.shape ?? null }))
}
