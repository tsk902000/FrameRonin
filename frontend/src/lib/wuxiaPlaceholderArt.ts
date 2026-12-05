// Built-in placeholder actors for Wuxia Dream: small original pixel-art figures drawn in code
// (idle, walk, run, attack and hit rows, four frames each), so a roster works before any NPC is generated.
import { gridClips, type NpcClip } from './npcLibrary'
import { encodePng } from './worldRasters'
import type { WuxiaSlot } from './wuxiaProject'

export const PLACEHOLDER_FRAME = { w: 32, h: 48 } as const
export const PLACEHOLDER_ROWS = ['idle', 'walk', 'run', 'attack', 'hit'] as const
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

const POSES: Readonly<Record<typeof PLACEHOLDER_ROWS[number], Pose[]>> = {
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
  PLACEHOLDER_ROWS.forEach((row, r) => POSES[row].forEach((pose, c) =>
    drawFigure(canvas, c * PLACEHOLDER_FRAME.w, r * PLACEHOLDER_FRAME.h, PLACEHOLDER_PALETTES[slot], pose)))
  const sheet: PlaceholderSheet = {
    width, height, pixels: canvas.pixels, png: encodePng(width, height, 6, 8, canvas.pixels),
    clips: gridClips(width, height, COLUMNS, PLACEHOLDER_ROWS, 8),
  }
  cache.set(slot, sheet)
  return sheet
}
