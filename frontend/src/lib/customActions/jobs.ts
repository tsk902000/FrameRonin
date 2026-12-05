import { decodeBoundedRaster } from '../rasterDimensions'
import { CATALOG_BY_ID, weaponTypeOf, type CatalogAction } from './catalog'
import { drawMannequin, GROUND_LINE, poseSkeleton, samplePose, type Facing } from './poses'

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
  const action = catalogAction(row.id)
  const left = column * GUIDE_CELL, top = rowIndex * GUIDE_CELL
  if (column >= row.frames) {
    ctx.fillStyle = '#d8d2c6'
    ctx.fillRect(left, top, GUIDE_CELL, GUIDE_CELL)
    return
  }
  ctx.fillStyle = '#e6dfd2'
  ctx.fillRect(left + 8, top + GUIDE_CELL * GROUND_LINE, GUIDE_CELL - 16, 2)
  const pose = samplePose(action.motion, column, row.frames, action.loop)
  drawMannequin(ctx, poseSkeleton(pose, action.facing), action.facing, left, top, GUIDE_CELL)
}

/** Renders the gold mannequin pose guide that the image agent receives as its first reference. */
export async function renderGuide(plan: JobPlan): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = plan.columns * GUIDE_CELL
  canvas.height = plan.rows.length * GUIDE_CELL
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.fillStyle = '#f3efe6'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  plan.rows.forEach((row, r) => {
    for (let c = 0; c < plan.columns; c++) guideCell(ctx, row, c, r)
  })
  ctx.fillStyle = '#c8bfae'
  for (let x = 0; x <= plan.columns; x++) ctx.fillRect(Math.min(x * GUIDE_CELL, canvas.width - 1), 0, 1, canvas.height)
  for (let y = 0; y <= plan.rows.length; y++) ctx.fillRect(0, Math.min(y * GUIDE_CELL, canvas.height - 1), canvas.width, 1)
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

/** Slices a generated image into the job grid and resamples each used cell to the output cell size. */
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
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < plan.rows[row].frames; col++) {
        const x = Math.round(col * image.width / columns), y = Math.round(row * image.height / rows)
        const w = Math.round((col + 1) * image.width / columns) - x, h = Math.round((row + 1) * image.height / rows) - y
        ctx.drawImage(image, x, y, w, h, col * cell, row * cell, cell, cell)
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
