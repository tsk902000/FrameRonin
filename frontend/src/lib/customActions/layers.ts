import { decodeBoundedRaster } from '../rasterDimensions'
import { catalogAction, type AtlasRow } from './jobs'
import { frameGrip, type Grip } from './poses'
import { NO_ADJUST, type WeaponConfig } from './result'
import { drawWeapon, variantById, weaponLength, type WeaponVariant } from './weapons'

/** Resolves the weapon drawn for an action, or undefined for an empty hand. */
export type VariantResolver = (actionId: string) => WeaponVariant | undefined

export interface LayerSet { back: HTMLCanvasElement; weapon: HTMLCanvasElement; front: HTMLCanvasElement; composite: HTMLCanvasElement }

export function assignedVariant(config: WeaponConfig): VariantResolver {
  return actionId => config.enabled ? variantById(config.assignments[actionId]) : undefined
}

/** Pose-derived grips with the per-action nudge and any manual per-frame override applied. */
export function actionGrips(row: AtlasRow, cell: number, config: WeaponConfig): Grip[] {
  const action = catalogAction(row.id)
  const adjust = config.adjust[row.id] ?? NO_ADJUST
  const manual = config.frameGrips[row.id] ?? {}
  return Array.from({ length: row.frames }, (_, frame) => {
    const grip = frameGrip(action.motion, action.facing, frame, row.frames, action.loop, cell)
    const point = manual[frame]
    return {
      ...grip,
      x: point ? point[0] : grip.x + adjust.dx,
      y: point ? point[1] : grip.y + adjust.dy,
      angle: grip.angle + adjust.rot * Math.PI / 180,
    }
  })
}

export function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  return ctx
}

export async function loadCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 64_000_000)
  try {
    const canvas = newCanvas(bitmap.width, bitmap.height)
    context(canvas).drawImage(bitmap, 0, 0)
    return canvas
  } finally { bitmap.close() }
}

/** Hard alpha keeps rotated weapon edges crisp like the surrounding pixel art. */
function crispAlpha(canvas: HTMLCanvasElement) {
  const ctx = context(canvas)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = image.data
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= 112 ? 255 : 0
  ctx.putImageData(image, 0, 0)
}

export function drawWeaponAt(ctx: CanvasRenderingContext2D, variant: WeaponVariant, grip: Grip, cell: number, left: number, top: number, scale: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, cell, cell)
  ctx.clip()
  ctx.translate(left + grip.x, top + grip.y)
  ctx.rotate(grip.angle)
  if (grip.mirror) ctx.scale(-1, 1)
  drawWeapon(ctx, variant, weaponLength(variant.type, cell) * scale)
  ctx.restore()
}

export function buildWeaponLayer(width: number, height: number, rows: readonly AtlasRow[], cell: number, config: WeaponConfig, resolve: VariantResolver): HTMLCanvasElement {
  const canvas = newCanvas(width, height)
  const ctx = context(canvas)
  rows.forEach((row, r) => {
    const variant = resolve(row.id)
    if (!variant) return
    const scale = (config.adjust[row.id] ?? NO_ADJUST).scale
    actionGrips(row, cell, config).forEach((grip, frame) => {
      if (grip.visible) drawWeaponAt(ctx, variant, grip, cell, frame * cell, r * cell, scale)
    })
  })
  crispAlpha(canvas)
  return canvas
}

/** Copies the character pixels around each grip so the hand overlaps the weapon handle. */
export function buildFrontLayer(back: HTMLCanvasElement, rows: readonly AtlasRow[], cell: number, config: WeaponConfig, resolve: VariantResolver): HTMLCanvasElement {
  const canvas = newCanvas(back.width, back.height)
  const ctx = context(canvas)
  if (config.handRadius <= 0) return canvas
  rows.forEach((row, r) => {
    if (!resolve(row.id)) return
    actionGrips(row, cell, config).forEach((grip, frame) => {
      if (!grip.visible) return
      const left = frame * cell, top = r * cell
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, cell, cell)
      ctx.clip()
      ctx.beginPath()
      ctx.arc(left + grip.x, top + grip.y, config.handRadius, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(back, 0, 0)
      ctx.restore()
    })
  })
  crispAlpha(canvas)
  return canvas
}

export function compositeLayers(back: HTMLCanvasElement, weapon: HTMLCanvasElement, front: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = newCanvas(back.width, back.height)
  const ctx = context(canvas)
  ctx.drawImage(back, 0, 0)
  ctx.drawImage(weapon, 0, 0)
  ctx.drawImage(front, 0, 0)
  return canvas
}

export function buildLayers(back: HTMLCanvasElement, rows: readonly AtlasRow[], cell: number, config: WeaponConfig, resolve: VariantResolver = assignedVariant(config)): LayerSet {
  const weapon = buildWeaponLayer(back.width, back.height, rows, cell, config, resolve)
  const front = buildFrontLayer(back, rows, cell, config, resolve)
  return { back, weapon, front, composite: compositeLayers(back, weapon, front) }
}

export function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], name, { type: 'image/png' }))
    : reject(new Error('PNG encoding failed')), 'image/png'))
}

/**
 * Flips every frame of one action row left-right inside its own cell, for an action the model drew facing the wrong
 * way. Frames stand centred in their cells, so the feet stay where they were.
 */
export async function mirrorRow(file: File, row: number, frames: number, cell: number): Promise<File> {
  const source = await loadCanvas(file)
  const canvas = newCanvas(source.width, source.height)
  const ctx = context(canvas)
  ctx.drawImage(source, 0, 0)
  ctx.clearRect(0, row * cell, frames * cell, cell)
  for (let frame = 0; frame < frames; frame++) {
    ctx.setTransform(-1, 0, 0, 1, (frame + 1) * cell, row * cell)
    ctx.drawImage(source, frame * cell, row * cell, cell, cell, 0, 0, cell, cell)
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  return canvasFile(canvas, file.name)
}

/** Crops whole action rows (one row per action) for the sequence ZIP. */
export function actionRowCanvas(source: HTMLCanvasElement, row: AtlasRow, index: number, cell: number): HTMLCanvasElement {
  const canvas = newCanvas(row.frames * cell, cell)
  context(canvas).drawImage(source, 0, index * cell, row.frames * cell, cell, 0, 0, row.frames * cell, cell)
  return canvas
}
