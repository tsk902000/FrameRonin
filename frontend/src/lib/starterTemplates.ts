/** Starter character templates: single sprites, multi-size sheets, batch conversion and the high-pixel pair. */
export type StarterTemplateId =
  | 'fixed-height' | 'trimmed' | 'classic' | 'single-128' | 'source-height' | 'multisize' | 'multisize-2' | 'nine-head'
  | 'more-sizes' | 'custom-height' | 'multi-image' | 'high-pixel'

export type StarterKind = 'single' | 'sheet' | 'dual' | 'batch'

/** One character on a multi-size sheet: its height on the 256×256 logical canvas, and its head count when fixed. */
export interface SheetSlot {
  height: number
  heads?: number
}

export interface StarterTemplate {
  id: StarterTemplateId
  kind: StarterKind
  /** Uses the chosen target height (32–256 px). */
  usesHeight: boolean
  reference: 'optional' | 'required' | 'none'
  slots?: readonly SheetSlot[]
}

export const LOGICAL_CANVAS = 256
/** Logical canvas of the single 128 template: one character and its gear, trimmed to their outline afterwards. */
export const SINGLE_CANVAS = 128
export const FIXED_HEIGHTS: readonly number[] = [256, 224, 192, 160, 128, 96, 64, 32]
export const HEIGHT_MIN = 32
export const HEIGHT_MAX = 256
export const HIGH_PIXEL_HEIGHT = 384
export const MAX_DRAWS = 10
export const DESCRIPTION_LIMIT = 1000
export const DEFAULT_BACKGROUND = '#ffffff'

const heads = (values: number[], height: number): SheetSlot[] => values.map(count => ({ height, heads: count }))

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  { id: 'fixed-height', kind: 'single', usesHeight: true, reference: 'optional' },
  { id: 'trimmed', kind: 'single', usesHeight: true, reference: 'optional' },
  { id: 'classic', kind: 'single', usesHeight: false, reference: 'optional' },
  { id: 'single-128', kind: 'single', usesHeight: false, reference: 'optional' },
  { id: 'source-height', kind: 'single', usesHeight: true, reference: 'required' },
  { id: 'multisize', kind: 'sheet', usesHeight: false, reference: 'optional', slots: [144, 112, 80, 56, 40, 28].map(height => ({ height })) },
  { id: 'multisize-2', kind: 'sheet', usesHeight: false, reference: 'optional', slots: [96, 84, 72, 64, 56, 48, 40, 34, 28, 22].map(height => ({ height })) },
  { id: 'nine-head', kind: 'sheet', usesHeight: false, reference: 'optional', slots: heads([4, 4.5, 5, 5.5, 6, 6.5, 7], 104) },
  { id: 'more-sizes', kind: 'sheet', usesHeight: false, reference: 'optional', slots: [112, 96, 88, 80, 72, 64, 56, 48, 44, 40, 36, 32, 28].map(height => ({ height })) },
  { id: 'custom-height', kind: 'single', usesHeight: false, reference: 'required' },
  { id: 'multi-image', kind: 'batch', usesHeight: false, reference: 'none' },
  { id: 'high-pixel', kind: 'dual', usesHeight: false, reference: 'none' },
]

export function starterTemplate(id: StarterTemplateId): StarterTemplate {
  return STARTER_TEMPLATES.find(template => template.id === id) ?? STARTER_TEMPLATES[0]
}

export function isStarterTemplateId(value: unknown): value is StarterTemplateId {
  return STARTER_TEMPLATES.some(template => template.id === value)
}

export function validHeight(value: number): boolean {
  return Number.isInteger(value) && value >= HEIGHT_MIN && value <= HEIGHT_MAX
}

/** Normalises a user colour to lower-case #rrggbb, or null when it is not a six-digit hex code. */
export function normalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, '')
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null
}

export interface StarterPromptInput {
  template: StarterTemplate
  description: string
  nonHumanoid: boolean
  background: string
  height: number
  hasReference: boolean
  /** Visible height of the size sample, for custom-height. */
  sampleHeight?: number
}

const DEFAULT_SUBJECT = 'a traveling botanist with a green coat, a brown satchel and a copper lantern'

const PIXEL_ART_CRAFT =
  'Art style: authentic 16-bit/32-bit HD-2D JRPG pixel-art game sprite (Octopath Traveler / classic console RPG quality), deliberate pixel clusters, crisp 1px dark selective outline (sel-out), limited cohesive color palette with 3–4 clear shading tones per material, hard pixel edges, zero anti-aliasing, zero blur, zero smooth painterly gradients, zero 3D render look, and zero mixels.'

const ORTHOGRAPHIC_FRAMING =
  'Framing: orthographic 3/4 front RPG game sprite view, single centered full-body figure from head to feet filling roughly 80–85% of the canvas height with clean uniform margins on all four sides (never cropped at any edge).'

function anatomy(nonHumanoid: boolean): string {
  return nonHumanoid
    ? 'The subject is a non-humanoid creature: keep its natural anatomy, limb count, stance and appendages such as wings or a tail; do not give it human arms, legs or an upright pose. Maintain a clear, instantly readable silhouette.'
    : 'Full body, neutral standing pose, arms slightly away from the torso so the silhouette, hands, clothing and legs read clearly without overlap.'
}

