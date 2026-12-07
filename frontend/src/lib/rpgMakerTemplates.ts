import type { Lang } from '../i18n/locales'

/**
 * Locally written RPG Maker sheet formats. Cell sizes follow the engines' character and
 * side-view battler conventions; prompts and layouts are original SpriteBook text.
 */
export type RpgEngine = 'MV' | 'MZ' | 'VX' | 'XP'
export type RpgKind = 'walk' | 'battle'
type L3 = Readonly<Record<Lang, string>>
const l3 = (en: string, zh: string, ja: string): L3 => ({ en, zh, ja })

export interface RpgSheetFormat {
  id: string
  engines: readonly RpgEngine[]
  kind: RpgKind
  title: L3
  cols: number
  rows: number
  cellW: number
  cellH: number
  rowLabels: readonly string[]
  /** Suggested file name prefix, e.g. $ for a single-character sheet. */
  fileName: string
  subject: string
  layout: string
  /** Side-view battlers reuse the 9×6 battler post-processor. */
  battler?: boolean
}

const WALK_ROWS = ['down', 'left', 'right', 'up'] as const
const STEP = 'Each row has three frames: left foot forward, standing, right foot forward.'
const RULES = 'Pixel art with a limited palette, crisp edges and no anti-aliasing. Plain flat background colour that does not appear in the character. Keep the same scale and a shared foot baseline in every cell. No text, labels, grid lines, borders or shadows.'

function walk(id: string, engines: readonly RpgEngine[], title: L3, cellW: number, cellH: number, fileName: string, subject: string, body: string): RpgSheetFormat {
  return {
    id, engines, kind: 'walk', title, cols: 3, rows: 4, cellW, cellH, rowLabels: WALK_ROWS, fileName, subject,
    layout: `A sheet of 3 columns × 4 rows of equal cells (${cellW}×${cellH} logical pixels each). Rows face down (toward the viewer), left, right and up (away). ${STEP} ${body}`,
  }
}

export const RPG_FORMATS: readonly RpgSheetFormat[] = [
  walk('mz-walk-man', ['MV', 'MZ'], l3('MV/MZ walk · man', 'MV/MZ 行走 · 男性', 'MV/MZ 歩行・男性'), 48, 48, '$Walker_Man', 'an original travelling blacksmith',
    'Adult male proportions, about 2.5 heads tall, filling roughly 44 pixels of each cell height.'),
  walk('mz-walk-woman', ['MV', 'MZ'], l3('MV/MZ walk · woman', 'MV/MZ 行走 · 女性', 'MV/MZ 歩行・女性'), 48, 48, '$Walker_Woman', 'an original herbalist with a satchel',
    'Adult female proportions, about 2.5 heads tall, filling roughly 44 pixels of each cell height.'),
  walk('mz-walk-child', ['MV', 'MZ'], l3('MV/MZ walk · child', 'MV/MZ 行走 · 儿童', 'MV/MZ 歩行・子ども'), 48, 48, '$Walker_Child', 'an original village child with a kite',
    'Child proportions, about 2 heads tall, filling roughly 34 pixels of each cell height.'),
  {
    id: 'mz-fallen', engines: ['MZ', 'MV'], kind: 'walk', title: l3('MZ fallen poses', 'MZ 倒地姿势', 'MZ 倒れポーズ'),
    cols: 3, rows: 4, cellW: 48, cellH: 48, rowLabels: ['kneel', 'slump', 'lying', 'recover'], fileName: '!$Fallen', subject: 'an original wounded guard',
    layout: 'A sheet of 3 columns × 4 rows of 48×48 cells for event graphics. Row 1: dropping to one knee in three steps. Row 2: slumping sideways. Row 3: lying flat on the ground in three slight variations. Row 4: pushing back up to standing. Keep the body inside each cell and resting on its lower edge.',
  },
  walk('mz-tall', ['MV', 'MZ'], l3('Tall walker 54×72', '高个行走 54×72', '高身長歩行 54×72'), 54, 72, '$Tall_Walker', 'an original armoured giant knight',
    'Tall proportions, about 4 heads tall, using nearly the full 72-pixel cell height.'),
  walk('mz-flying', ['MV', 'MZ'], l3('Flying walker', '飞行行走', '飛行歩行'), 48, 48, '$Flyer', 'an original bat-winged imp',
    'The creature hovers above the ground; the three frames per row are wings up, level and down instead of foot steps. Leave a small gap below the body.'),
  walk('mz-small', ['MV', 'MZ'], l3('Small sprite walker', '小型精灵行走', '小型スプライト歩行'), 48, 48, '$Small_Walker', 'an original round slime pet',
    'A small creature about 26 pixels tall centred on the lower half of each cell.'),
  walk('vx-walk', ['VX'], l3('VX / VX Ace walk 32×32', 'VX / VX Ace 行走 32×32', 'VX / VX Ace 歩行 32×32'), 32, 32, '$Walker_VX', 'an original lighthouse keeper',
    'Chibi proportions, about 2 heads tall, filling roughly 30 pixels of each cell height.'),
  {
    id: 'xp-walk', engines: ['XP'], kind: 'walk', title: l3('XP walk 4×4', 'XP 行走 4×4', 'XP 歩行 4×4'),
    cols: 4, rows: 4, cellW: 32, cellH: 48, rowLabels: WALK_ROWS, fileName: 'Walker_XP', subject: 'an original court scribe',
    layout: 'A sheet of 4 columns × 4 rows of 32×48 cells. Rows face down, left, right and up. Each row is a four-frame walk: standing, left step, standing, right step. Slim proportions about 3 heads tall.',
  },
  {
    id: 'sv-battler', engines: ['MV', 'MZ'], kind: 'battle', title: l3('MV/MZ side-view battler', 'MV/MZ 侧视战斗图', 'MV/MZ サイドビューバトラー'),
    cols: 9, rows: 6, cellW: 64, cellH: 64, rowLabels: ['walk thrust escape', 'wait swing victory', 'chant missile dying', 'guard skill abnormal', 'damage spell sleep', 'evade item dead'],
    fileName: 'Actor_SV', subject: 'an original travelling alchemist', battler: true,
    layout: 'A 576×384 sheet of 9 columns × 6 rows of 64×64 cells, facing left. Each row holds three motions of three frames each.',
  },
]

