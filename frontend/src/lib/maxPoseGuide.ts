/**
 * Procedural 64×64 pixel-art mannequin pose guides for HD-2D One Image Max+1 (6×13, 384×832)
 * and Max+2 (10×14, 640×896), aligned cell-for-cell with `max-layouts.json`.
 *
 * Passing this guide as a reference image lets local image generators repaint every cell's exact
 * pose, facing direction, scale, foot baseline, and empty trailing columns in-place instead of
 * freehanding a 78- or 140-cell grid from text alone.
 */
import type { WeaponType } from './customActions/catalog'
import { MOTIONS, type PoseKey } from './customActions/motions'
import { GROUND_LINE, poseSkeleton, sampleKeys, skeletonGrip, type Facing, type GuideView, type Skeleton } from './customActions/poses'
import { defaultVariantId, drawWeapon, variantById, weaponLength } from './customActions/weapons'
import { canvasPng, crispAlpha, newCanvas } from './reskinPresets/render'

const CELL = 64
/** AI reference pose guides render at 2× cell size (128×128 per cell) so faces, eyes, and limbs read crisply. */
const AI_GUIDE_CELL = 128

const CHIBI_FILL = '#e8c468'
const CHIBI_SHADE = '#c4983a'
const CHIBI_LINE = '#261a0e'
const CHIBI_EYE = '#1b1108'

interface Point { x: number; y: number }

/**
 * Which way a three-quarter mannequin faces in the picture: left, and a little down toward the viewer or up away from
 * it. Two eyes on an upright stick body read as a front view, so these views point their toes and their nose this way;
 * the straight views say where they face with their eyes alone.
 */
const QUARTER_AIM: Partial<Record<GuideView, Point>> = { downLeft: { x: -0.94, y: 0.34 }, upLeft: { x: -0.94, y: -0.34 } }
/** A toe's length as a share of the cell, and its width as a share of the leg's. */
const TOE_LENGTH = 0.09
const TOE_WIDTH = 0.75

/** A nose in head radii: how far its tip reaches from the head's centre, and half its width where it meets the head. */
interface NoseShape { reach: number; halfWidth: number }

/**
 * The nose of each three-quarter head. From the front it stands clear of the face. From behind only its tip passes
 * the edge of the head, on a wider wedge in the face's colour: the sliver of cheek that tells a head turned halfway
 * from the back of one. A half width past 0.7 would reach across the eyes.
 */
const QUARTER_NOSES: Partial<Record<GuideView, NoseShape>> = { downLeft: { reach: 1.4, halfWidth: 0.3 }, upLeft: { reach: 1.3, halfWidth: 0.45 } }

/** Draws the nose as a wedge on the side the face is turned to, joined to the head with no outline between them. */
function drawNose(ctx: CanvasRenderingContext2D, aim: Point, shape: NoseShape, center: Point, headR: number, outlineW: number) {
  const at = (along: number, across: number) => ({
    x: center.x + (aim.x * along - aim.y * across) * headR,
    y: center.y + (aim.y * along + aim.x * across) * headR,
  })
  const base = Math.sqrt(1 - shape.halfWidth ** 2)
  const wedge = [at(base, -shape.halfWidth), at(shape.reach, 0), at(base, shape.halfWidth)]
  const inner = at(base - shape.halfWidth, 0)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'butt'
  ctx.beginPath()
  wedge.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y))
  // Twice the outline's width, as the fill that follows covers the inner half.
  ctx.lineWidth = outlineW * 2
  ctx.strokeStyle = CHIBI_LINE
  ctx.stroke()
  ctx.lineTo(inner.x, inner.y)
  ctx.closePath()
  ctx.fillStyle = CHIBI_FILL
  ctx.fill()
  ctx.restore()
}

/** Where each view's eye markers sit across the head, in head radii from its centre; a head seen from behind shows none. */
const EYES: Record<GuideView, readonly number[]> = { down: [-0.42, 0.42], left: [-0.56], downLeft: [-0.66, -0.04], up: [], upLeft: [] }

