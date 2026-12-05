// Built-in placeholder actors for Wuxia Dream: small original pixel-art figures drawn in code
// (side-view idle, walk, run, attack and hit rows plus front and back idle and walk rows, four frames
// each), so a roster works, and turns to face up and down, before any NPC is generated.
import { gridClips, type NpcClip, type NpcDirections } from './npcLibrary'
import { encodePng } from './worldRasters'
import type { WuxiaSlot } from './wuxiaProject'

export const PLACEHOLDER_FRAME = { w: 32, h: 48 } as const
export const PLACEHOLDER_ROWS = ['idle', 'walk', 'run', 'attack', 'hit', 'idle_down', 'walk_down', 'idle_up', 'walk_up'] as const
type SideRow = 'idle' | 'walk' | 'run' | 'attack' | 'hit'
/** Side clips face right (the runtime mirrors them for left); front and back rows cover down and up. */
export const PLACEHOLDER_DIRECTIONS: NpcDirections = { mode: 4, clips: {
  idle: { right: 'idle', down: 'idle_down', up: 'idle_up' },
  walk: { right: 'walk', down: 'walk_down', up: 'walk_up' },
  run: { right: 'run', down: 'walk_down', up: 'walk_up' },
} }
const COLUMNS = 4

type Rgb = readonly [number, number, number]

interface Palette { robe: Rgb; trim: Rgb; sash: Rgb; pants: Rgb; hair: Rgb; hat: 'topknot' | 'bun' | 'straw' | 'cap'; hatColor: Rgb; blade: boolean }

const SKIN: Rgb = [236, 196, 158]
const SHOE: Rgb = [40, 34, 32]
const STEEL: Rgb = [214, 222, 230]
const EYE: Rgb = [30, 24, 24]

export const PLACEHOLDER_PALETTES: Readonly<Record<WuxiaSlot, Palette>> = {
  hero: { robe: [61, 119, 112], trim: [232, 220, 195], sash: [143, 46, 36], pants: [43, 47, 54], hair: [29, 26, 26], hat: 'topknot', hatColor: [29, 26, 26], blade: true },
  companion: { robe: [182, 129, 80], trim: [242, 230, 200], sash: [61, 108, 106], pants: [74, 59, 46], hair: [42, 31, 26], hat: 'bun', hatColor: [176, 52, 64], blade: false },
  rival: { robe: [59, 42, 58], trim: [125, 70, 92], sash: [179, 58, 46], pants: [31, 26, 32], hair: [17, 17, 17], hat: 'straw', hatColor: [201, 168, 106], blade: true },
  merchant: { robe: [88, 104, 145], trim: [233, 226, 207], sash: [163, 90, 42], pants: [58, 58, 68], hair: [40, 36, 34], hat: 'cap', hatColor: [42, 42, 48], blade: false },
}

/** Pose of one frame: body bob, leg swing, lean, arm state and hit flash. */
interface Pose { bob: number; front: number; back: number; lean: number; arm: 'rest' | 'back' | 'strike' | 'low'; flash: boolean }

const POSES: Readonly<Record<SideRow, Pose[]>> = {
  idle: [0, 0, 1, 1].map(bob => ({ bob, front: 0, back: 0, lean: 0, arm: 'rest', flash: false })),
  walk: [[2, -2, 0], [0, 0, 1], [-2, 2, 0], [0, 0, 1]].map(([front, back, bob]) => ({ bob, front, back, lean: 0, arm: 'rest', flash: false })),
  run: [[4, -4, 0], [1, -1, 1], [-4, 4, 0], [-1, 1, 1]].map(([front, back, bob]) => ({ bob, front, back, lean: 1, arm: 'rest', flash: false })),
  attack: (['back', 'strike', 'strike', 'low'] as const).map((arm, i) => ({ bob: 0, front: i === 1 || i === 2 ? 3 : 0, back: i === 1 || i === 2 ? -2 : 0, lean: i === 1 ? 1 : 0, arm, flash: false })),
  hit: [true, true, false, false].map((flash, i) => ({ bob: i === 3 ? 0 : 1, front: -1, back: 1, lean: i < 3 ? -1 : 0, arm: 'low', flash })),
}

