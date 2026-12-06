/** Prompts for the advanced reskin workflow (character design, full sequence, repair), written for local image agents. */
import type { BeardOption, CapeOption, CharacterDesign, ChunkLayout, HelmetOption } from './reskinProject'

/** The local image bridge accepts prompts up to this length. */
export const PROJECT_PROMPT_LIMIT = 4000

const CAPES: Record<CapeOption, string> = {
  none: 'no cape or cloak', short: 'a short cape that ends at the waist', long: 'a long cape that reaches the calves',
  hooded: 'a hooded cloak', tattered: 'a tattered cape with a frayed hem',
}
const HELMETS: Record<HelmetOption, string> = {
  none: 'no helmet, so the head and hair stay visible', open: 'an open-faced helmet', full: 'a closed helm that covers the face',
  horned: 'a helmet with two horns', circlet: 'a thin metal circlet instead of a helmet',
}
const BEARDS: Record<BeardOption, string> = {
  none: 'clean-shaven', stubble: 'light stubble', short: 'a short trimmed beard', long: 'a long beard', braided: 'a braided beard',
}

/** One line summarising the chosen costume options. */
export function costumeLine(design: CharacterDesign): string {
  const colour = design.cape !== 'none' && design.capeColor.trim() ? ` in ${design.capeColor.trim()}` : ''
  return `Costume: ${CAPES[design.cape]}${colour}; ${HELMETS[design.helmet]}; ${BEARDS[design.beard]}.`
}

/** Appearance reference views attached after the fixed references, in this order. */
export function referenceLines(views: readonly string[], first: number): string[] {
  return views.map((view, i) => `Reference ${first + i} shows the new character's ${view} view; follow its look, not its pose.`)
}

function gridLine(layout: ChunkLayout, frames: readonly number[]): string {
  const numbers = frames.map(frame => frame + 1).join(', ')
  return `The grid has ${layout.columns} columns and ${layout.rows} rows of ${layout.cellWidth} × ${layout.cellHeight} px cells. ` +
    `In reading order the cells hold source frames ${numbers}; any later cells are empty.`
}

function outputLine(layout: ChunkLayout): string {
  return `Return one transparent PNG of exactly ${layout.columns * layout.cellWidth} × ${layout.rows * layout.cellHeight} px with the same grid. ` +
    'Draw nothing outside the cells, and no text, numbers, borders, grid lines or background.'
}

const PIXEL_STYLE = 'Keep clean pixel art at the source pixel scale: hard edges, no blur, no anti-aliased halo and a limited palette.'

function finish(lines: readonly string[]): string {
  const prompt = lines.filter(Boolean).join('\n')
  if (prompt.length > PROJECT_PROMPT_LIMIT) {
    throw new Error(`Prompt has ${prompt.length} characters (limit ${PROJECT_PROMPT_LIMIT}). Shorten the description or notes.`)
  }
  return prompt
}

export interface DesignPromptInput {
  design: CharacterDesign
  keyframes: readonly number[]
  layout: ChunkLayout
  views: readonly string[]
}

export function designPrompt({ design, keyframes, layout, views }: DesignPromptInput): string {
  return finish([
    'Design a new character for a pixel-art animation by redrawing its keyframes.',
    `Reference 1 holds ${keyframes.length} keyframe${keyframes.length === 1 ? '' : 's'} taken from the source animation. ${gridLine(layout, keyframes)}`,
    'New character: ' + design.description.trim(),
    costumeLine(design),
    ...referenceLines(views, 2),
    'Draw the same new character in every occupied cell, in exactly the pose, facing, size and ground position of that keyframe, so the design can be traced onto the rest of the animation.',
    'Keep the body proportions of the source; change face, hair, outfit, colours and equipment to match the description.',
    PIXEL_STYLE,
    outputLine(layout),
  ])
}

export interface SequencePromptInput {
  design: CharacterDesign
  layout: ChunkLayout
  frames: readonly number[]
  designKeyframes: readonly number[]
  part: { index: number; total: number; frames: number }
  views: readonly string[]
  /** Some cells were left blank because they repeat other frames. */
  skipped: boolean
}

export function sequencePrompt(input: SequencePromptInput): string {
  const { design, layout, frames, designKeyframes, part, views } = input
  const keys = designKeyframes.map(frame => frame + 1).join(', ')
  return finish([
    'Reskin part of a pixel-art animation with an approved character design.',
    `Reference 1 is the source motion. ${gridLine(layout, frames)}`,
    `Reference 2 is the approved design: the new character already drawn over source frames ${keys}. Match its proportions, palette, costume and details exactly.`,
    'Character notes: ' + design.description.trim(),
    costumeLine(design),
    ...referenceLines(views, 3),
    'Redraw every occupied cell as the new character in exactly the same pose, position, facing, size and ground line as the source cell. Keep empty cells empty.',
    input.skipped ? 'Some cells are intentionally empty because they repeat other frames and are filled in afterwards; leave them empty.' : '',
    part.total > 1 ? `This request is part ${part.index + 1} of ${part.total} of a ${part.frames}-frame animation; the other parts are drawn separately, so keep the design identical.` : '',
    PIXEL_STYLE,
    outputLine(layout),
  ])
}

export interface RepairPromptInput {
  design: CharacterDesign
  layout: ChunkLayout
  frames: readonly number[]
  designKeyframes: readonly number[]
  notes: string
  hasCurrent: boolean
  views: readonly string[]
}

export function repairPrompt(input: RepairPromptInput): string {
  const { design, layout, frames, designKeyframes, notes, hasCurrent, views } = input
  const keys = designKeyframes.map(frame => frame + 1).join(', ')
  const designRef = hasCurrent ? 3 : 2
  return finish([
    'Repair problem frames of a pixel-art animation reskin.',
    `Reference 1 is the source motion for the frames to repair. ${gridLine(layout, frames)}`,
    hasCurrent ? 'Reference 2 shows the current redrawn version of the same frames in the same cells. Keep what is correct and fix wrong poses, missing or extra parts, broken outlines and colour drift; empty cells there were never drawn.' : '',
    `Reference ${designRef} is the approved design drawn over source frames ${keys}. Match it exactly.`,
    'Character notes: ' + design.description.trim(),
    costumeLine(design),
    notes.trim() ? 'What to fix: ' + notes.trim() : '',
    ...referenceLines(views, designRef + 1),
    'Redraw every occupied cell in exactly the pose, position, facing, size and ground line of the source cell.',
    PIXEL_STYLE,
    outputLine(layout),
  ])
}