/** Draws the large chibi head: its outline, the nose of a three-quarter view, and dark eye markers that show the facing. */
function drawChibiHead(ctx: CanvasRenderingContext2D, facing: GuideView, center: Point, headR: number, outlineW: number, cellSize: number) {
  ctx.beginPath()
  ctx.arc(center.x, center.y, headR, 0, Math.PI * 2)
  ctx.fillStyle = facing === 'up' || facing === 'upLeft' ? CHIBI_SHADE : CHIBI_FILL
  ctx.fill()
  ctx.lineWidth = outlineW
  ctx.strokeStyle = CHIBI_LINE
  ctx.stroke()
  const aim = QUARTER_AIM[facing], nose = QUARTER_NOSES[facing]
  if (aim && nose) drawNose(ctx, aim, nose, center, headR, outlineW)

  const eyeW = Math.max(1.5, cellSize * 0.032)
  const eyeH = Math.max(2.5, cellSize * 0.055)
  const eyeY = center.y + headR * 0.06
  ctx.fillStyle = CHIBI_EYE
  for (const across of EYES[facing]) ctx.fillRect(Math.round(center.x + headR * across - eyeW / 2), Math.round(eyeY - eyeH / 2), Math.round(eyeW), Math.round(eyeH))
}

/**
 * Draws an HD-2D JRPG chibi-proportioned gold mannequin (~2.8 heads tall, filling ~84% of the cell)
 * with a large, clearly readable head and dark pixel eye markers indicating exact facing direction.
 * Gives image models generous head/face proportions so generated sprites have crisp, readable faces.
 */
export function drawChibiGuideMannequin(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  facing: GuideView,
  left: number,
  top: number,
  cellSize: number,
) {
  // Larger body scale (~0.76 of cell) + chibi head (~0.145 * cellSize radius) fills ~84% of cell height.
  const scale = cellSize * 0.72
  const originX = left + cellSize / 2
  const originY = top + cellSize * GROUND_LINE
  const toPx = (p: { x: number; y: number }) => ({
    x: originX + p.x * scale,
    y: originY + p.y * scale,
  })

  const head = toPx(skeleton.head)
  const neck = toPx(skeleton.neck)
  const hip = toPx(skeleton.hip)
  const sF = toPx(skeleton.shoulderF), eF = toPx(skeleton.elbowF), hF = toPx(skeleton.handF)
  const sB = toPx(skeleton.shoulderB), eB = toPx(skeleton.elbowB), hB = toPx(skeleton.handB)
  const hpF = toPx(skeleton.hipF), kF = toPx(skeleton.kneeF), fF = toPx(skeleton.footF)
  const hpB = toPx(skeleton.hipB), kB = toPx(skeleton.kneeB), fB = toPx(skeleton.footB)

  // Chibi head sits slightly lower/larger around head/neck so total silhouette stays inside cell bounds.
  const headR = Math.max(4, cellSize * 0.145)
  const headCenter = {
    x: head.x,
    y: Math.max(top + headR + 2, head.y - headR * 0.15),
  }

  const limbW = Math.max(2, cellSize * 0.068)
  const torsoW = Math.max(3, cellSize * 0.145)
  const outlineW = Math.max(1.2, cellSize * 0.028)

  const strokeSegment = (a: { x: number; y: number }, b: { x: number; y: number }, w: number, fill: string) => {
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.lineWidth = w + outlineW * 2
    ctx.strokeStyle = CHIBI_LINE
    ctx.stroke()
    ctx.lineWidth = w
    ctx.strokeStyle = fill
    ctx.stroke()
  }

  const toes = QUARTER_AIM[facing]
  /** A foot's toes, drawn before its leg so that the shin covers their outline at the ankle. */
  const strokeToes = (foot: Point, fill: string) => {
    if (!toes) return
    const width = limbW * TOE_WIDTH
    // A foot on the ground line has little room below it: the tip stops where its outline still fits in the cell.
    const tipY = Math.min(foot.y + toes.y * cellSize * TOE_LENGTH, top + cellSize - width / 2 - outlineW - 1)
    strokeSegment(foot, { x: foot.x + toes.x * cellSize * TOE_LENGTH, y: tipY }, width, fill)
  }

  // Far limbs behind torso
  strokeToes(fB, CHIBI_SHADE)
  strokeSegment(hpB, kB, limbW, CHIBI_SHADE)
  strokeSegment(kB, fB, limbW, CHIBI_SHADE)
  strokeSegment(sB, eB, limbW * 0.9, CHIBI_SHADE)
  strokeSegment(eB, hB, limbW * 0.9, CHIBI_SHADE)

  // Compact JRPG chibi torso
  strokeSegment(hip, neck, torsoW, CHIBI_FILL)

  // Near limbs
  strokeToes(fF, CHIBI_FILL)
  strokeSegment(hpF, kF, limbW, CHIBI_FILL)
  strokeSegment(kF, fF, limbW, CHIBI_FILL)
  strokeSegment(sF, eF, limbW * 0.9, CHIBI_FILL)
  strokeSegment(eF, hF, limbW * 0.9, CHIBI_FILL)

  drawChibiHead(ctx, facing, headCenter, headR, outlineW, cellSize)
}

