import { decodeBoundedRaster } from '../rasterDimensions'
import { crispAlpha } from '../reskinPresets/render'
import { CATALOG_BY_ID, weaponTypeOf, type CatalogAction } from './catalog'
import { drawMannequin, poseSkeleton, samplePose, type Facing } from './poses'

export interface AtlasRow { id: string; frames: number }
export interface JobPlan { key: string; rows: AtlasRow[]; columns: number }
export interface GenerationSettings { description: string; background: string; backgroundName: string; weaponMode: boolean }

export const GUIDE_CELL = 128
export const MAX_JOB_ROWS = 8
export const MAX_SELECTED = 64
export const CELL_SIZES = [64, 96, 128] as const

export function catalogAction(id: string): CatalogAction {
  const action = CATALOG_BY_ID.get(id)
  if (!action) throw new Error(`Unknown action ${id}`)
  return action
}

/** Splits the selected rows into generation jobs. Small selections stay a single combined sheet. */
export function planJobs(rows: readonly AtlasRow[], rowsPerJob: number, perAction: boolean): JobPlan[] {
  const size = perAction ? 1 : Math.max(1, Math.min(MAX_JOB_ROWS, Math.round(rowsPerJob)))
  const plans: JobPlan[] = []
  for (let start = 0; start < rows.length; start += size) {
    const chunk = rows.slice(start, start + size)
    plans.push({ key: chunk.map(row => `${row.id}x${row.frames}`).join('-'), rows: chunk, columns: Math.max(...chunk.map(row => row.frames)) })
  }
  return plans
}

export function totalFrames(rows: readonly AtlasRow[]): number {
  return rows.reduce((sum, row) => sum + row.frames, 0)
}

async function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png'))
  return new File([blob], name, { type: 'image/png' })
}

function guideCell(ctx: CanvasRenderingContext2D, row: AtlasRow, column: number, rowIndex: number) {
  if (column >= row.frames) return
  const action = catalogAction(row.id)
  const left = column * GUIDE_CELL, top = rowIndex * GUIDE_CELL
  const pose = samplePose(action.motion, column, row.frames, action.loop)
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, GUIDE_CELL, GUIDE_CELL)
  ctx.clip()
  drawMannequin(ctx, poseSkeleton(pose, action.facing), action.facing, left, top, GUIDE_CELL)
  ctx.restore()
}

/** Renders a clean transparent gold mannequin pose guide (no grid borders or beige boxes that AI could copy). */
export async function renderGuide(plan: JobPlan): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = plan.columns * GUIDE_CELL
  canvas.height = plan.rows.length * GUIDE_CELL
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  plan.rows.forEach((row, r) => {
    for (let c = 0; c < plan.columns; c++) guideCell(ctx, row, c, r)
  })
  crispAlpha(canvas)
  return canvasFile(canvas, `pose-guide-${plan.columns}x${plan.rows.length}.png`)
}

const FACING_TEXT: Record<Facing, string> = {
  down: 'facing the viewer', left: 'facing left in profile', up: 'facing away from the viewer',
}

function rowLine(row: AtlasRow, index: number, columns: number, settings: GenerationSettings) {
  const action = catalogAction(row.id)
  const weapon = weaponTypeOf(action)
  const held = weapon && !settings.weaponMode ? `, holding a ${weapon} in the leading hand` : ''
  const empty = row.frames < columns ? `; leave columns ${row.frames + 1}–${columns} empty` : ''
  const span = row.frames > 1 ? `columns 1–${row.frames}` : 'column 1'
  return `Row ${index + 1} — ${action.names.en}: ${action.prompt}${held}; ${FACING_TEXT[action.facing]}; ${action.loop ? 'seamless loop' : 'plays once'}; ${row.frames} frame${row.frames > 1 ? 's' : ''} in ${span}${empty}.`
}

/** Original prompt for one combined action sheet. */
export function jobPrompt(plan: JobPlan, settings: GenerationSettings, hasReference: boolean): string {
  const character = settings.description.trim() || (hasReference ? 'match the character in the appearance reference' : 'an original adventurer in simple travel clothes')
  return [
    `Create one pixel-art sprite sheet of a single game character with exactly ${plan.columns} columns and ${plan.rows.length} rows of equal square cells (aspect ratio ${plan.columns}:${plan.rows.length}) and no outer margin.`,
    `Character: ${character}.`,
    'Reference 1 is a pose guide. Each cell shows a gold mannequin in the exact pose, facing direction, scale and foot position for that frame. Replace every mannequin with the character and keep its pose, scale, foot position and cell placement. Do not copy the mannequin, its gold colour or the guide borders.',
    hasReference ? 'Reference 2 shows the character’s appearance. Keep the face, hair, costume, colours and proportions identical in every frame.' : '',
    'Time runs left to right in each row:',
    ...plan.rows.map((row, index) => rowLine(row, index, plan.columns, settings)),
    settings.weaponMode ? 'Draw every frame with empty hands. Close the leading hand as if gripping a handle, but draw no weapon, staff, bow, arrow or held prop; weapons are added later as a separate layer.' : '',
    `Fill every empty area and unused cell with a flat, uniform ${settings.backgroundName} (${settings.background}) background.`,
    'No text, numbers, labels, grid lines, borders, cast shadows, scenery or effects. Keep crisp pixel-art edges, one consistent palette and the same character size in every cell.',
  ].filter(Boolean).join('\n')
}

