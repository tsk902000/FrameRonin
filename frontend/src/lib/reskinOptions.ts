/** Quick Reskin generation settings: render modes, subject recipes, output scale and post-processing. */

export type ReskinMode = 'pixel' | 'realistic' | 'complex'
export type ReskinSubject = 'humanoid' | 'weapon' | 'ui' | 'non-humanoid'
export type ReskinScale = '0.5' | '0.7' | '1' | '2' | '3' | '4'
export type ReskinAa = 'none' | 'direct-aa' | 'direct-aa-sharpen'
export type BigPixelTier = 'auto' | 'X1' | 'X2' | 'X3'
/** How a solid generated backdrop is removed: every exact match, only regions connected to cell edges, or not at all. */
export type ReskinCutout = 'exact' | 'connected' | 'keep'

export const RESKIN_MODES: readonly ReskinMode[] = ['pixel', 'realistic', 'complex']
export const RESKIN_SUBJECTS: readonly ReskinSubject[] = ['humanoid', 'weapon', 'ui', 'non-humanoid']
export const RESKIN_SCALES: readonly ReskinScale[] = ['0.5', '0.7', '1', '2', '3', '4']
export const RESKIN_AA: readonly ReskinAa[] = ['none', 'direct-aa', 'direct-aa-sharpen']
export const BIG_PIXEL_TIERS: readonly BigPixelTier[] = ['auto', 'X1', 'X2', 'X3']
export const RESKIN_CUTOUTS: readonly ReskinCutout[] = ['exact', 'connected', 'keep']

/** Pixel reskins keep the hosted 64 px cell rule; complex HD accepts larger frames. */
export const PIXEL_CELL_LIMIT = 64
export const COMPLEX_CELL_LIMIT = 256
export const REALISTIC_FACTOR = 4
export const MAX_MARGIN = 64
/** Each HD page is rendered by one agent request; keep pages small enough for a faithful image. */
export const HD_PAGE_OUTPUT_HEIGHT = 1024
/** Limits for one requested HD or big-pixel page. */
export const OUTPUT_SIDE_LIMIT = 4096
export const OUTPUT_PIXEL_LIMIT = 16_000_000
/** Limits for one source's rebuilt output sheet (and its frame canvases), which can span many pages. */
export const SOURCE_OUTPUT_SIDE_LIMIT = 16384
export const SOURCE_OUTPUT_PIXEL_LIMIT = 32_000_000
const BIG_PIXEL_TARGET_SIDE = 2048
const BIG_PIXEL_MAX_BLOCK = 8

export interface ReskinSettings {
  mode: ReskinMode
  subject: ReskinSubject
  scale: ReskinScale
  aa: ReskinAa
  /** null keeps ordinary pixel output; a tier renders upscaled "big pixel" art snapped to a clean grid. */
  bigPixel: BigPixelTier | null
  /** Transparent source pixels added around each complex-mode frame so the new design has room to grow. */
  margin: number
  noHeldItems: boolean
  /** Send frames that repeat or mirror an earlier frame blank and rebuild them from the generated frame. */
  dedupeFrames?: boolean
}

export const defaultReskinSettings: ReskinSettings = {
  mode: 'pixel', subject: 'humanoid', scale: '1', aa: 'none', bigPixel: null, margin: 0, noHeldItems: false, dedupeFrames: false,
}

/** Rendering geometry shared by prompt building and result unpacking. */
export interface RenderPlan {
  /** Output cell size = source cell size × factor (rounded per axis). */
  factor: number
  /** HD output is resampled smoothly; pixel output uses nearest-neighbour sampling. */
  smooth: boolean
  /** Pixel output must match proportions exactly; HD output tolerates rounding. */
  exactAspect: boolean
  aa: ReskinAa
  /** Big-pixel output is snapped to a clean grid with binary alpha. */
  bigPixel: boolean
}

export function cellLimit(settings: Pick<ReskinSettings, 'mode'>): number {
  return settings.mode === 'complex' ? COMPLEX_CELL_LIMIT : PIXEL_CELL_LIMIT
}

export function effectiveNoHeldItems(settings: Pick<ReskinSettings, 'subject' | 'noHeldItems'>): boolean {
  return settings.subject === 'humanoid' && settings.noHeldItems
}

export function isHdMode(settings: Pick<ReskinSettings, 'mode' | 'bigPixel'>): boolean {
  return !settings.bigPixel && settings.mode !== 'pixel'
}