interface GuideSpan {
  row: number
  column: number
  count: number
  keys: readonly PoseKey[]
  facing: Facing
  /** The three-quarter view the row is drawn in; `facing` then names the nearest straight view. */
  view?: GuideView
  loop: boolean
  /** Fixed frame index within `keys` for 1-frame poses. */
  singleFrame?: number
  weapon?: WeaponType
}

/** Max+1 (6 columns × 13 rows = 384 × 832), matching every clip in `max-layouts.json`. */
const MAX1_SPANS: readonly GuideSpan[] = [
  // Row 1: hurt, stun, guard, tired, use item (2f)
  { row: 0, column: 0, count: 1, keys: MOTIONS.hurt, facing: 'left', loop: false, singleFrame: 1 },
  { row: 0, column: 1, count: 1, keys: MOTIONS.stun, facing: 'down', loop: false, singleFrame: 0 },
  { row: 0, column: 2, count: 1, keys: MOTIONS.guard, facing: 'left', loop: false, singleFrame: 0 },
  { row: 0, column: 3, count: 1, keys: MOTIONS.crouch, facing: 'down', loop: false, singleFrame: 1 },
  { row: 0, column: 4, count: 2, keys: MOTIONS.item, facing: 'down', loop: false },
  // Row 2: attack (6f)
  { row: 1, column: 0, count: 6, keys: MOTIONS.slash, facing: 'left', loop: false, weapon: 'sword' },
  // Row 3: happy blink, stand down, stand blink down, stand up, jump down, jump up
  { row: 2, column: 0, count: 1, keys: MOTIONS.cheer, facing: 'down', loop: false, singleFrame: 0 },
  { row: 2, column: 1, count: 1, keys: MOTIONS.idle, facing: 'down', loop: false, singleFrame: 0 },
  { row: 2, column: 2, count: 1, keys: MOTIONS.idle, facing: 'down', loop: false, singleFrame: 1 },
  { row: 2, column: 3, count: 1, keys: MOTIONS.idle, facing: 'up', loop: false, singleFrame: 0 },
  { row: 2, column: 4, count: 1, keys: MOTIONS.jump, facing: 'down', loop: false, singleFrame: 2 },
  { row: 2, column: 5, count: 1, keys: MOTIONS.jump, facing: 'up', loop: false, singleFrame: 2 },
  // Row 4: rest poses 1..5, sitting
  { row: 3, column: 0, count: 1, keys: MOTIONS.idle, facing: 'down', loop: false, singleFrame: 0 },
  { row: 3, column: 1, count: 1, keys: MOTIONS.wave, facing: 'down', loop: false, singleFrame: 0 },
  { row: 3, column: 2, count: 1, keys: MOTIONS.wave, facing: 'down', loop: false, singleFrame: 1 },
  { row: 3, column: 3, count: 1, keys: MOTIONS.crouch, facing: 'down', loop: false, singleFrame: 1 },
  { row: 3, column: 4, count: 1, keys: MOTIONS.idle, facing: 'down', loop: false, singleFrame: 1 },
  { row: 3, column: 5, count: 1, keys: MOTIONS.sit, facing: 'down', loop: false, singleFrame: 2 },
  // Row 5: sit on ground, talk 1, talk 2, knocked down (cols 5-6 empty)
  { row: 4, column: 0, count: 1, keys: MOTIONS.sit, facing: 'down', loop: false, singleFrame: 2 },
  { row: 4, column: 1, count: 1, keys: MOTIONS.talk, facing: 'down', loop: false, singleFrame: 0 },
  { row: 4, column: 2, count: 1, keys: MOTIONS.talk, facing: 'down', loop: false, singleFrame: 1 },
  { row: 4, column: 3, count: 1, keys: MOTIONS.death, facing: 'left', loop: false, singleFrame: 5 },
  // Row 6: idle (6f)
  { row: 5, column: 0, count: 6, keys: MOTIONS.idle, facing: 'down', loop: true },
  // Row 7: rest (3f; cols 4-6 empty)
  { row: 6, column: 0, count: 3, keys: MOTIONS.sit, facing: 'down', loop: false },
  // Rows 8-10: run down / left / up (6f each)
  { row: 7, column: 0, count: 6, keys: MOTIONS.run, facing: 'down', loop: true },
  { row: 8, column: 0, count: 6, keys: MOTIONS.run, facing: 'left', loop: true },
  { row: 9, column: 0, count: 6, keys: MOTIONS.run, facing: 'up', loop: true },
  // Rows 11-13: walk down / left / up (6f each)
  { row: 10, column: 0, count: 6, keys: MOTIONS.walk, facing: 'down', loop: true },
  { row: 11, column: 0, count: 6, keys: MOTIONS.walk, facing: 'left', loop: true },
  { row: 12, column: 0, count: 6, keys: MOTIONS.walk, facing: 'up', loop: true },
]

