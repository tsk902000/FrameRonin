/** Draws the compact mannequin source sheet of a preset: gold mannequin poses plus held props, crisp alpha. */
import { drawMannequin, poseSkeleton, sampleKeys, skeletonGrip, type Facing, type Grip, type Skeleton } from '../customActions/poses'
import { defaultVariantId, drawWeapon, variantById, weaponLength } from '../customActions/weapons'
import { compactSize, type MannequinPreset, type PresetClip, type PresetProp } from './presets'

export interface CellPose {
  skeleton: Skeleton
  grip: Grip
  facing: Facing
  /** Square figure box inside the cell (cell-local pixels). */
  figure: { left: number; top: number; size: number }
}

/** Opaque threshold used for hard pixel-art edges. */
const ALPHA_CUT = 112
const ROD = { light: '#c99a5b', dark: '#6b4524', reel: '#9aa3ad', line: '#22170e' }
const PICK = { head: '#a9b3bd', edge: '#eef3f7', shaft: '#8a5a2b', line: '#22170e' }

export function cellPose(preset: MannequinPreset, clip: PresetClip, frame: number): CellPose {
  const size = Math.min(preset.cellWidth, preset.cellHeight)
  const pose = sampleKeys(clip.keys, frame, clip.frames, clip.loop)
  const skeleton = poseSkeleton(pose, clip.facing)
  return {
    skeleton, facing: clip.facing,
    grip: skeletonGrip(skeleton, pose, clip.facing, size),
    figure: { left: Math.floor((preset.cellWidth - size) / 2), top: preset.cellHeight - size, size },
  }
}

export function propLength(prop: PresetProp, figure: number): number {
  if (prop === 'pickaxe') return Math.max(6, figure * 0.62 * 0.72)
  if (prop === 'rod') return Math.max(8, figure * 0.62 * 0.95)
  return weaponLength(prop, figure)
}

/** Tool tip (cell-local pixels) along the grip direction, clamped inside the cell like the clipped drawing. */
export function propTip(preset: MannequinPreset, pose: CellPose, prop: PresetProp): { x: number; y: number } {
  const length = propLength(prop, pose.figure.size)
  const x = pose.figure.left + pose.grip.x + Math.sin(pose.grip.angle) * length
  const y = pose.figure.top + pose.grip.y - Math.cos(pose.grip.angle) * length
  return { x: Math.max(0, Math.min(preset.cellWidth - 1, x)), y: Math.max(0, Math.min(preset.cellHeight - 1, y)) }
}

function outlined(ctx: CanvasRenderingContext2D, draw: () => void, fill: string, outline: string, width: number) {
  ctx.beginPath()
  draw()
  ctx.lineWidth = width + 1
  ctx.strokeStyle = outline
  ctx.stroke()
  ctx.lineWidth = width
  ctx.strokeStyle = fill
  ctx.stroke()
}

/** Rod and pickaxe follow the weapon convention: grip at the origin, pointing toward -y. */
function drawTool(ctx: CanvasRenderingContext2D, prop: 'pickaxe' | 'rod', length: number) {
  ctx.lineCap = 'round'
  if (prop === 'rod') {
    outlined(ctx, () => { ctx.moveTo(0, length * 0.18); ctx.lineTo(0, -length) }, ROD.light, ROD.line, Math.max(1, length / 26))
    ctx.fillStyle = ROD.reel
    ctx.fillRect(-Math.max(1, length / 18), length * 0.02, Math.max(2, length / 9), Math.max(2, length / 9))
    return
  }
  outlined(ctx, () => { ctx.moveTo(0, length * 0.15); ctx.lineTo(0, -length) }, PICK.shaft, PICK.line, Math.max(1, length / 14))
  outlined(ctx, () => {
    ctx.moveTo(-length * 0.42, -length * 0.82)
    ctx.quadraticCurveTo(0, -length * 1.08, length * 0.42, -length * 0.82)
  }, PICK.head, PICK.line, Math.max(1.5, length / 10))
  ctx.fillStyle = PICK.edge
  ctx.fillRect(-length * 0.42, -length * 0.84, Math.max(1, length / 16), Math.max(1, length / 16))
}

function drawPropAt(ctx: CanvasRenderingContext2D, preset: MannequinPreset, prop: PresetProp, pose: CellPose, left: number, top: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, preset.cellWidth, preset.cellHeight)
  ctx.clip()
  ctx.translate(left + pose.figure.left + pose.grip.x, top + pose.figure.top + pose.grip.y)
  ctx.rotate(pose.grip.angle)
  if (pose.grip.mirror) ctx.scale(-1, 1)
  const length = propLength(prop, pose.figure.size)
  if (prop === 'pickaxe' || prop === 'rod') drawTool(ctx, prop, length)
  else drawWeapon(ctx, variantById(defaultVariantId(prop))!, length)
  ctx.restore()
}

function drawCell(ctx: CanvasRenderingContext2D, preset: MannequinPreset, clip: PresetClip, frame: number, left: number, top: number) {
  const pose = cellPose(preset, clip, frame)
  const prop = clip.prop && pose.grip.visible ? clip.prop : undefined
  if (prop && pose.facing === 'up') drawPropAt(ctx, preset, prop, pose, left, top)
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, preset.cellWidth, preset.cellHeight)
  ctx.clip()
  drawMannequin(ctx, pose.skeleton, pose.facing, left + pose.figure.left, top + pose.figure.top, pose.figure.size)
  ctx.restore()
  if (prop && pose.facing !== 'up') drawPropAt(ctx, preset, prop, pose, left, top)
}

export function crispAlpha(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas unavailable')
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] >= ALPHA_CUT ? 255 : 0
  ctx.putImageData(image, 0, 0)
}

export function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** Compact sheet: one clip per row, unused cells stay transparent. */
export function renderCompactSheet(preset: MannequinPreset): HTMLCanvasElement {
  const { width, height } = compactSize(preset)
  const canvas = newCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  preset.clips.forEach((clip, row) => {
    for (let frame = 0; frame < clip.frames; frame++) drawCell(ctx, preset, clip, frame, frame * preset.cellWidth, row * preset.cellHeight)
  })
  crispAlpha(canvas)
  return canvas
}

export function canvasPng(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new Error('PNG encoding failed')), 'image/png'))
}
