import { decodeBoundedRaster } from '../rasterDimensions'
import { downsampleModeCrisp } from '../pixelScale'
import { OCTOPATH_HD2D_SHEET_STYLE } from '../hd2dStyle'
import { drawChibiGuideMannequin } from '../maxPoseGuide'
import { cleanSpriteGrid, type MaxCleanReport } from '../maxSheetClean'
import { crispAlpha } from '../reskinPresets/render'
import { CATALOG_BY_ID, carriesWeapon, heldNameOf, viewOf, type CatalogAction } from './catalog'
import type { MotionKind } from './motions'
import { frameLift, poseSkeleton, samplePose, type Facing } from './poses'

export interface AtlasRow { id: string; frames: number }
/** One line of the generated image: `count` frames of plan row `row`, starting at frame `start`. */
export interface JobLine { row: number; start: number; count: number }
export interface JobPlan {
  key: string
  rows: AtlasRow[]
  /** Output columns: the longest action in the job. */
  columns: number
  /** Columns of the generated image. A longer action continues on the next line, so the image stays close to square. */
  wrap: number
  lines: JobLine[]
}
export interface GenerationSettings {
  description: string
  background: string
  backgroundName: string
  weaponMode: boolean
  /** No weapons: attack and ready poses become spell-casting gestures. */
  caster?: boolean
  /**
   * The one thing the run's armed actions hold, as the prompt names it. The actions between attacks (idle, walk,
   * guard, hurt…) are drawn holding it too: left alone, a guard let go of the spear to guard and a barbarian fell
   * without the axe.
   */
  carried?: string
}

export const GUIDE_CELL = 128
export const MAX_JOB_ROWS = 8
export const MAX_SELECTED = 64
export const CELL_SIZES = [64, 96, 128] as const

export function catalogAction(id: string): CatalogAction {
  const action = CATALOG_BY_ID.get(id)
  if (!action) throw new Error(`Unknown action ${id}`)
  return action
}

/**
 * Generated-image columns that bring the job's grid closest to square, which gives every frame the most pixels
 * a model can draw. Ties keep the longer lines.
 */
export function wrapWidth(frames: readonly number[]): number {
  const longest = Math.max(1, ...frames)
  let best = longest, bestScore = Infinity
  for (let width = Math.min(longest, 3); width <= longest; width++) {
    const lines = frames.reduce((sum, count) => sum + Math.ceil(count / width), 0)
    const score = Math.abs(Math.log(width / lines))
    if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && width > best)) {
      best = width
      bestScore = score
    }
  }
  return best
}

function jobLines(rows: readonly AtlasRow[], wrap: number): JobLine[] {
  return rows.flatMap((row, index) => Array.from({ length: Math.ceil(row.frames / wrap) }, (_, part) => ({
    row: index, start: part * wrap, count: Math.min(wrap, row.frames - part * wrap),
  })))
}

/** Splits the selected rows into generation jobs. Small selections stay a single combined sheet. */
export function planJobs(rows: readonly AtlasRow[], rowsPerJob: number, perAction: boolean): JobPlan[] {
  const size = perAction ? 1 : Math.max(1, Math.min(MAX_JOB_ROWS, Math.round(rowsPerJob)))
  const plans: JobPlan[] = []
  for (let start = 0; start < rows.length; start += size) {
    const chunk = rows.slice(start, start + size)
    const wrap = wrapWidth(chunk.map(row => row.frames))
    plans.push({
      key: chunk.map(row => `${row.id}x${row.frames}`).join('-'), rows: chunk,
      columns: Math.max(...chunk.map(row => row.frames)), wrap, lines: jobLines(chunk, wrap),
    })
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

function guideCell(ctx: CanvasRenderingContext2D, row: AtlasRow, frame: number, column: number, line: number) {
  const action = catalogAction(row.id)
  const left = column * GUIDE_CELL, top = line * GUIDE_CELL
  const pose = samplePose(action.motion, frame, row.frames, action.loop)
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, GUIDE_CELL, GUIDE_CELL)
  ctx.clip()
  const view = viewOf(action)
  drawChibiGuideMannequin(ctx, poseSkeleton(pose, view), view, left, top, GUIDE_CELL)
  ctx.restore()
}

/** Renders a clean transparent gold mannequin pose guide in the job's wrapped grid (no borders the model could copy). */
export async function renderGuide(plan: JobPlan): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = plan.wrap * GUIDE_CELL
  canvas.height = plan.lines.length * GUIDE_CELL
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  plan.lines.forEach((line, index) => {
    for (let k = 0; k < line.count; k++) guideCell(ctx, plan.rows[line.row]!, line.start + k, k, index)
  })
  crispAlpha(canvas)
  return canvasFile(canvas, `pose-guide-${plan.wrap}x${plan.lines.length}.png`)
}

