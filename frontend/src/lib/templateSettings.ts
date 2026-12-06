import { ASPECT_RATIOS, type ApiTemplate, type AspectRatio, templateVariant } from './templateCatalog'

export const RESOLUTIONS = ['1K', '2K', '4K'] as const
export type Resolution = typeof RESOLUTIONS[number]

export const BACKGROUNDS = [
  { value: 'white', hex: '#ffffff' },
  { value: 'green', hex: '#00ff00' },
  { value: 'blue', hex: '#0000ff' },
  { value: 'purple', hex: '#800080' },
] as const
export type BackgroundColor = typeof BACKGROUNDS[number]['value']

export const RENDER_STYLES = ['default', 'cartoon', 'realistic'] as const
export type RenderStyle = typeof RENDER_STYLES[number]

export const LAYOUT_SOURCES = ['publisher', 'local', 'none'] as const
export type LayoutSource = typeof LAYOUT_SOURCES[number]

export const MAX_TEMPLATE_COUNT = 8
export const MAX_DESCRIPTION_LENGTH = 1200
const MAX_PROMPT_LENGTH = 4000
const STORAGE_PREFIX = 'frameronin.templateSettings.'

export const IMPORTED_BODY_LIMIT = MAX_PROMPT_LENGTH - MAX_DESCRIPTION_LENGTH - 1

export interface TemplateSettings {
  importedBody?: string
  description: string
  aspectRatio: AspectRatio
  resolution: Resolution
  count: number
  background: BackgroundColor
  style: RenderStyle
  hasItems: boolean
  variant: string
  layoutSource: LayoutSource
  autoProcess: boolean
  randomEachDraw: boolean
}

/** What the reference list actually carries, so the prompt can describe it in order. */
export interface ReferencePlan {
  layoutCount: number
  layoutKind: 'publisher' | 'imported' | 'local' | 'none'
  packed: boolean
  hasRole: boolean
}

/** Publisher samples are opt-in: opening a template never contacts frameronin.com until the user selects them. */
export function defaultTemplateSettings(template: ApiTemplate): TemplateSettings {
  return {
    description: '',
    aspectRatio: template.defaultAspectRatio ?? 'auto',
    resolution: '1K',
    count: 1,
    background: 'white',
    style: 'default',
    hasItems: false,
    variant: template.variants?.options[0]?.id ?? '',
    layoutSource: template.guide ? 'local' : 'none',
    autoProcess: template.workflow?.autoRun ?? false,
    randomEachDraw: false,
  }
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback
}

/** Validates untrusted stored or restored settings, falling back to template defaults field by field. */
export function sanitizeTemplateSettings(template: ApiTemplate, raw: unknown): TemplateSettings {
  const base = defaultTemplateSettings(template)
  if (!raw || typeof raw !== 'object') return base
  const value = raw as Record<string, unknown>
  const count = typeof value.count === 'number' && Number.isFinite(value.count) ? Math.round(value.count) : base.count
  const variants = template.variants?.options.map(option => option.id) ?? []
  return {
    importedBody: typeof value.importedBody === 'string' && value.importedBody.length <= IMPORTED_BODY_LIMIT ? value.importedBody.trim() : undefined,
    description: typeof value.description === 'string' ? value.description.slice(0, MAX_DESCRIPTION_LENGTH) : base.description,
    aspectRatio: pick(value.aspectRatio, ASPECT_RATIOS, base.aspectRatio),
    resolution: pick(value.resolution, RESOLUTIONS, base.resolution),
    count: Math.min(MAX_TEMPLATE_COUNT, Math.max(1, count)),
    background: pick(value.background, BACKGROUNDS.map(b => b.value), base.background),
    style: pick(value.style, RENDER_STYLES, base.style),
    hasItems: typeof value.hasItems === 'boolean' ? value.hasItems : base.hasItems,
    variant: pick(value.variant, variants, base.variant),
    layoutSource: pick(value.layoutSource, LAYOUT_SOURCES, base.layoutSource),
    autoProcess: typeof value.autoProcess === 'boolean' && template.workflow ? value.autoProcess : base.autoProcess,
    randomEachDraw: typeof value.randomEachDraw === 'boolean' ? value.randomEachDraw : base.randomEachDraw,
  }
}

export function loadTemplateSettings(template: ApiTemplate): TemplateSettings {
  try {
    const stored = sessionStorage.getItem(STORAGE_PREFIX + template.id)
    return sanitizeTemplateSettings(template, stored ? JSON.parse(stored) : null)
  } catch {
    return defaultTemplateSettings(template)
  }
}

