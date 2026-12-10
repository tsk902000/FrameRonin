import { HIDE, MOTIONS, type MotionKind, type PoseKey } from './motions'

export type Facing = 'down' | 'left' | 'up'
/** A facing, or a three-quarter view: the left profile turned halfway toward the viewer (down-left) or away (up-left). */
export type GuideView = Facing | 'downLeft' | 'upLeft'

/** Figure height as a fraction of the cell, and the foot baseline used by guides, anchors and pivots. */
export const FIGURE_SCALE = 0.62
export const GROUND_LINE = 0.92

export interface Pose {
  x: number; y: number; lean: number
  aF: number; eF: number; aB: number; eB: number
  hF: number; kF: number; hB: number; kB: number
  rot: number; w: number; sF: number; sB: number
}

interface Vec { x: number; y: number }

export interface Skeleton {
  head: Vec; neck: Vec; hip: Vec
  shoulderF: Vec; elbowF: Vec; handF: Vec; shoulderB: Vec; elbowB: Vec; handB: Vec
  hipF: Vec; kneeF: Vec; footF: Vec; hipB: Vec; kneeB: Vec; footB: Vec
  weapon: Vec
}

/** Weapon placement for one frame, in pixels relative to the cell origin. */
export interface Grip { x: number; y: number; angle: number; mirror: boolean; visible: boolean }

const LEN = { torso: 0.3, neck: 0.04, head: 0.085, upper: 0.17, fore: 0.15, thigh: 0.22, shin: 0.22, shoulder: 0.09, hip: 0.05 }
const FIELDS = ['x', 'y', 'lean', 'aF', 'eF', 'aB', 'eB', 'hF', 'kF', 'hB', 'kB', 'rot', 'w', 'sF', 'sB'] as const
const DEFAULTS = [0, 0, 0, 5, 12, -5, 12, 0, 2, 0, 2, 0, 0, 10, 10]
const rad = (degrees: number) => degrees * Math.PI / 180

function toPose(values: readonly number[]): Pose {
  return Object.fromEntries(FIELDS.map((field, i) => [field, values[i]])) as unknown as Pose
}

function filled(key: PoseKey) {
  return DEFAULTS.map((value, i) => key[i] ?? value)
}

function mix(a: PoseKey, b: PoseKey, t: number): Pose {
  const from = filled(a), to = filled(b)
  return toPose(from.map((value, i) => {
    if (i === 12 && (value === HIDE || to[i] === HIDE)) return t < 0.5 ? value : to[i]
    return value + (to[i] - value) * t
  }))
}

/** Samples a motion at a frame index so that loops wrap and one-shots end on the last key. */
export function samplePose(kind: MotionKind, frame: number, count: number, loop: boolean): Pose {
  return sampleKeys(MOTIONS[kind], frame, count, loop)
}

/** Same as samplePose for any list of key poses (used by the original reskin preset sheets). */
export function sampleKeys(keys: readonly PoseKey[], frame: number, count: number, loop: boolean): Pose {
  if (keys.length === 1 || count <= 1) return toPose(filled(keys[0]))
  const span = loop ? keys.length : keys.length - 1
  const position = loop ? frame / count * span : frame / (count - 1) * span
  const index = Math.min(Math.floor(position), span - (loop ? 0 : 1))
  const next = loop ? (index + 1) % keys.length : Math.min(index + 1, keys.length - 1)
  return mix(keys[index % keys.length], keys[next], position - index)
}

/** How much lower in the picture a point sits for each unit it is nearer the viewer. */
const DEPTH_DROP = 0.15
/** Sine and cosine of the 45° a three-quarter view is turned from the profile. */
const QUARTER_TURN = Math.SQRT1_2

function project(forward: number, down: number, lateral: number, view: GuideView): Vec {
  if (view === 'left') return { x: -forward, y: down }
  if (view === 'down') return { x: -lateral, y: down + forward * DEPTH_DROP }
  if (view === 'up') return { x: lateral, y: down - forward * DEPTH_DROP }
  // The profile turned toward the viewer or away: the near side of the body then shows beside the far side.
  const toward = view === 'downLeft' ? QUARTER_TURN : -QUARTER_TURN
  return { x: lateral * toward - forward * QUARTER_TURN, y: down + (forward * toward + lateral * QUARTER_TURN) * DEPTH_DROP }
}

function add(a: Vec, b: Vec, scale = 1): Vec {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale }
}