const FACING_TEXT: Record<Facing, string> = {
  down: 'facing the viewer', left: 'facing left in profile', up: 'facing away from the viewer',
}

/** Motions that end by letting go of an arrow or a weapon. */
const RELEASES: ReadonlySet<MotionKind> = new Set<MotionKind>(['shoot', 'rapid', 'aimUp', 'backstep', 'throw'])
/**
 * Left alone, the model draws the arrow hanging in the air beside the archer, and it becomes part of the sprite. Told
 * only to draw no flying arrow, it leaves the arrow off the drawn bow as well, hence the first sentence.
 */
const NO_PROJECTILE = 'Until the release the arrow or weapon stays in the hands, with an arrow on the string while the bow is drawn. At the release it leaves the picture: draw no flying arrow, thrown weapon or other loose piece away from the body. The game adds projectiles separately.'
/** A flame drawn in the release frame alone reads as a flicker when the action plays. */
const SPELL_BUILDS = 'A spell effect grows across its action: small at the hands as the gesture begins, larger and brighter in each frame up to the release, and a few last sparks in the frame after. A looping spell shows its effect at full size in every frame.'
/**
 * Asked for a glow, the model draws a see-through one, which takes on the colour of the background behind it: an ice
 * spell came back green on a green background and purple on a magenta one, so another background is no way out.
 */
const SPELL_SOLID = 'Draw every spell effect as the character is drawn: solid, hard-edged pixels in the effect’s own colours. No soft glow, haze, halo or see-through part, and none of the background colour mixed into it; the background stays flat right up to the effect’s edge.'
/** Left alone, a staff or blade stays where the frame before had it while the arm that holds it moves away. */
const HELD_WEAPON_MOVES = 'A held weapon travels with the hand that grips it: where the guide lifts, swings or thrusts that hand, the whole weapon moves with it and does not stay where the frame before left it.'
/** Left alone, a quiet action (an idle) comes back as one drawing repeated; the measure keeps a held pose from bouncing. */
const DISTINCT_FRAMES = 'Each frame is the next step of its action, so neighbouring frames differ visibly, by a pixel or two even in a quiet pose; never repeat one drawing along a row.'

/**
 * Left alone, a three-quarter idle comes back as the appearance reference's front view: that reference holds straight
 * views only, and a still pose gives the turn away less than a stride does.
 */
const TURNED_ROWS = 'A three-quarter row is turned as its mannequins are turned: their toes, and the nose or cheek at the edge of the head, mark the way the whole character faces.'
const TURNED_UNSEEN = 'Where Reference 2 shows no view at that angle, draw the same character turned to it rather than reusing a front, side or back view.'

/** What a row is drawn holding: its own weapon, or the run's in an action a fighter performs weapon in hand. */
function heldWeapon(action: CatalogAction, settings: GenerationSettings): string | undefined {
  // A caster's bolt is a spell effect and an empty-hand sheet draws no weapon at all.
  if (settings.caster || settings.weaponMode) return undefined
  return heldNameOf(action) ?? (carriesWeapon(action) ? settings.carried : undefined)
}

