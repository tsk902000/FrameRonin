/**
 * Separate stage effect layer for the fishing and gathering preset (original pixel effects): line, bobber,
 * ripples, splash, a leaping fish, the herb plant and sparkles. Drawn in stage pixels at 1×, hard-edged.
 */
import { FIGURE_SCALE, GROUND_LINE } from '../customActions/poses'
import type { MannequinPreset, PresetClip } from './presets'
import { cellPose, propTip, type CellPose } from './render'

interface Point { x: number; y: number }

const COLORS = { line: '#f4efe2', bobTop: '#e5484d', bobBottom: '#ffffff', ripple: '#bfe9ff', splash: '#ffffff', fish: '#8fb3c8', fishDark: '#43637a', leaf: '#4f9d3a', leafDark: '#2f6b24', berry: '#d6336c', spark: '#fff3a3' }
/** Water surface and landing point of the bobber inside a 360 × 180 stage cell. */
const WATER_Y = 150
const LAND_X = 70

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, size = 1) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), size, size)
}

function line(ctx: CanvasRenderingContext2D, from: Point, to: Point, color: string) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))))
  for (let i = 0; i <= steps; i++) dot(ctx, from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps, color)
}

/** Fishing line with a slight sag, drawn as connected one-pixel steps. */
function sagLine(ctx: CanvasRenderingContext2D, from: Point, to: Point, sag: number) {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + sag }
  let last = from
  for (let i = 1; i <= 24; i++) {
    const t = i / 24
    const next = { x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * mid.x + t * t * to.x, y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * mid.y + t * t * to.y }
    line(ctx, last, next, COLORS.line)
    last = next
  }
}

function ring(ctx: CanvasRenderingContext2D, center: Point, radius: number, color: string) {
  const count = Math.max(12, Math.round(radius * 4))
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2
    dot(ctx, center.x + Math.cos(angle) * radius, center.y + Math.sin(angle) * radius * 0.35, color)
  }
}

function bobber(ctx: CanvasRenderingContext2D, at: Point) {
  ctx.fillStyle = COLORS.bobTop
  ctx.fillRect(Math.round(at.x) - 1, Math.round(at.y) - 3, 3, 2)
  ctx.fillStyle = COLORS.bobBottom
  ctx.fillRect(Math.round(at.x) - 1, Math.round(at.y) - 1, 3, 2)
}

function splash(ctx: CanvasRenderingContext2D, at: Point, spread: number) {
  for (const [dx, dy] of [[-1, -1], [1, -1], [-0.5, -1.6], [0.6, -1.5], [0, -2]]) dot(ctx, at.x + dx * spread, at.y + dy * spread * 0.6, COLORS.splash, 2)
}

function fish(ctx: CanvasRenderingContext2D, at: Point) {
  ctx.fillStyle = COLORS.fish
  ctx.fillRect(Math.round(at.x) - 4, Math.round(at.y) - 1, 8, 3)
  ctx.fillStyle = COLORS.fishDark
  ctx.fillRect(Math.round(at.x) + 4, Math.round(at.y) - 2, 2, 5)
  ctx.fillRect(Math.round(at.x) - 3, Math.round(at.y) - 1, 1, 1)
}

function sparkle(ctx: CanvasRenderingContext2D, at: Point, size: number) {
  dot(ctx, at.x, at.y, COLORS.spark, 2)
  for (let i = 1; i <= size; i++) for (const [dx, dy] of [[i, 0], [-i, 0], [0, i], [0, -i]]) dot(ctx, at.x + dx, at.y + dy, COLORS.spark)
}

function plant(ctx: CanvasRenderingContext2D, base: Point, picked: boolean) {
  ctx.fillStyle = COLORS.leafDark
  ctx.fillRect(Math.round(base.x) - 1, Math.round(base.y) - 8, 2, 8)
  ctx.fillStyle = COLORS.leaf
  for (const [dx, dy] of [[-5, -5], [2, -6], [-3, -10], [1, -12]]) ctx.fillRect(Math.round(base.x + dx), Math.round(base.y + dy), 4, 3)
  if (picked) return
  ctx.fillStyle = COLORS.berry
  for (const [dx, dy] of [[-2, -14], [2, -9]]) ctx.fillRect(Math.round(base.x + dx), Math.round(base.y + dy), 3, 3)
}

interface EffectFrame { ctx: CanvasRenderingContext2D; cell: Point; tip: Point; frame: number; count: number; pose: CellPose }