export function saveTemplateSettings(template: ApiTemplate, settings: TemplateSettings): void {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + template.id, JSON.stringify(settings))
  } catch {
    // Settings stay in memory when session storage is unavailable.
  }
}

function layoutClause(template: ApiTemplate, plan: ReferencePlan): string {
  if (plan.layoutKind === 'imported') return 'Use the first attached preset sheet for the grid, poses, facing, scale and spacing. Replace its subject with the requested character.'
  if (plan.layoutKind === 'publisher') {
    const images = plan.packed ? 'The first attached image combines the official template samples side by side'
      : plan.layoutCount > 1 ? `The first ${plan.layoutCount} attached images are official template samples from one preset family`
        : 'The first attached image is the official template sample'
    return `${images} for "${template.title.en}". Copy their grid, frame count, pose order, facing, sprite scale, spacing and canvas proportions exactly, but replace the subject. Where the layout text below differs, follow the sample.`
  }
  if (plan.layoutKind === 'local') {
    return 'The first attached image is a layout guide: each outlined box is one frame and the captions name the row. Use it only for placement and scale; never draw its lines, numbers or captions.'
  }
  return ''
}

function styleClause(style: RenderStyle): string {
  if (style === 'cartoon') return 'Render it as a clean cartoon illustration with smooth outlines and flat colour. Do not use pixel art.'
  if (style === 'realistic') return 'Render it in a realistic painted style with natural lighting and detailed materials. Do not use pixel art.'
  return 'Render it as crisp pixel art at the template’s pixel density: deliberate pixel clusters, clean dark selective outlines (sel-out), limited harmonious palette, hard pixel edges, zero anti-aliasing, zero blur, and zero mixels.'
}

function compositionClause(settings: TemplateSettings): string {
  const ratio = settings.aspectRatio === 'auto' ? '' : `aspect ratio ${settings.aspectRatio}, `
  return `Requested output: ${ratio}about ${settings.resolution} resolution.`
}

function sceneLines(template: ApiTemplate, settings: TemplateSettings, description: string): string[] {
  const scene = template.promptOnly!
  return [`${scene.prefix} ${description || template.subject}`, styleClause(settings.style), compositionClause(settings)]
}

function characterLines(template: ApiTemplate, settings: TemplateSettings, plan: ReferencePlan, description: string): string[] {
  const background = BACKGROUNDS.find(b => b.value === settings.background) ?? BACKGROUNDS[0]
  const variantNote = template.variants ? templateVariant(template, settings.variant)?.note : undefined
  const hands = template.kind === 'portrait' || template.kind === 'illustration' ? ''
    : template.handheld ?? (settings.hasItems
      ? 'The character may carry the weapon or item from the description; keep it identical in every frame.'
      : 'Both hands stay empty: no weapons, tools, shields or handheld props.')
  return [
    `Template: ${template.title.en}.`,
    layoutClause(template, plan),
    plan.hasRole ? 'The last attached image is the character to draw: keep their identity, costume, colours and silhouette.' : '',
    `Character: ${(description || template.subject).replace(/[.。;；\s]+$/u, '')}.`,
    variantNote ?? '',
    template.layout ? `Layout: ${template.layout}` : '',
    'Keep proportions, silhouette, pixel scale, palette and foot anchor points identical in every frame, with clear empty margin inside each cell so sprites never cross cell boundaries.',
    `Fill the whole background with flat pure ${background.value} (${background.hex}) so it can be keyed out; no gradient, texture or cast shadow on the backdrop.`,
    styleClause(settings.style),
    hands,
    compositionClause(settings),
    'Do not add text, numbers, labels, UI, grid lines, frame borders or watermarks. Return one finished PNG.',
  ]
}

/** Builds the original FrameRonin request text for one draw. */
export function composeTemplatePrompt(template: ApiTemplate, settings: TemplateSettings, plan: ReferencePlan, description = settings.description): string {
  const text = description.trim().slice(0, MAX_DESCRIPTION_LENGTH)
  if (settings.importedBody) return [settings.importedBody, text].filter(Boolean).join('\n')
  const lines = template.promptOnly ? sceneLines(template, settings, text) : characterLines(template, settings, plan, text)
  return lines.filter(Boolean).join('\n').slice(0, MAX_PROMPT_LENGTH)
}