function subjectLine(input: StarterPromptInput): string {
  const text = input.description.trim()
  if (input.hasReference) return `Use the attached reference for the character's identity, outfit, silhouette and palette.${text ? ` Notes: ${text}` : ''}`
  return `Character: ${text || DEFAULT_SUBJECT}.`
}

function sheetLines(slots: readonly SheetSlot[]): string[] {
  const fixedHeads = slots.every(slot => slot.heads)
  const list = slots.map((slot, index) => fixedHeads ? `${index + 1}) ${slot.heads} heads tall` : `${index + 1}) ${slot.height} px`).join(', ')
  return [
    `Draw the same character ${slots.length} times on one square sheet that represents a ${LOGICAL_CANVAS}×${LOGICAL_CANVAS} logical pixel canvas.`,
    fixedHeads
      ? `Every copy is ${slots[0].height} logical pixels tall but uses a different head-to-body ratio: ${list}.`
      : `Character heights in logical pixels, tallest first: ${list}.`,
    'Place them left to right, top to bottom in that order, each standing on its row baseline.',
    'Leave at least 8 logical pixels of empty background between characters; they must never touch or overlap.',
    'Smaller copies simplify detail cleanly while preserving the exact same identity, silhouette, palette and pose.',
    PIXEL_ART_CRAFT,
  ]
}

function singleLines(input: StarterPromptInput): string[] {
  switch (input.template.id) {
    case 'source-height':
      return ['Redraw the attached image as clean pixel art. Keep every element of the subject, its pose and its composition; replace only the background.',
        `The subject must read clearly at ${input.height} pixels tall.`,
        PIXEL_ART_CRAFT]
    case 'custom-height':
      return [`Reference 1 is a size sample already at the target pixel scale (${input.sampleHeight ?? 'its'} px tall). Reference 2 is the new character.`,
        'Draw the new character with the same height, framing, proportions, pose and pixel density as the sample.',
        PIXEL_ART_CRAFT]
    case 'high-pixel':
      return ['Create one original, highly detailed full-body pixel-art character with fine, deliberate pixel clusters, suitable for a sprite about 384 pixels tall.',
        PIXEL_ART_CRAFT,
        ORTHOGRAPHIC_FRAMING]
    case 'classic':
      return ['Create one original full-body pixel-art game character with a clear readable silhouette and hard pixel edges.',
        PIXEL_ART_CRAFT,
        ORTHOGRAPHIC_FRAMING]
    case 'single-128':
      return [
        `Draw one original full-body pixel-art game character on a square sheet that stands for a ${SINGLE_CANVAS}×${SINGLE_CANVAS} logical pixel canvas, one art pixel per logical pixel.`,
        'Include any weapon, shield or carried gear with the character, and keep all of it inside the canvas with at least 6 logical pixels of empty background on every side; the figure fills most of the height.',
        'Use hard pixel edges, a limited palette and a clean dark outline so it reads clearly at this size.',
        PIXEL_ART_CRAFT,
      ]
    default:
      return [`Create one original full-body pixel-art game character designed to read clearly as a ${input.height}-pixel-tall sprite, with hard pixel edges.`,
        PIXEL_ART_CRAFT,
        ORTHOGRAPHIC_FRAMING]
  }
}

export function starterPrompt(input: StarterPromptInput): string {
  const body = input.template.kind === 'sheet' && input.template.slots ? sheetLines(input.template.slots) : singleLines(input)
  const subject = input.template.id === 'source-height' || input.template.id === 'custom-height' ? '' : subjectLine(input)
  return [
    ...body,
    subject,
    input.template.id === 'source-height' ? '' : anatomy(input.nonHumanoid),
    `Fill the whole background with flat ${input.background}, edge to edge. No floor, no ground shadow, no drop shadow, no text, no border, no grid, no watermark, and no extra characters.`,
  ].filter(Boolean).join('\n')
}

export interface MaterialPromptInput {
  background: string
  hasSample: boolean
  hasCharacter: boolean
  sampleHeight?: number
}

/** One batch-conversion request: reference 1 is the material, then the optional sample and new-character art. */
export function materialPrompt(input: MaterialPromptInput): string {
  let next = 2
  const sample = input.hasSample
    ? `Reference ${next++} is a size sample character (${input.sampleHeight ?? 'known'} px tall): match its pixel density exactly and size the subject plausibly relative to it.`
    : 'Use a consistent, readable pixel density.'
  const character = input.hasCharacter
    ? `Reference ${next} is a new character: wherever the material shows a character, replace it with this one, keeping the material's pose and framing.`
    : ''
  return [
    'Reference 1 is a material image. Convert it into one clean pixel-art game sprite.',
    'Plants, animals and objects keep their natural form and proportions; characters keep their pose.',
    sample,
    character,
    `Fill the whole background with flat ${input.background}. No floor, shadow, text or border.`,
  ].filter(Boolean).join('\n')
}