class Canvas {
  readonly pixels: Uint8Array
  readonly width: number
  readonly height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.pixels = new Uint8Array(width * height * 4)
  }
  rect(x: number, y: number, w: number, h: number, color: Rgb): void {
    for (let yy = Math.max(0, y); yy < Math.min(this.height, y + h); yy++) {
      for (let xx = Math.max(0, x); xx < Math.min(this.width, x + w); xx++) this.pixels.set([color[0], color[1], color[2], 255], (yy * this.width + xx) * 4)
    }
  }
}

const tint = (c: Rgb, flash: boolean): Rgb => flash ? [Math.min(255, c[0] + 90), Math.round(c[1] * 0.7), Math.round(c[2] * 0.7)] : c

function drawHat(canvas: Canvas, p: Palette, x: number, y: number): void {
  if (p.hat === 'straw') { canvas.rect(x - 4, y + 1, 16, 2, p.hatColor); canvas.rect(x + 1, y - 2, 6, 3, p.hatColor); return }
  if (p.hat === 'cap') { canvas.rect(x, y - 1, 8, 3, p.hatColor); return }
  canvas.rect(x, y, 8, 2, p.hair)
  canvas.rect(x - 1, y + 2, 3, 4, p.hair)
  if (p.hat === 'topknot') { canvas.rect(x + 2, y - 3, 3, 3, p.hatColor); return }
  canvas.rect(x - 2, y + 1, 3, 3, p.hair)
  canvas.rect(x - 2, y + 4, 2, 2, p.hatColor)
}

function drawArm(canvas: Canvas, p: Palette, pose: Pose, x: number, y: number): void {
  const sleeve = tint(p.robe, pose.flash)
  if (pose.arm === 'back') { canvas.rect(x - 4, y + 1, 5, 3, sleeve); canvas.rect(x - 6, y, 2, 2, SKIN); if (p.blade) canvas.rect(x - 14, y - 2, 9, 1, STEEL); return }
  if (pose.arm === 'strike') { canvas.rect(x + 2, y + 2, 7, 3, sleeve); canvas.rect(x + 9, y + 2, 2, 2, SKIN); if (p.blade) canvas.rect(x + 11, y + 2, 10, 1, STEEL); return }
  if (pose.arm === 'low') { canvas.rect(x + 2, y + 5, 5, 3, sleeve); canvas.rect(x + 7, y + 6, 2, 2, SKIN); return }
  canvas.rect(x + 2, y + 1, 3, 9, sleeve)
  canvas.rect(x + 2, y + 10, 3, 2, SKIN)
}

function drawFigure(canvas: Canvas, ox: number, oy: number, p: Palette, pose: Pose): void {
  const ground = oy + PLACEHOLDER_FRAME.h - 1, top = oy + 9 + pose.bob, cx = ox + 11 + pose.lean
  const robe = tint(p.robe, pose.flash), pants = tint(p.pants, pose.flash)
  canvas.rect(ox + 12 + pose.back, ground - 9, 3, 8, pants)
  canvas.rect(ox + 11 + pose.back, ground - 1, 4, 2, SHOE)
  canvas.rect(ox + 15 + pose.front, ground - 9, 3, 8, pants)
  canvas.rect(ox + 15 + pose.front, ground - 1, 5, 2, SHOE)
  canvas.rect(cx - 1, top + 22, 12, 7, robe)
  canvas.rect(cx, top + 10, 10, 13, robe)
  canvas.rect(cx + 6, top + 10, 2, 13, tint(p.trim, pose.flash))
  if (p.hat === 'cap') canvas.rect(cx + 4, top + 14, 6, 13, p.trim)
  canvas.rect(cx, top + 19, 10, 2, tint(p.sash, pose.flash))
  if (p.blade && pose.arm === 'rest') canvas.rect(cx - 4, top + 17, 8, 1, STEEL)
  canvas.rect(cx + 1, top, 8, 9, SKIN)
  canvas.rect(cx + 7, top + 3, 1, 2, EYE)
  canvas.rect(cx + 1, top + 8, 7, 2, SKIN)
  drawHat(canvas, p, cx + 1, top - 1)
  drawArm(canvas, p, pose, cx + 4, top + 11)
}