/** Max+2 (10 columns × 14 rows = 640 × 896), matching every clip in `max-layouts.json`. */
const MAX2_SPANS: readonly GuideSpan[] = [
  // Row 1: bow attack (9f)
  { row: 0, column: 0, count: 9, keys: MOTIONS.shoot, facing: 'left', loop: false, weapon: 'bow' },
  // Row 2: dagger attack (8f)
  { row: 1, column: 0, count: 8, keys: MOTIONS.doubleStab ?? MOTIONS.thrust, facing: 'left', loop: false, weapon: 'dagger' },
  // Row 3: heavy hammer / overhead slam attack (10f)
  { row: 2, column: 0, count: 10, keys: MOTIONS.chop, facing: 'left', loop: false, weapon: 'axe' },
  // Row 4: spear thrust attack (8f)
  { row: 3, column: 0, count: 8, keys: MOTIONS.thrust, facing: 'left', loop: false, weapon: 'spear' },
  // Row 5: longsword slash attack (8f)
  { row: 4, column: 0, count: 8, keys: MOTIONS.slash, facing: 'left', loop: false, weapon: 'sword' },
  // Row 6: dodge roll (6f)
  { row: 5, column: 0, count: 6, keys: MOTIONS.roll, facing: 'left', loop: false },
  // Row 7: axe ready (3f)
  { row: 6, column: 0, count: 3, keys: MOTIONS.weaponIdle, facing: 'left', loop: true, weapon: 'axe' },
  // Row 8: bow ready (6f)
  { row: 7, column: 0, count: 6, keys: MOTIONS.weaponIdle, facing: 'left', loop: true, weapon: 'bow' },
  // Row 9: dagger ready (6f)
  { row: 8, column: 0, count: 6, keys: MOTIONS.weaponIdle, facing: 'left', loop: true, weapon: 'dagger' },
  // Row 10: spear ready (6f)
  { row: 9, column: 0, count: 6, keys: MOTIONS.weaponIdle, facing: 'left', loop: true, weapon: 'spear' },
  // Row 11: sword ready (6f)
  { row: 10, column: 0, count: 6, keys: MOTIONS.weaponIdle, facing: 'left', loop: true, weapon: 'sword' },
  // Row 12: run down-left (6f)
  { row: 11, column: 0, count: 6, keys: MOTIONS.run, facing: 'left', view: 'downLeft', loop: true },
  // Row 13: run up-left (6f)
  { row: 12, column: 0, count: 6, keys: MOTIONS.run, facing: 'up', view: 'upLeft', loop: true },
  // Row 14: walk up-left (6f)
  { row: 13, column: 0, count: 6, keys: MOTIONS.walk, facing: 'up', view: 'upLeft', loop: true },
]

function drawWeaponProp(
  ctx: CanvasRenderingContext2D,
  weapon: WeaponType,
  grip: ReturnType<typeof skeletonGrip>,
  left: number,
  top: number,
  cellSize: number,
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, cellSize, cellSize)
  ctx.clip()
  ctx.translate(left + grip.x, top + grip.y)
  ctx.rotate(grip.angle)
  if (grip.mirror) ctx.scale(-1, 1)
  const variant = variantById(defaultVariantId(weapon))
  if (variant) drawWeapon(ctx, variant, weaponLength(weapon, cellSize))
  ctx.restore()
}