export interface NormalizedJob { file: File; aspectWarning: boolean }

function drawCellResampled(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sx: number, sy: number, sw: number, sh: number,
  dx: number, dy: number, dw: number, dh: number,
  tmp: HTMLCanvasElement,
  tmpCtx: CanvasRenderingContext2D,
) {
  if (sw > dw * 1.5 || sh > dh * 1.5) {
    tmp.width = dw
    tmp.height = dh
    tmpCtx.clearRect(0, 0, dw, dh)
    tmpCtx.imageSmoothingEnabled = true
    tmpCtx.imageSmoothingQuality = 'high'
    tmpCtx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh)
    const imgData = tmpCtx.getImageData(0, 0, dw, dh)
    const px = imgData.data
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3]! < 128) {
        px[i] = 0; px[i + 1] = 0; px[i + 2] = 0; px[i + 3] = 0
      } else {
        px[i + 3] = 255
      }
    }
    tmpCtx.putImageData(imgData, 0, 0)
    ctx.drawImage(tmp, dx, dy)
  } else {
    ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
  }
}

/** Slices a generated image into the job grid and resamples each used cell cleanly to the output cell size. */
export async function normalizeJobImage(file: File, plan: JobPlan, cell: number): Promise<NormalizedJob> {
  const image = await decodeBoundedRaster(file, 40 * 1024 * 1024, 40_000_000)
  try {
    const rows = plan.rows.length, columns = plan.columns
    if (image.width < columns || image.height < rows) throw new Error('Image too small for the action grid')
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = rows * cell
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.imageSmoothingEnabled = false

    const cellAspect = (image.width / columns) / (image.height / rows)
    const exactSquare = Math.abs(cellAspect - 1) <= 0.02
    const tmp = document.createElement('canvas')
    const tmpCtx = tmp.getContext('2d', { willReadFrequently: true })!

    if (exactSquare) {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < plan.rows[row].frames; col++) {
          const x = Math.round(col * image.width / columns), y = Math.round(row * image.height / rows)
          const w = Math.round((col + 1) * image.width / columns) - x, h = Math.round((row + 1) * image.height / rows) - y
          drawCellResampled(ctx, image, x, y, w, h, col * cell, row * cell, cell, cell, tmp, tmpCtx)
        }
      }
    } else {
      // Non-square cell aspect ratio: preserve sprite proportions with ONE uniform scale across the whole sheet
      // and bottom-center alignment inside each square cell so wide frames never squash or shrink.
      const cellW = image.width / columns
      const cellH = image.height / rows
      const uniformScale = Math.min(cell / Math.max(1, cellW), cell / Math.max(1, cellH))
      const dw = Math.max(1, Math.round(cellW * uniformScale))
      const dh = Math.max(1, Math.round(cellH * uniformScale))
      const padX = Math.floor((cell - dw) / 2)
      const padY = cell - dh

      // Preserve opaque backdrop if present so background keying stays seamless inside padded margins.
      const sample = document.createElement('canvas')
      sample.width = 1; sample.height = 1
      const sctx = sample.getContext('2d')!
      sctx.drawImage(image, 0, 0, 1, 1, 0, 0, 1, 1)
      const corner = sctx.getImageData(0, 0, 1, 1).data
      if (corner[3]! >= 240) {
        ctx.fillStyle = `rgb(${corner[0]}, ${corner[1]}, ${corner[2]})`
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < plan.rows[row].frames; col++) {
            ctx.fillRect(col * cell, row * cell, cell, cell)
          }
        }
      }

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < plan.rows[row].frames; col++) {
          const x = Math.round(col * image.width / columns), y = Math.round(row * image.height / rows)
          const w = Math.round((col + 1) * image.width / columns) - x, h = Math.round((row + 1) * image.height / rows) - y
          drawCellResampled(ctx, image, x, y, w, h, col * cell + padX, row * cell + padY, dw, dh, tmp, tmpCtx)
        }
      }
    }

    const aspectWarning = Math.abs(image.width / image.height / (columns / rows) - 1) > 0.25
    return { file: await canvasFile(canvas, `actions-${plan.key.slice(0, 40)}.png`), aspectWarning }
  } finally {
    image.close()
  }
}

export interface AtlasPiece { plan: JobPlan; file: File }

/** Places every job row into the combined atlas: one row per action, one cell per frame. */
export async function assembleAtlas(rows: readonly AtlasRow[], cell: number, pieces: readonly AtlasPiece[]): Promise<File> {
  const columns = Math.max(1, ...rows.map(row => row.frames))
  const canvas = document.createElement('canvas')
  canvas.width = columns * cell
  canvas.height = rows.length * cell
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  const index = new Map(rows.map((row, i) => [row.id, i]))
  for (const piece of pieces) {
    const bitmap = await decodeBoundedRaster(piece.file, 64 * 1024 * 1024, 64_000_000)
    try {
      piece.plan.rows.forEach((row, r) => {
        const target = index.get(row.id)
        if (target !== undefined) ctx.drawImage(bitmap, 0, r * cell, row.frames * cell, cell, 0, target * cell, row.frames * cell, cell)
      })
    } finally { bitmap.close() }
  }
  return canvasFile(canvas, 'custom-actions-character.png')
}
