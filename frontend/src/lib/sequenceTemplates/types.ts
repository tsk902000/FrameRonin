import type { Lang } from '../../i18n/locales'

export type Localized = Readonly<Record<Lang, string>>

export function l(en: string, zh: string, ja: string): Localized {
  return { en, zh, ja }
}

/** Template groups, in the order the catalogue lists them (same groups as the hosted catalogue). */
export const TEMPLATE_GROUPS = ['basic', 'assets', 'sword', 'spear', 'combat', 'stance', 'casting', 'mechanism', 'life', 'fist', 'beast'] as const
export type TemplateGroup = typeof TEMPLATE_GROUPS[number]

/** Recommended frame counts: one, one and a half or two seconds of motion. */
export type RecommendedFrames = 24 | 36 | 54

export interface TemplateOption {
  readonly id: string
  readonly label: Localized
}

export function o(id: string, en: string, zh: string, ja: string): TemplateOption {
  return { id, label: l(en, zh, ja) }
}

interface FieldBase {
  readonly id: string
  readonly label: Localized
  /** Mode ids that show this field; every mode when missing. */
  readonly when?: readonly string[]
  /** Visual-effect field: "none" keeps the sheet free of effects. */
  readonly effect?: boolean
}

export interface SelectField extends FieldBase {
  readonly kind: 'select'
  readonly options: readonly TemplateOption[]
  /** Allows a typed value besides the listed options. */
  readonly custom: boolean
  readonly initial: string
}

export interface TextField extends FieldBase {
  readonly kind: 'text'
  readonly initial?: Localized
  readonly placeholder?: Localized
}

export interface CountField extends FieldBase {
  readonly kind: 'count'
  readonly initial: number
  readonly min: number
  readonly max: number
}

export type TemplateField = SelectField | TextField | CountField

export interface TemplateMode extends TemplateOption {
  /** Motion text added after the template body for this branch. */
  readonly body: Localized
}

export interface SequenceTemplate {
  /** T01–T30 and U01–U20, as in the hosted catalogue. */
  readonly id: string
  readonly title: Localized
  readonly group: TemplateGroup
  readonly frames: RecommendedFrames
  readonly tags: readonly Localized[]
  readonly body: Localized
  readonly modes?: readonly TemplateMode[]
  readonly fields: readonly TemplateField[]
}

/** Field id → option id, custom text, free text or a whole number; "mode" holds the branch id. */
export type TemplateValues = Readonly<Record<string, string>>
