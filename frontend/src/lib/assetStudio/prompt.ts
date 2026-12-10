import { cleanName } from '../customActions/result'
import { OCTOPATH_HD2D_CRAFT } from '../hd2dStyle'
import type { BatchPlan } from './plan'
import type { StudioSettings } from './settings'
import type { StudioKind } from './types'

const MAX_THEME = 300

const ROLE: Record<StudioKind, string> = {
  weapon: 'You are a senior pixel artist making production-ready weapon sprites for an HD-2D JRPG. Draw one image: a pixel-art sprite sheet of game weapons.',
  object: 'You are a senior pixel artist making production-ready map objects and item icons for an HD-2D JRPG. Draw one image: a pixel-art sprite sheet of game objects and items.',
  effect: 'You are a senior pixel artist making production-ready battle effect animations for an HD-2D JRPG. Draw one image: a pixel-art sprite sheet of effect animation frames.',
}

const SHARP = 'Generate at the highest available resolution so every pixel cluster reads sharply.'
const ONE_HAND = 'Every drawing shares one pixel size, outline weight, palette and light direction (from the upper left), as if one artist drew the whole sheet in one sitting.'
/** Glowing effects: no outlines or rim light, which belong to solid sprites. */
const GLOW_CRAFT = 'Art style: hand-pixelled 16-bit/32-bit JRPG battle effect animation (classic SNES-PS1 console RPG quality) made to play over HD-2D sprites. '
  + 'Build every shape from flat stepped colour bands, from a white-hot core through a saturated mid tone to a deep edge colour, with hard pixel edges and deliberate pixel clusters. '
  + 'No outlines, no anti-aliasing, no smooth airbrushed gradients, no lens flare, no photographic smoke and no 3D render look.'
const DARK_CRAFT = 'Art style: hand-pixelled 16-bit/32-bit JRPG battle effect animation (classic SNES-PS1 console RPG quality) made to play over HD-2D sprites. '
  + 'These effects are dark: draw them opaque, in flat stepped bands of dark tones with a few lighter accents, with hard pixel edges and deliberate pixel clusters. '
  + 'No anti-aliasing, no smooth airbrushed gradients, no photographic smoke and no 3D render look.'

const FLAT_FACING = 'Shields, orbs and books face the viewer instead.'
const WEAPON_VIEW: Record<string, string> = {
  icon: `Draw every weapon as an inventory icon lying on the diagonal, grip at the lower left and tip at the upper right. ${FLAT_FACING}`,
  upright: `Draw every weapon upright and seen flat from the side, grip at the bottom and tip at the top, so it can be placed in a character’s hand. ${FLAT_FACING}`,
  flat: `Draw every weapon lying horizontally and seen flat from the side, grip on the left and tip pointing right. ${FLAT_FACING}`,
}
const OBJECT_VIEW: Record<string, string> = {
  topdown: 'Map objects (marked with a size in tiles) are seen in the classic top-down RPG three-quarter view: the front face and a little of the top are visible, and the base sits at the bottom of the cell.',
  side: 'Map objects (marked with a size in tiles) are seen straight from the side, as in a platformer, standing on the bottom of the cell.',
}
const SIZE_NAMES = ['small', 'medium', 'large', 'very large'] as const

const GUIDE = 'Reference 1 is a layout guide. Every grey shape marks one cell to fill, and its size and position show how much of the cell the drawing covers. Replace each grey shape with the drawing listed for that cell. Do not draw the grey shapes themselves, and leave cells without a shape empty.'

interface Segment { row: number; frame: number; count: number; column: number }

