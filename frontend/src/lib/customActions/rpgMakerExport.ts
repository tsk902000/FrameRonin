/**
 * RPG Maker MZ exports of a Character Studio result, read from the composite atlas (one row per action, frames left
 * to right in `cell`-pixel squares). Frames keep the result's cell size: MZ takes the frame size from the image
 * (a `$` character file is 3×4 frames, a side-view battler 9×6), so larger cells give taller, sharper characters.
 */
import { battlerRows } from '../rpgBattler'
import type { AtlasRow } from './jobs'

export interface FrameSheet {
  composite: HTMLCanvasElement
  rows: readonly AtlasRow[]
  cell: number
}

/** One exported frame: an atlas row, a frame of it, and whether to flip it horizontally. */
interface FramePick { row: number; frame: number; mirror: boolean }

function findRow(sheet: FrameSheet, ids: readonly string[]): { row: number; id: string } | null {
  for (const id of ids) {
    const row = sheet.rows.findIndex(item => item.id === id)
    if (row >= 0) return { row, id }
  }
  return null
}

function blank(columns: number, rows: number, cell: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = columns * cell
  canvas.height = rows * cell
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

function drawFrame(ctx: CanvasRenderingContext2D, sheet: FrameSheet, pick: FramePick, x: number, y: number) {
  const { cell } = sheet
  const frame = Math.min(pick.frame, sheet.rows[pick.row].frames - 1)
  ctx.save()
  if (pick.mirror) {
    ctx.translate(x + cell, y)
    ctx.scale(-1, 1)
    ctx.drawImage(sheet.composite, frame * cell, pick.row * cell, cell, cell, 0, 0, cell, cell)
  } else {
    ctx.drawImage(sheet.composite, frame * cell, pick.row * cell, cell, cell, x, y, cell, cell)
  }
  ctx.restore()
}

export type WalkDirection = 'down' | 'left' | 'right' | 'up'
/** MZ character rows, top to bottom. */
export const WALK_DIRECTIONS: readonly WalkDirection[] = ['down', 'left', 'right', 'up']

/** Walk first, then run, then idle; the right-facing row mirrors the left-facing actions. */
const WALK_SOURCES: Readonly<Record<WalkDirection, { ids: readonly string[]; stand: string; mirror: boolean }>> = {
  down: { ids: ['a004', 'a007', 'a001'], stand: 'a001', mirror: false },
  left: { ids: ['a005', 'a008', 'a002'], stand: 'a002', mirror: false },
  right: { ids: ['a005', 'a008', 'a002'], stand: 'a002', mirror: true },
  up: { ids: ['a006', 'a009', 'a003'], stand: 'a003', mirror: false },
}

export interface WalkSheet { canvas: HTMLCanvasElement; missing: WalkDirection[] }

/**
 * A single-character walking sheet: rows down, left, right, up; columns step, stand, step (MZ plays 0-1-2-1). The two
 * steps are the contact poses half a cycle apart; the stand frame comes from the idle of that facing when there is one.
 */
export function rpgMakerWalkSheet(sheet: FrameSheet): WalkSheet {
  const { canvas, ctx } = blank(3, 4, sheet.cell)
  const missing: WalkDirection[] = []
  WALK_DIRECTIONS.forEach((direction, line) => {
    const source = WALK_SOURCES[direction]
    const found = findRow(sheet, source.ids)
    if (!found) { missing.push(direction); return }
    const frames = sheet.rows[found.row].frames
    const moving = found.id !== source.stand
    const stand = moving ? findRow(sheet, [source.stand]) : null
    const picks: FramePick[] = moving
      ? [
        { row: found.row, frame: 0, mirror: source.mirror },
        stand ? { row: stand.row, frame: 0, mirror: source.mirror } : { row: found.row, frame: Math.round(frames / 4), mirror: source.mirror },
        { row: found.row, frame: Math.round(frames / 2), mirror: source.mirror },
      ]
      : [0, 0, 0].map(frame => ({ row: found.row, frame, mirror: source.mirror }))
    picks.forEach((pick, column) => drawFrame(ctx, sheet, pick, column * sheet.cell, line * sheet.cell))
  })
  return { canvas, missing }
}

export type BattlerMotion = typeof battlerRows[number][number]

/** MZ's motion order: three blocks of six rows (walk … evade, thrust … item, escape … dead), three frames each. */
export const BATTLER_MOTIONS: readonly BattlerMotion[] = [0, 1, 2].flatMap(block => battlerRows.map(row => row[block]))

/** Catalogue actions for each motion, best first. Battlers face left; escape runs away to the right. */
const BATTLER_SOURCES: Readonly<Record<BattlerMotion, { ids: readonly string[]; mirror?: boolean; hold?: boolean }>> = {
  walk: { ids: ['a005', 'a008'] },
  wait: { ids: ['m211', 'm210', 'm209', 'm208', 'm207', 'a101', 'a201', 'a301', 'a401', 'a501', 'a601', 'a002'] },
  chant: { ids: ['a805'] },
  guard: { ids: ['a015', 'a107'] },
  damage: { ids: ['a012'] },
  evade: { ids: ['m206', 'a018', 'a507'] },
  thrust: { ids: ['m204', 'a302', 'a104', 'a202', 'a203', 'a023'] },
  swing: { ids: ['m205', 'a102', 'a103', 'm203', 'a402', 'a403', 'a404', 'a604', 'a024'] },
  missile: { ids: ['m201', 'a502', 'a505', 'a204', 'a305', 'a406'] },
  skill: { ids: ['a105', 'a108', 'a109', 'a205', 'a303', 'a810', 'a602'] },
  spell: { ids: ['a801', 'a602', 'a811', 'a810'] },
  item: { ids: ['a016'] },
  escape: { ids: ['a008', 'a005'], mirror: true },
  victory: { ids: ['a710', 'a021'] },
  dying: { ids: ['a013'] },
  abnormal: { ids: ['a013'] },
  sleep: { ids: ['a703'] },
  dead: { ids: ['a022', 'a014'], hold: true },
}

/** Motions to borrow from, in order, when a motion has no action of its own. */
const BATTLER_FALLBACKS: Readonly<Record<BattlerMotion, readonly BattlerMotion[]>> = {
  walk: ['wait'], wait: ['walk'], chant: ['spell', 'wait'], guard: ['wait'], damage: ['wait'], evade: ['walk', 'wait'],
  thrust: ['swing', 'skill', 'wait'], swing: ['thrust', 'skill', 'wait'], missile: ['swing', 'thrust', 'wait'],
  skill: ['swing', 'spell', 'thrust', 'wait'], spell: ['skill', 'chant', 'wait'], item: ['wait'], escape: ['wait'],
  victory: ['wait'], dying: ['damage', 'wait'], abnormal: ['dying', 'damage', 'wait'], sleep: ['dead', 'dying'], dead: ['dying', 'damage'],
}

export interface BattlerSheet {
  canvas: HTMLCanvasElement
  /** Motions drawn from another motion's action. */
  borrowed: BattlerMotion[]
  /** Motions left empty: nothing in the result fits them. */
  missing: BattlerMotion[]
}

interface MotionSource { row: number; mirror: boolean; hold: boolean }

function ownSource(sheet: FrameSheet, motion: BattlerMotion): MotionSource | null {
  const source = BATTLER_SOURCES[motion]
  const found = findRow(sheet, source.ids)
  return found ? { row: found.row, mirror: !!source.mirror, hold: !!source.hold } : null
}

/** A motion's own action, else the first fallback that resolves (following fallbacks of fallbacks, never in a loop). */
function resolveSource(sheet: FrameSheet, motion: BattlerMotion, seen: Set<BattlerMotion> = new Set()): MotionSource | null {
  seen.add(motion)
  const own = ownSource(sheet, motion)
  if (own) return own
  for (const other of BATTLER_FALLBACKS[motion]) {
    if (seen.has(other)) continue
    const found = resolveSource(sheet, other, seen)
    if (found) return found
  }
  return null
}

/** A side-view battler sheet (9×6 frames): each motion takes three frames of its action, first, middle and last. */
export function rpgMakerBattlerSheet(sheet: FrameSheet): BattlerSheet {
  const { canvas, ctx } = blank(9, 6, sheet.cell)
  const borrowed: BattlerMotion[] = []
  const missing: BattlerMotion[] = []
  BATTLER_MOTIONS.forEach((motion, index) => {
    const source = resolveSource(sheet, motion)
    if (!source) { missing.push(motion); return }
    if (!ownSource(sheet, motion)) borrowed.push(motion)
    const { row, mirror, hold } = source
    const frames = sheet.rows[row].frames
    const order = hold ? [frames - 1, frames - 1, frames - 1] : [0, Math.round((frames - 1) / 2), frames - 1]
    const x = Math.floor(index / 6) * 3 * sheet.cell
    const y = (index % 6) * sheet.cell
    order.forEach((frame, i) => drawFrame(ctx, sheet, { row, frame, mirror }, x + i * sheet.cell, y))
  })
  return { canvas, borrowed, missing }
}

/** An ASCII file name for game engines: letters, digits, `-` and `_`; `Character` when nothing is left. */
export function engineFileName(name: string): string {
  const safe = name.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return safe || 'Character'
}