function withArticle(noun: string) {
  return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`
}

function range(from: number, to: number) {
  return from === to ? `${from}` : `${from}–${to}`
}

function lineText(plan: JobPlan, index: number, settings: GenerationSettings) {
  const line = plan.lines[index]!
  const row = plan.rows[line.row]!
  const action = catalogAction(row.id)
  const empty = line.count < plan.wrap ? `; leave column${plan.wrap - line.count > 1 ? 's' : ''} ${range(line.count + 1, plan.wrap)} empty` : ''
  const columns = `column${line.count > 1 ? 's' : ''} ${range(1, line.count)}`
  const frames = row.frames > line.count ? `frame${line.count > 1 ? 's' : ''} ${range(line.start + 1, line.start + line.count)} of ${row.frames}` : `${row.frames} frame${row.frames > 1 ? 's' : ''}`
  if (line.start > 0) return `Row ${index + 1} — ${action.names.en} (continued): ${frames} in ${columns}${empty}.`
  const weapon = heldWeapon(action, settings)
  const held = weapon ? `, holding ${withArticle(weapon)} in the leading hand` : ''
  const motion = settings.caster && action.spell ? action.spell : (weapon && action.armed) || action.prompt
  return `Row ${index + 1} — ${action.names.en}: ${motion}${held}; ${action.facingText ?? FACING_TEXT[action.facing]}; ${action.loop ? 'seamless loop' : 'plays once'}; ${frames} in ${columns}${empty}.`
}

/** Original prompt for one combined action sheet. */
export function jobPrompt(plan: JobPlan, settings: GenerationSettings, hasReference: boolean): string {
  const character = settings.description.trim() || (hasReference ? 'match the character in the appearance reference' : 'an original adventurer in simple travel clothes')
  const effects = settings.caster || plan.rows.some(row => catalogAction(row.id).effects)
  const wraps = plan.lines.length > plan.rows.length
  // A caster's bolt is a spell effect and an empty-hand sheet draws no weapon at all; each has its own rule below.
  const armed = !settings.caster && !settings.weaponMode
  const releases = armed && plan.rows.some(row => RELEASES.has(catalogAction(row.id).motion))
  const holds = plan.rows.some(row => heldWeapon(catalogAction(row.id), settings) !== undefined)
  const turned = plan.rows.some(row => catalogAction(row.id).view !== undefined)
  return [
    `Create one pixel-art sprite sheet of a single game character with exactly ${plan.wrap} columns and ${plan.lines.length} rows of equal square cells (aspect ratio ${plan.wrap}:${plan.lines.length}) and no outer margin.`,
    `Character: ${character}.`,
    OCTOPATH_HD2D_SHEET_STYLE,
    'Reference 1 is a pose guide. Each cell shows a gold chibi mannequin in the exact pose, facing direction, scale and foot position for that frame. Replace every mannequin with the character and keep its pose, scale, foot position and cell placement. Do not copy the mannequin, its gold colour or the guide borders.',
    hasReference ? 'Reference 2 shows the character’s appearance. Keep the face, hair, costume, colours and proportions identical in every frame.' : '',
    turned ? [TURNED_ROWS, hasReference ? TURNED_UNSEEN : ''].filter(Boolean).join(' ') : '',
    wraps ? 'Time runs left to right in each row. A long action continues on the next row, still left to right:' : 'Time runs left to right in each row:',
    ...plan.lines.map((_, index) => lineText(plan, index, settings)),
    DISTINCT_FRAMES,
    holds ? HELD_WEAPON_MOVES : '',
    releases ? NO_PROJECTILE : '',
    settings.caster
      ? 'No weapons or held props: show every attack and ready pose as a bare-handed spell-casting gesture with the same timing.'
      : settings.weaponMode ? 'Draw every frame with empty hands. Close the leading hand as if gripping a handle, but draw no weapon, staff, bow, arrow or held prop; weapons are added later as a separate layer.' : '',
    `Fill every empty area and unused cell with a flat, uniform ${settings.backgroundName} (${settings.background}) background.`,
    effects
      ? `No text, numbers, labels, grid lines, borders, cast shadows or scenery. Draw spell effects only where an action asks for one, small, attached to the hands or feet and inside that frame’s cell. ${SPELL_BUILDS} ${SPELL_SOLID} Keep crisp pixel-art edges, one consistent palette and the same character size in every cell.`
      : 'No text, numbers, labels, grid lines, borders, cast shadows, scenery or effects. Keep crisp pixel-art edges, one consistent palette and the same character size in every cell.',
  ].filter(Boolean).join('\n')
}

export interface NormalizedJob { file: File; aspectWarning: boolean; report?: MaxCleanReport }

async function readImage(file: File): Promise<ImageData> {
  const bitmap = await decodeBoundedRaster(file, 40 * 1024 * 1024, 40_000_000)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally { bitmap.close() }
}

function imageCanvas(image: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.putImageData(image, 0, 0)
  return canvas
}

/** Earlier behaviour: slices the wrapped grid into equal cells and resamples each used cell to the output cell size. */
function sliceCells(source: ImageData, plan: JobPlan, cell: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = plan.columns * cell
  canvas.height = plan.rows.length * cell
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  const srcCanvas = imageCanvas(source)
  const opaqueBg = source.data[3]! >= 240 ? { r: source.data[0]!, g: source.data[1]!, b: source.data[2]! } : undefined
  const cellW = source.width / plan.wrap, cellH = source.height / plan.lines.length
  // One uniform scale with bottom-centred cells, so frames keep their proportions when the image is not square-celled.
  const scale = Math.min(cell / Math.max(1, cellW), cell / Math.max(1, cellH))
  const dw = Math.max(1, Math.round(cellW * scale)), dh = Math.max(1, Math.round(cellH * scale))
  const padX = Math.floor((cell - dw) / 2), padY = cell - dh
  const tmp = document.createElement('canvas')
  const tmpCtx = tmp.getContext('2d')!
  plan.lines.forEach((line, index) => {
    for (let k = 0; k < line.count; k++) {
      const x = Math.round(k * cellW), y = Math.round(index * cellH)
      const w = Math.round((k + 1) * cellW) - x, h = Math.round((index + 1) * cellH) - y
      const dx = (line.start + k) * cell + padX, dy = line.row * cell + padY
      if (opaqueBg) {
        ctx.fillStyle = `rgb(${opaqueBg.r}, ${opaqueBg.g}, ${opaqueBg.b})`
        ctx.fillRect((line.start + k) * cell, line.row * cell, cell, cell)
      }
      if (w > dw * 1.15 || h > dh * 1.15) {
        tmp.width = dw
        tmp.height = dh
        tmpCtx.putImageData(downsampleModeCrisp(source.data, source.width, x, y, w, h, dw, dh, opaqueBg), 0, 0)
        ctx.drawImage(tmp, dx, dy)
      } else ctx.drawImage(srcCanvas, x, y, w, h, dx, dy, dw, dh)
    }
  })
  return canvas
}

/**
 * How far above the baseline each frame of a row belongs, as its pose guide shows: the height of a jump, a hop or a
 * hover. A row the clean-up has to lower for want of room then sits that much under its weapon grips.
 */
function rowLifts(row: AtlasRow, cell: number): number[] {
  const action = catalogAction(row.id)
  return Array.from({ length: row.frames }, (_, frame) => frameLift(action.motion, viewOf(action), frame, row.frames, action.loop, cell))
}

/**
 * Turns a generated job image into one row per action at the output cell size. With `clean` it removes the
 * background, finds every sprite, joins wrapped lines and puts each frame's feet on the baseline, or as far above
 * it as the frame is in the air; without it the grid is sliced into equal cells and the background is kept.
 */
export async function normalizeJobImage(file: File, plan: JobPlan, cell: number, clean = true): Promise<NormalizedJob> {
  const source = await readImage(file)
  if (source.width < plan.wrap || source.height < plan.lines.length) throw new Error('Image too small for the action grid')
  const aspectWarning = Math.abs(source.width / source.height / (plan.wrap / plan.lines.length) - 1) > 0.25
  const name = `actions-${plan.key.slice(0, 40)}.png`
  if (!clean) return { file: await canvasFile(sliceCells(source, plan, cell), name), aspectWarning }
  const { image, report } = await cleanSpriteGrid(source, {
    columns: plan.wrap, cell, scale: 'cells',
    lines: plan.lines.map(line => line.count),
    rows: plan.rows.map((row, index) => ({
      lines: plan.lines.flatMap((line, at) => line.row === index ? [at] : []), expected: row.frames, packed: true, clips: [row.id], lifts: rowLifts(row, cell),
    })),
  })
  return { file: await canvasFile(imageCanvas(image), name), aspectWarning, report }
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