function limb(angle: number, spread: number, side: number, facing: GuideView): Vec {
  const a = rad(angle), s = rad(spread)
  return project(Math.sin(a) * Math.cos(s), Math.cos(a) * Math.cos(s), Math.sin(s) * side, facing)
}

function chain(base: Vec, first: number, second: number, spread: number, side: number, facing: GuideView, lengths: [number, number]) {
  const middle = add(base, limb(first, spread, side, facing), lengths[0])
  return [middle, add(middle, limb(second, spread, side, facing), lengths[1])] as const
}

function weaponVector(w: number, facing: GuideView): Vec {
  const a = rad(w)
  // Only the front and back views foreshorten a weapon; a three-quarter view swings it as the profile does.
  const v = facing === 'down' || facing === 'up' ? project(Math.sin(a) * 0.3, -Math.cos(a), Math.sin(a) * 0.6, facing) : { x: -Math.sin(a), y: -Math.cos(a) }
  const length = Math.hypot(v.x, v.y) || 1
  return { x: v.x / length, y: v.y / length }
}

/** Builds the mannequin in figure-height units relative to the ground point under the body. */
function rawSkeleton(pose: Pose, facing: GuideView): Skeleton {
  const hip = project(pose.x, pose.y - LEN.thigh - LEN.shin, 0, facing)
  const lean = rad(pose.lean)
  const torso = project(Math.sin(lean), -Math.cos(lean), 0, facing)
  const neck = add(hip, torso, LEN.torso)
  const head = add(neck, torso, LEN.neck + LEN.head)
  const shoulderF = add(neck, project(0, 0.02, LEN.shoulder, facing))
  const shoulderB = add(neck, project(0, 0.02, -LEN.shoulder, facing))
  const hipF = add(hip, project(0, 0, LEN.hip, facing))
  const hipB = add(hip, project(0, 0, -LEN.hip, facing))
  const arm: [number, number] = [LEN.upper, LEN.fore], leg: [number, number] = [LEN.thigh, LEN.shin]
  const [elbowF, handF] = chain(shoulderF, pose.aF, pose.aF + pose.eF, pose.sF, 1, facing, arm)
  const [elbowB, handB] = chain(shoulderB, pose.aB, pose.aB + pose.eB, pose.sB, -1, facing, arm)
  const [kneeF, footF] = chain(hipF, pose.hF, pose.hF - pose.kF, 4, 1, facing, leg)
  const [kneeB, footB] = chain(hipB, pose.hB, pose.hB - pose.kB, 4, -1, facing, leg)
  return { head, neck, hip, shoulderF, elbowF, handF, shoulderB, elbowB, handB, hipF, kneeF, footF, hipB, kneeB, footB, weapon: weaponVector(pose.w, facing) }
}

function transform(skeleton: Skeleton, pivot: Vec, angle: number, shift: Vec): Skeleton {
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const move = (p: Vec) => ({ x: pivot.x + (p.x - pivot.x) * cos - (p.y - pivot.y) * sin + shift.x, y: pivot.y + (p.x - pivot.x) * sin + (p.y - pivot.y) * cos + shift.y })
  const entries = Object.entries(skeleton).map(([key, p]) => [key, key === 'weapon' ? { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos } : move(p)])
  return Object.fromEntries(entries) as Skeleton
}

/** Rotates lying poses about the hip and keeps every joint on or above the ground line. */
export function poseSkeleton(pose: Pose, facing: GuideView): Skeleton {
  const raw = rawSkeleton(pose, facing)
  const angle = rad(facing === 'down' ? pose.rot : -pose.rot)
  const rotated = transform(raw, raw.hip, angle, { x: 0, y: 0 })
  const points = Object.entries(rotated).filter(([key]) => key !== 'weapon').map(([, p]) => p.y)
  const lowest = Math.max(...points, rotated.head.y + LEN.head)
  const lying = Math.abs(pose.rot) >= 30 && pose.y >= 0
  const lift = lying ? -lowest + 0.02 : lowest > 0 ? -lowest : 0
  return lift ? transform(rotated, rotated.hip, 0, { x: 0, y: lift }) : rotated
}

/** Converts a skeleton to a weapon grip in cell pixels. */
export function skeletonGrip(skeleton: Skeleton, pose: Pose, facing: Facing, cell: number): Grip {
  const height = cell * FIGURE_SCALE
  return {
    x: cell / 2 + skeleton.handF.x * height,
    y: cell * GROUND_LINE + skeleton.handF.y * height,
    angle: Math.atan2(skeleton.weapon.x, -skeleton.weapon.y),
    mirror: facing !== 'up',
    visible: pose.w !== HIDE,
  }
}