function castEffect({ ctx, cell, tip, frame, count }: EffectFrame) {
  const land = { x: cell.x + LAND_X, y: cell.y + WATER_Y }
  const flightStart = Math.floor(count / 2), flightEnd = count - 3
  if (frame < flightStart) {
    const hang = { x: tip.x, y: tip.y + 6 }
    line(ctx, tip, hang, COLORS.line)
    return bobber(ctx, hang)
  }
  if (frame <= flightEnd) {
    const t = (frame - flightStart + 1) / (flightEnd - flightStart + 1)
    const at = { x: tip.x + (land.x - tip.x) * t, y: tip.y + (land.y - tip.y) * t - Math.sin(Math.PI * t) * 40 }
    sagLine(ctx, tip, at, 4)
    return bobber(ctx, at)
  }
  sagLine(ctx, tip, land, 10)
  bobber(ctx, land)
  if (frame === flightEnd + 1) splash(ctx, land, 6)
  ring(ctx, land, frame === flightEnd + 1 ? 6 : 11, COLORS.ripple)
}

function waitEffect({ ctx, cell, tip, frame }: EffectFrame) {
  const at = { x: cell.x + LAND_X, y: cell.y + WATER_Y + (frame % 2) }
  sagLine(ctx, tip, at, 12)
  bobber(ctx, at)
  ring(ctx, { x: at.x, y: cell.y + WATER_Y + 1 }, 4 + (frame % 5) * 3, COLORS.ripple)
}

function reelEffect({ ctx, cell, tip, frame, count }: EffectFrame) {
  const water = cell.y + WATER_Y
  if (frame < 2) {
    const at = { x: cell.x + LAND_X, y: water + frame * 2 }
    sagLine(ctx, tip, at, 2)
    bobber(ctx, at)
    if (frame === 1) splash(ctx, at, 4)
    return
  }
  const span = Math.max(1, count - 4)
  const t = Math.min(1, (frame - 2) / span)
  const at = frame >= count - 2
    ? { x: tip.x - 4, y: tip.y + 14 }
    : { x: cell.x + LAND_X + (tip.x - 40 - cell.x - LAND_X) * t, y: water - Math.sin(Math.PI * t) * 30 }
  line(ctx, tip, at, COLORS.line)
  fish(ctx, at)
  if (frame <= 3) splash(ctx, { x: cell.x + LAND_X, y: water }, 5)
}

/** Hand position in stage pixels for a pose drawn at `origin` (top-left of the compact cell). */
function handAt(pose: CellPose, origin: Point): Point {
  const height = pose.figure.size * FIGURE_SCALE
  return {
    x: origin.x + pose.figure.left + pose.figure.size / 2 + pose.skeleton.handF.x * height,
    y: origin.y + pose.figure.top + pose.figure.size * GROUND_LINE + pose.skeleton.handF.y * height,
  }
}

function gatherEffect(frame: EffectFrame, reach: Point, ground: number, origin: Point) {
  const { ctx, count } = frame
  const pluck = Math.round((count - 1) * 0.5)
  plant(ctx, { x: reach.x, y: ground }, frame.frame > pluck)
  if (frame.frame < pluck) sparkle(ctx, { x: reach.x + (frame.frame % 3) * 4 - 4, y: ground - 20 - (frame.frame % 2) * 4 }, 2)
  if (frame.frame === pluck) for (const [dx, dy] of [[-8, -12], [6, -16], [-2, -22]]) dot(ctx, reach.x + dx, ground + dy, COLORS.leaf, 2)
  if (frame.frame > pluck) {
    const hand = handAt(frame.pose, origin)
    dot(ctx, hand.x - 1, hand.y - 4, COLORS.berry, 3)
    sparkle(ctx, { x: hand.x + 4, y: hand.y - 10 }, frame.frame === count - 1 ? 3 : 1)
  }
}

function drawClipEffects(ctx: CanvasRenderingContext2D, preset: MannequinPreset, clip: PresetClip, row: number) {
  const reachPose = cellPose(preset, clip, Math.round((clip.frames - 1) * 0.5))
  for (let frame = 0; frame < clip.frames; frame++) {
    const cell = { x: frame * preset.stage.cellWidth, y: row * preset.stage.cellHeight }
    const origin = { x: cell.x + preset.stage.offset.x, y: cell.y + preset.stage.offset.y }
    const pose = cellPose(preset, clip, frame)
    const local = clip.prop ? propTip(preset, pose, clip.prop) : { x: 0, y: 0 }
    const effect: EffectFrame = { ctx, cell, tip: { x: origin.x + local.x, y: origin.y + local.y }, frame, count: clip.frames, pose }
    if (clip.effect === 'cast') castEffect(effect)
    if (clip.effect === 'wait') waitEffect(effect)
    if (clip.effect === 'reel') reelEffect(effect)
    if (clip.effect === 'gather') {
      const ground = origin.y + reachPose.figure.top + reachPose.figure.size * GROUND_LINE
      gatherEffect(effect, handAt(reachPose, origin), ground, origin)
    }
  }
}

/** Draw every row's effects onto a stage-sized canvas. */
export function drawStageEffects(ctx: CanvasRenderingContext2D, preset: MannequinPreset): void {
  ctx.save()
  ctx.imageSmoothingEnabled = false
  preset.clips.forEach((clip, row) => { if (clip.effect) drawClipEffects(ctx, preset, clip, row) })
  ctx.restore()
}