export const RPG_ENGINES: readonly RpgEngine[] = ['MV', 'MZ', 'VX', 'XP']

export function formatSize(format: Pick<RpgSheetFormat, 'cols' | 'rows' | 'cellW' | 'cellH'>): string {
  return `${format.cols * format.cellW}×${format.rows * format.cellH} · ${format.cols}×${format.rows} · ${format.cellW}×${format.cellH}`
}

/** Prompt for a local image agent. The description replaces the default subject. */
export function rpgPrompt(format: RpgSheetFormat, description: string, hasReference: boolean): string {
  const subject = description.trim() || format.subject
  return [
    `Create an RPG Maker ${format.engines.join('/')} character sheet of ${subject}.`,
    format.layout,
    hasReference ? 'Match the attached character reference for outfit, colours and hairstyle.' : '',
    RULES,
  ].filter(Boolean).join('\n')
}

export interface CustomFormatInput {
  cols: number
  rows: number
  cellW: number
  cellH: number
  layout: string
}

/** Validate a user-defined layout and turn it into a sheet format. */
export function customFormat(input: CustomFormatInput): RpgSheetFormat {
  const within = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max
  if (!within(input.cols, 1, 16) || !within(input.rows, 1, 16)) throw new Error('Columns and rows: 1–16')
  if (!within(input.cellW, 8, 256) || !within(input.cellH, 8, 256)) throw new Error('Cell size: 8–256 px')
  const layout = input.layout.trim().slice(0, 800)
  return {
    id: 'custom', engines: ['MV', 'MZ'], kind: 'walk', title: l3('Custom template', '自定义模板', 'カスタムテンプレート'),
    cols: input.cols, rows: input.rows, cellW: input.cellW, cellH: input.cellH,
    rowLabels: Array.from({ length: input.rows }, (_, i) => 'row ' + (i + 1)), fileName: '$Custom', subject: 'an original character',
    layout: `A sheet of ${input.cols} columns × ${input.rows} rows of equal ${input.cellW}×${input.cellH} cells. ${layout}`,
  }
}