export function renderMaxPoseGuideCanvas(version: 1 | 2, includeWeapons: boolean, cellSize = CELL): HTMLCanvasElement {
  const columns = version === 1 ? 6 : 10
  const rows = version === 1 ? 13 : 14
  const spans = version === 1 ? MAX1_SPANS : MAX2_SPANS
  const canvas = newCanvas(columns * cellSize, rows * cellSize)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  for (const span of spans) {
    for (let i = 0; i < span.count; i++) {
      const left = (span.column + i) * cellSize
      const top = span.row * cellSize
      const pose = span.singleFrame !== undefined
        ? sampleKeys(span.keys, Math.min(span.singleFrame, span.keys.length - 1), span.keys.length, false)
        : sampleKeys(span.keys, i, span.count, span.loop)
      const view = span.view ?? span.facing
      const skeleton = poseSkeleton(pose, view)
      const grip = skeletonGrip(skeleton, pose, span.facing, cellSize)
      const weapon = includeWeapons && span.weapon && grip.visible ? span.weapon : undefined

      if (weapon && span.facing === 'up') drawWeaponProp(ctx, weapon, grip, left, top, cellSize)
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, cellSize, cellSize)
      ctx.clip()
      drawChibiGuideMannequin(ctx, skeleton, view, left, top, cellSize)
      ctx.restore()
      if (weapon && span.facing !== 'up') drawWeaponProp(ctx, weapon, grip, left, top, cellSize)
    }
  }

  crispAlpha(canvas)
  return canvas
}

export function maxPoseGuide(version: 1 | 2, includeWeapons: boolean): Promise<File> {
  const name = version === 1 ? 'max-plus-1-guide.png' : 'max-plus-2-guide.png'
  return canvasPng(renderMaxPoseGuideCanvas(version, includeWeapons, AI_GUIDE_CELL), name)
}

/** The view a direction is drawn in: the left-hand views as they are, the right-hand ones as their mirror image. */
export interface DirectionView { view: GuideView; mirror: boolean }

/**
 * The eight compass directions, 0 = south (toward the viewer), then clockwise through west and north to south-east.
 * A diagonal was once drawn as the profile or the back view pushed a little forward, which said nothing of the turn.
 */
export const COMPASS_VIEWS: readonly DirectionView[] = [
  { view: 'down', mirror: false }, { view: 'downLeft', mirror: false }, { view: 'left', mirror: false }, { view: 'upLeft', mirror: false },
  { view: 'up', mirror: false }, { view: 'upLeft', mirror: true }, { view: 'left', mirror: true }, { view: 'downLeft', mirror: true },
]

/** Draws a mannequin into one cell of a guide, clipped to the cell and mirrored for a right-hand view. */
export function drawGuideCell(ctx: CanvasRenderingContext2D, skeleton: Skeleton, direction: DirectionView, left: number, top: number, cellSize: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, cellSize, cellSize)
  ctx.clip()
  if (direction.mirror) {
    ctx.translate(left + cellSize, top)
    ctx.scale(-1, 1)
    drawChibiGuideMannequin(ctx, skeleton, direction.view, 0, 0, cellSize)
  } else {
    drawChibiGuideMannequin(ctx, skeleton, direction.view, left, top, cellSize)
  }
  ctx.restore()
}

export interface Hd2dGridRowSpec {
  action: 'idle' | 'walk' | 'run' | 'attack'
  /** 0=S, 1=SW, 2=W, 3=NW, 4=N, 5=NE, 6=E, 7=SE */
  direction: number
}

/**
 * Renders a transparent 2× (128px/cell) HD-2D chibi mannequin pose guide for standard HD-2D sheet layouts
 * (4 directions, 8 directions, 4 actions, Atlas 6×13, Atlas 10×14).
 */
export function renderHd2dGridPoseGuide(rows: readonly Hd2dGridRowSpec[], columns: number): Promise<File> {
  const cellSize = AI_GUIDE_CELL
  const canvas = newCanvas(columns * cellSize, rows.length * cellSize)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  rows.forEach((spec, r) => {
    const keys = spec.action === 'idle' ? MOTIONS.idle
      : spec.action === 'walk' ? MOTIONS.walk
      : spec.action === 'run' ? MOTIONS.run
      : MOTIONS.slash
    const loop = spec.action !== 'attack'
    const direction = COMPASS_VIEWS[spec.direction] ?? COMPASS_VIEWS[0]!
    for (let c = 0; c < columns; c++) {
      const skeleton = poseSkeleton(sampleKeys(keys, c, columns, loop), direction.view)
      drawGuideCell(ctx, skeleton, direction, c * cellSize, r * cellSize, cellSize)
    }
  })

  crispAlpha(canvas)
  return canvasPng(canvas, `hd2d-guide-${columns}x${rows.length}.png`)
}