export function frameGrip(kind: MotionKind, facing: Facing, frame: number, count: number, loop: boolean, cell: number): Grip {
  const pose = samplePose(kind, frame, count, loop)
  return skeletonGrip(poseSkeleton(pose, facing), pose, facing, cell)
}

/** Motions that take the figure off the ground: a jump, a hop or a hover. A run's stride stays on the ground line. */
const AIRBORNE: ReadonlySet<MotionKind> = new Set<MotionKind>(['jump', 'backstep', 'cheer', 'victory', 'hover'])

/**
 * How many cell pixels a frame's lowest joint is above the ground line while the figure is in the air. The crouch
 * before a jump tucks the mannequin's feet up as well, yet stands on the ground: only a frame whose body is raised
 * counts.
 */
export function frameLift(kind: MotionKind, view: GuideView, frame: number, count: number, loop: boolean, cell: number): number {
  if (!AIRBORNE.has(kind)) return 0
  const pose = samplePose(kind, frame, count, loop)
  if (pose.y >= 0) return 0
  const joints = Object.entries(poseSkeleton(pose, view)).filter(([key]) => key !== 'weapon').map(([, joint]) => joint.y)
  return Math.max(0, -Math.max(...joints)) * cell * FIGURE_SCALE
}

const PALETTE = { body: '#e3b341', far: '#b8892a', line: '#5b3d0b', eye: '#3b2a0a' }

function stroke(ctx: CanvasRenderingContext2D, points: Vec[], width: number, color: string) {
  ctx.beginPath()
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))
  ctx.lineWidth = width + Math.max(1, width * 0.35)
  ctx.strokeStyle = PALETTE.line
  ctx.stroke()
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

function drawHead(ctx: CanvasRenderingContext2D, center: Vec, radius: number, facing: GuideView) {
  ctx.beginPath()
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = PALETTE.body
  ctx.fill()
  ctx.lineWidth = Math.max(1, radius * 0.25)
  ctx.strokeStyle = PALETTE.line
  ctx.stroke()
  ctx.fillStyle = PALETTE.eye
  const eye = Math.max(1, radius * 0.18)
  if (facing === 'left') ctx.fillRect(center.x - radius * 0.55, center.y - eye, eye, eye * 2)
  if (facing === 'down') [-0.38, 0.38].forEach(offset => ctx.fillRect(center.x + offset * radius - eye / 2, center.y - eye, eye, eye * 2))
  if (facing === 'downLeft') [-0.62, -0.05].forEach(offset => ctx.fillRect(center.x + offset * radius - eye / 2, center.y - eye, eye, eye * 2))
}

/** Draws the gold mannequin into a cell whose top-left corner is (left, top). */
export function drawMannequin(ctx: CanvasRenderingContext2D, skeleton: Skeleton, facing: GuideView, left: number, top: number, cell: number) {
  const height = cell * FIGURE_SCALE
  const at = (p: Vec) => ({ x: left + cell / 2 + p.x * height, y: top + cell * GROUND_LINE + p.y * height })
  const s = Object.fromEntries(Object.entries(skeleton).map(([key, p]) => [key, key === 'weapon' ? p : at(p)])) as Skeleton
  const limbWidth = Math.max(1.5, height * 0.075), torsoWidth = Math.max(2.5, height * 0.13)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const armB = [s.shoulderB, s.elbowB, s.handB], armF = [s.shoulderF, s.elbowF, s.handF]
  const legB = [s.hipB, s.kneeB, s.footB], legF = [s.hipF, s.kneeF, s.footF]
  // Seen from the side or in three-quarter view, the far limbs lie behind the body and the near ones in front of it.
  const turned = facing !== 'down' && facing !== 'up'
  const far = turned ? PALETTE.far : PALETTE.body
  if (facing !== 'down') { stroke(ctx, armB, limbWidth, far); if (facing === 'up') stroke(ctx, armF, limbWidth, PALETTE.body) }
  stroke(ctx, legB, limbWidth, far)
  if (!turned) stroke(ctx, legF, limbWidth, PALETTE.body)
  stroke(ctx, [s.hip, s.neck], torsoWidth, PALETTE.body)
  drawHead(ctx, s.head, height * LEN.head, facing)
  if (turned) stroke(ctx, legF, limbWidth, PALETTE.body)
  if (facing === 'down') stroke(ctx, armB, limbWidth, PALETTE.body)
  if (facing !== 'up') stroke(ctx, armF, limbWidth, PALETTE.body)
  ctx.restore()
}