/** Front (down) or back (up) view: a symmetric figure whose legs lift in turn while walking. */
function drawFacing(canvas: Canvas, ox: number, oy: number, p: Palette, frame: number, walking: boolean, back: boolean): void {
  const lift = walking ? [[2, 0], [0, 0], [0, 2], [0, 0]][frame] : [0, 0]
  const bob = walking ? [0, 1, 0, 1][frame] : [0, 0, 1, 1][frame]
  const ground = oy + PLACEHOLDER_FRAME.h - 1, top = oy + 9 + bob, cx = ox + 16
  lift.forEach((up, side) => {
    const x = side ? cx + 1 : cx - 4
    canvas.rect(x, ground - 9, 3, 8 - up, p.pants)
    canvas.rect(x - (side ? 0 : 1), ground - 1 - up, 4, 2, SHOE)
  })
  canvas.rect(cx - 6, top + 22, 12, 7, p.robe)
  canvas.rect(cx - 5, top + 10, 10, 13, p.robe)
  if (!back) canvas.rect(cx - 1, top + 10, 2, 13, p.trim)
  canvas.rect(cx - 5, top + 19, 10, 2, p.sash)
  for (const side of [-1, 1]) {
    canvas.rect(side < 0 ? cx - 7 : cx + 5, top + 11, 2, 10, p.robe)
    canvas.rect(side < 0 ? cx - 7 : cx + 5, top + 21, 2, 2, SKIN)
  }
  if (back && p.blade) canvas.rect(cx + 2, top + 8, 1, 15, STEEL)
  canvas.rect(cx - 4, top, 8, 9, back ? p.hair : SKIN)
  if (!back) { canvas.rect(cx - 2, top + 4, 1, 2, EYE); canvas.rect(cx + 1, top + 4, 1, 2, EYE) }
  drawFacingHat(canvas, p, cx, top)
}

function drawFacingHat(canvas: Canvas, p: Palette, cx: number, top: number): void {
  if (p.hat === 'straw') { canvas.rect(cx - 8, top, 16, 2, p.hatColor); canvas.rect(cx - 3, top - 3, 6, 3, p.hatColor); return }
  if (p.hat === 'cap') { canvas.rect(cx - 4, top - 1, 8, 3, p.hatColor); return }
  canvas.rect(cx - 4, top - 1, 8, 2, p.hair)
  if (p.hat === 'topknot') { canvas.rect(cx - 1, top - 4, 3, 3, p.hatColor); return }
  canvas.rect(cx - 2, top - 3, 4, 2, p.hair)
  canvas.rect(cx + 2, top - 2, 2, 2, p.hatColor)
}

function drawRow(canvas: Canvas, row: typeof PLACEHOLDER_ROWS[number], r: number, p: Palette): void {
  for (let c = 0; c < COLUMNS; c++) {
    const ox = c * PLACEHOLDER_FRAME.w, oy = r * PLACEHOLDER_FRAME.h
    if (row in POSES) drawFigure(canvas, ox, oy, p, POSES[row as SideRow][c])
    else drawFacing(canvas, ox, oy, p, c, row.startsWith('walk'), row.endsWith('_up'))
  }
}

export interface PlaceholderSheet {
  width: number
  height: number
  /** RGBA pixels, row by row. */
  pixels: Uint8Array
  png: Uint8Array
  clips: Record<string, NpcClip>
}

const cache = new Map<WuxiaSlot, PlaceholderSheet>()

/** The placeholder action sheet for a roster slot (cached; callers must not modify the arrays). */
export function placeholderSheet(slot: WuxiaSlot): PlaceholderSheet {
  const cached = cache.get(slot)
  if (cached) return cached
  const width = PLACEHOLDER_FRAME.w * COLUMNS, height = PLACEHOLDER_FRAME.h * PLACEHOLDER_ROWS.length
  const canvas = new Canvas(width, height)
  PLACEHOLDER_ROWS.forEach((row, r) => drawRow(canvas, row, r, PLACEHOLDER_PALETTES[slot]))
  const sheet: PlaceholderSheet = {
    width, height, pixels: canvas.pixels, png: encodePng(width, height, 6, 8, canvas.pixels),
    clips: gridClips(width, height, COLUMNS, PLACEHOLDER_ROWS, 8),
  }
  cache.set(slot, sheet)
  return sheet
}