function range(from: number, to: number): string {
  return from === to ? `${from}` : `${from}–${to}`
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/** The grid's proportions in lowest terms, e.g. 3 × 3 cells make a 1:1 image. */
function aspect(columns: number, lines: number): string {
  let a = columns, b = lines
  while (b) [a, b] = [b, a % b]
  return `${columns / a}:${lines / a}`
}

/** Cells of one image line that belong to the same row, in order. */
function segments(plan: BatchPlan, line: number): Segment[] {
  const found: Segment[] = []
  for (const cell of plan.cells) {
    if (cell.line !== line) continue
    const last = found.at(-1)
    if (last && last.row === cell.row) last.count++
    else found.push({ row: cell.row, frame: cell.frame, count: 1, column: cell.column })
  }
  return found
}

function sizeNote(kind: StudioKind, plan: BatchPlan, row: number, settings: StudioSettings): string {
  const item = plan.rows[row]!
  if (kind === 'weapon') return settings.relative ? ` [${SIZE_NAMES[(item.size ?? 2) - 1]}]` : ''
  if (kind === 'object') return item.tiles ? ` [${item.tiles[0]}×${item.tiles[1]} tiles]` : ' [item icon]'
  return ''
}

function segmentText(kind: StudioKind, plan: BatchPlan, segment: Segment, settings: StudioSettings): string {
  const row = plan.rows[segment.row]!
  const where = `column${segment.count > 1 ? 's' : ''} ${range(segment.column + 1, segment.column + segment.count)}`
  const name = `${row.names.en}${sizeNote(kind, plan, segment.row, settings)}`
  if (row.frames === 1) return `${where} — ${name}: ${row.prompt}`
  const part = range(segment.frame + 1, segment.frame + segment.count)
  if (row.designs) return `${where} — ${name}, designs ${part} of ${row.frames}, each clearly different in shape and colour, one per cell: ${row.prompt}`
  // An object's fixed frames that do not loop are states (a closed and an open chest), not motion.
  if (kind !== 'effect' && !row.loop) return `${where} — ${name}, the same object in ${row.frames} states, one per cell in the order given: ${row.prompt}`
  if (segment.frame > 0) return `${where} — ${row.names.en} (continued), frames ${part} of ${row.frames}`
  const ending = row.loop ? 'a seamless loop, so the last frame leads back into the first' : 'plays once, from a small but clear first frame to a thin fading trace in the last'
  return `${where} — ${name}, frames ${part} of ${row.frames} in time order: ${row.prompt}; ${ending}`
}

function lineText(kind: StudioKind, plan: BatchPlan, line: number, settings: StudioSettings): string {
  const parts = segments(plan, line)
  const used = parts.reduce((sum, part) => sum + part.count, 0)
  const empty = used < plan.columns ? `; leave column${plan.columns - used > 1 ? 's' : ''} ${range(used + 1, plan.columns)} empty` : ''
  return `Row ${line + 1}: ${parts.map(part => segmentText(kind, plan, part, settings)).join('; ')}${empty}.`
}

function styleText(kind: StudioKind, plan: BatchPlan): string[] {
  if (kind === 'effect') return [`${plan.screen === 'black' ? GLOW_CRAFT : DARK_CRAFT} ${SHARP}`]
  return [`${OCTOPATH_HD2D_CRAFT} ${SHARP}`, ONE_HAND]
}

function kindRules(kind: StudioKind, plan: BatchPlan, settings: StudioSettings): string[] {
  if (kind === 'weapon') return [
    'Each cell holds exactly one weapon, complete and uncropped, drawn alone: no hand, no character and no sheath unless one is named.',
    WEAPON_VIEW[settings.view] ?? WEAPON_VIEW.icon!,
    settings.relative
      ? 'Keep the weapons to scale with each other. The size of each is listed with it: small spans about 45% of its cell, medium 60%, large 80% and very large 92%.'
      : 'Every weapon spans about 85% of its cell.',
  ]
  if (kind === 'object') return [
    'Each cell holds exactly one object, complete and uncropped, drawn alone with no floor tile, ground or character.',
    OBJECT_VIEW[settings.view] ?? OBJECT_VIEW.topdown!,
    'Items (marked as item icon) are front-facing inventory icons centred in their cell.',
    'Every object spans about 85% of its cell along its longer side; a size in tiles gives the proportions of its outline, width first.',
    plan.rows.some(row => row.frames > 1 && !row.designs)
      ? 'An object listed across several cells is the same object in each of them: identical size, position, angle and colours, with only the described change between cells.' : '',
  ]
  return [
    'Each cell is one animation frame, centred, with the whole effect inside the cell and a clear margin to the cell edges. Draw only the effect: no character, weapon, hand, ground line or scenery.',
    `Effects that travel or point somewhere move toward the ${settings.view === 'right' ? 'right' : 'left'}.`,
    'Time runs left to right. Neighbouring frames differ clearly, so the motion reads: an effect that plays once grows from a small start to a peak near the middle and thins out toward its last frame.',
    // Asked to start from nothing and end faded out, the model spent the first and last frames on a single speck.
    'Every listed frame holds a drawing that can be seen at a glance, the first and the last included: never a lone dot or speck.',
    'The effect keeps its centre at the same point in every cell, so the animation does not jitter, and at its largest it spans about 80% of the cell.',
  ]
}

function backgroundText(plan: BatchPlan, settings: StudioSettings): string {
  if (plan.screen === 'black') return 'Background: the background is flat pure black (#000000) in every cell and between them, never a checkerboard and never transparent. Draw light and glow as they look against black, with no grey haze, vignette or stars.'
  return `Background: fill everything that is not a drawing, including empty cells, with one flat, uniform ${settings.backgroundName} (${settings.background}), with no gradient, texture, vignette or shadow on it. Do not use that colour inside the drawings.`
}

/** Prompt for one generated sheet. `styleReference` says whether a style reference image is sent after the guide. */
export function batchPrompt(kind: StudioKind, plan: BatchPlan, settings: StudioSettings, styleReference: boolean): string {
  const theme = cleanName(settings.theme, MAX_THEME)
  return [
    ROLE[kind],
    `Layout: the image is divided into exactly ${plural(plan.columns, 'column')} and ${plural(plan.lines, 'row')} of equal square cells (image aspect ratio ${aspect(plan.columns, plan.lines)}), edge to edge with no outer margin and no gaps. The cells are invisible: the background runs unbroken across the whole image, with no line, border or frame between cells. Every drawing stays inside its own cell with clear background around it; nothing touches or crosses a cell edge.`,
    settings.guide ? GUIDE : '',
    ...styleText(kind, plan),
    theme ? `Theme for everything on the sheet: ${theme}.` : '',
    styleReference ? `Reference ${settings.guide ? 2 : 1} shows the art style, palette and level of detail to match. Do not copy its subject.` : '',
    ...kindRules(kind, plan, settings),
    'Cells, rows from the top and columns from the left:',
    ...Array.from({ length: plan.lines }, (_, line) => lineText(kind, plan, line, settings)),
    backgroundText(plan, settings),
    kind === 'effect'
      ? 'Never draw text, numbers, labels, grid lines, cell borders, frames, characters or scenery.'
      : 'Never draw text, numbers, labels, grid lines, cell borders, frames, drop shadows, cast shadows or scenery.',
  ].filter(Boolean).join('\n')
}