/** Automatic big-pixel tier: small sprites gain the most from a finer logical grid. */
export function bigPixelScale(tier: BigPixelTier, largestCell: number): number {
  if (tier === 'X1') return 1
  if (tier === 'X2') return 2
  if (tier === 'X3') return 3
  return largestCell <= 24 ? 3 : largestCell <= 40 ? 2 : 1
}

/** Generated pixels per logical big pixel, so the requested image is roughly 2K on its long side. */
export function bigPixelBlock(logicalWidth: number, logicalHeight: number): number {
  const side = Math.max(logicalWidth, logicalHeight)
  return Math.max(1, Math.min(BIG_PIXEL_MAX_BLOCK, Math.floor(BIG_PIXEL_TARGET_SIDE / side)))
}

export function outputFactor(settings: ReskinSettings, largestCell: number): number {
  if (settings.bigPixel) return bigPixelScale(settings.bigPixel, largestCell)
  if (settings.mode === 'realistic') return REALISTIC_FACTOR
  if (settings.mode === 'complex') return Number(settings.scale)
  return 1
}

export function renderPlan(settings: ReskinSettings, largestCell: number): RenderPlan {
  const hd = isHdMode(settings)
  return {
    factor: outputFactor(settings, largestCell),
    smooth: hd,
    exactAspect: !hd,
    aa: hd ? settings.aa : 'none',
    bigPixel: !!settings.bigPixel,
  }
}

const SUBJECT_CLAUSES: Record<ReskinSubject, string> = {
  humanoid: 'Subject: a character. Change hair, face, outfit, colours and equipment while keeping body proportions, pose and motion in every frame.',
  weapon: 'Subject: a weapon or held-item sequence. Restyle only the weapon itself (blade, guard, grip, materials, glow and trails). Keep its length, pivot, rotation and motion. Do not add a character, hands or a wielder.',
  ui: 'Subject: user-interface elements (buttons, frames, panels, bars or icons). Restyle materials, colours and ornament while keeping each element\'s bounding box, layout, state changes and empty text areas. Do not add characters, letters or numbers.',
  'non-humanoid': 'Subject: a non-humanoid creature, vehicle or object. Keep its body plan, number of limbs or parts, silhouette and motion; change only materials, colours and surface detail. Do not turn it into a person.',
}

export function subjectClause(subject: ReskinSubject): string {
  return SUBJECT_CLAUSES[subject]
}

export function heldItemClause(settings: Pick<ReskinSettings, 'subject' | 'noHeldItems'>): string {
  if (settings.subject !== 'humanoid') return ''
  return settings.noHeldItems ? 'Draw the character with empty hands in every frame.' : 'Preserve equipment intent.'
}

export function modeClause(settings: ReskinSettings, factor: number, block: number): string {
  if (settings.bigPixel) {
    return `Draw big-pixel art: every logical pixel of a grid ${factor}× finer than the source frames is one solid ${block} × ${block} square block. ` +
      'No anti-aliasing, gradients, blur or partial blocks; hard transparent edges.'
  }
  if (settings.mode === 'realistic') {
    return `Convert the pixel-art motion into a high-definition sprite sequence at ${factor}× the source cell size: smooth shading, clean outlines and no visible pixel grid.`
  }
  if (settings.mode === 'complex') {
    const room = settings.margin ? ` Each cell includes ${settings.margin} source pixels of free margin for longer hair, cloth or effects.` : ''
    return `Render a detailed high-definition version at ${factor}× the source cell size. Keep each frame's composition, silhouette scale and anchor.${room}`
  }
  return 'Keep clean pixel art at the source pixel scale with hard edges.'
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback
}

/** Restore settings saved in local history, discarding unknown or malformed values. */
export function normalizeReskinSettings(value: unknown): ReskinSettings {
  const raw = typeof value === 'object' && value ? value as Record<string, unknown> : {}
  const margin = typeof raw.margin === 'number' && Number.isInteger(raw.margin) ? Math.max(0, Math.min(MAX_MARGIN, raw.margin)) : 0
  return {
    mode: pick(raw.mode, RESKIN_MODES, 'pixel'),
    subject: pick(raw.subject, RESKIN_SUBJECTS, 'humanoid'),
    scale: pick(raw.scale, RESKIN_SCALES, '1'),
    aa: pick(raw.aa, RESKIN_AA, 'none'),
    bigPixel: raw.bigPixel === null || raw.bigPixel === undefined ? null : pick(raw.bigPixel, BIG_PIXEL_TIERS, 'auto'),
    margin,
    noHeldItems: raw.noHeldItems === true,
    dedupeFrames: raw.dedupeFrames === true,
  }
}
