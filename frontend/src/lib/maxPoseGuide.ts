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
import { GROUND_LINE, poseSkeleton, sampleKeys, skeletonGrip, type Facing, type Skeleton } from './customActions/poses'
import { defaultVariantId, drawWeapon, variantById, weaponLength } from './customActions/weapons'
import { canvasPng, crispAlpha, newCanvas } from './reskinPresets/render'

const CELL = 64
/** AI reference pose guides render at 2× cell size (128×128 per cell) so faces, eyes, and limbs read crisply. */
const AI_GUIDE_CELL = 128

const CHIBI_FILL = '#e8c468'
const CHIBI_SHADE = '#c4983a'
const CHIBI_LINE = '#261a0e'
const CHIBI_EYE = '#1b1108'

/**
 * Draws an HD-2D JRPG chibi-proportioned gold mannequin (~2.8 heads tall, filling ~84% of the cell)
 * with a large, clearly readable head and dark pixel eye markers indicating exact facing direction.
 * Gives image models generous head/face proportions so generated sprites have crisp, readable faces.
 */
export function drawChibiGuideMannequin(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  facing: Facing,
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

  // Far limbs behind torso
  strokeSegment(hpB, kB, limbW, CHIBI_SHADE)
  strokeSegment(kB, fB, limbW, CHIBI_SHADE)
  strokeSegment(sB, eB, limbW * 0.9, CHIBI_SHADE)
  strokeSegment(eB, hB, limbW * 0.9, CHIBI_SHADE)

  // Compact JRPG chibi torso
  strokeSegment(hip, neck, torsoW, CHIBI_FILL)

  // Near limbs
  strokeSegment(hpF, kF, limbW, CHIBI_FILL)
  strokeSegment(kF, fF, limbW, CHIBI_FILL)
  strokeSegment(sF, eF, limbW * 0.9, CHIBI_FILL)
  strokeSegment(eF, hF, limbW * 0.9, CHIBI_FILL)

  // Large readable chibi head with crisp outline
  ctx.beginPath()
  ctx.arc(headCenter.x, headCenter.y, headR, 0, Math.PI * 2)
  ctx.fillStyle = facing === 'up' ? CHIBI_SHADE : CHIBI_FILL
  ctx.fill()
  ctx.lineWidth = outlineW
  ctx.strokeStyle = CHIBI_LINE
  ctx.stroke()

  // Clear dark pixel eye markers showing exact facing angle (omitted on back view)
  const eyeW = Math.max(1.5, cellSize * 0.032)
  const eyeH = Math.max(2.5, cellSize * 0.055)
  ctx.fillStyle = CHIBI_EYE
  if (facing === 'down') {
    const eyeY = headCenter.y + headR * 0.06
    ctx.fillRect(Math.round(headCenter.x - headR * 0.42 - eyeW / 2), Math.round(eyeY - eyeH / 2), Math.round(eyeW), Math.round(eyeH))
    ctx.fillRect(Math.round(headCenter.x + headR * 0.42 - eyeW / 2), Math.round(eyeY - eyeH / 2), Math.round(eyeW), Math.round(eyeH))
  } else if (facing === 'left') {
    const eyeY = headCenter.y + headR * 0.06
    ctx.fillRect(Math.round(headCenter.x - headR * 0.56 - eyeW / 2), Math.round(eyeY - eyeH / 2), Math.round(eyeW), Math.round(eyeH))
  }
}

interface GuideSpan {
  row: number
  column: number
  count: number
  keys: readonly PoseKey[]
  facing: Facing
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
  { row: 11, column: 0, count: 6, keys: MOTIONS.run, facing: 'left', loop: true },
  // Row 13: run up-left (6f)
  { row: 12, column: 0, count: 6, keys: MOTIONS.run, facing: 'up', loop: true },
  // Row 14: walk up-left (6f)
  { row: 13, column: 0, count: 6, keys: MOTIONS.walk, facing: 'up', loop: true },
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
      const skeleton = poseSkeleton(pose, span.facing)
      const grip = skeletonGrip(skeleton, pose, span.facing, cellSize)
      const weapon = includeWeapons && span.weapon && grip.visible ? span.weapon : undefined

      if (weapon && span.facing === 'up') drawWeaponProp(ctx, weapon, grip, left, top, cellSize)
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, cellSize, cellSize)
      ctx.clip()
      drawChibiGuideMannequin(ctx, skeleton, span.facing, left, top, cellSize)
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
    let facing: Facing = 'down'
    let mirror = false
    let leanShift = 0
    if (spec.direction === 4) facing = 'up'
    else if (spec.direction === 2) facing = 'left'
    else if (spec.direction === 6) { facing = 'left'; mirror = true }
    else if (spec.direction === 1) { facing = 'left'; leanShift = -0.05 }
    else if (spec.direction === 7) { facing = 'left'; mirror = true; leanShift = -0.05 }
    else if (spec.direction === 3) { facing = 'up'; leanShift = -0.08 }
    else if (spec.direction === 5) { facing = 'up'; mirror = true; leanShift = -0.08 }

    for (let c = 0; c < columns; c++) {
      const left = c * cellSize
      const top = r * cellSize
      const rawPose = sampleKeys(keys, c, columns, loop)
      const pose = leanShift ? { ...rawPose, x: rawPose.x + leanShift } : rawPose
      const skeleton = poseSkeleton(pose, facing)
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, cellSize, cellSize)
      ctx.clip()
      if (mirror) {
        ctx.translate(left + cellSize, top)
        ctx.scale(-1, 1)
        drawChibiGuideMannequin(ctx, skeleton, facing, 0, 0, cellSize)
      } else {
        drawChibiGuideMannequin(ctx, skeleton, facing, left, top, cellSize)
      }
      ctx.restore()
    }
  })

  crispAlpha(canvas)
  return canvasPng(canvas, `hd2d-guide-${columns}x${rows.length}.png`)
}
