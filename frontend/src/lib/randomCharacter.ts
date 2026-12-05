import type { Lang } from '../i18n/locales'
import { choosePack, packOptions } from './randomCharacterPacks'
import { FIELD_GROUPS, RAW_FIELDS, type FieldGroup, type RawField } from './randomCharacterPools'

export { FIELD_GROUPS, type FieldGroup }

export interface CharacterOption {
  zh: string
  en: string
  exotic: boolean
}

export interface CharacterField {
  key: string
  group: FieldGroup
  label: Readonly<Record<Lang, string>>
  options: readonly CharacterOption[]
}

/** Field values, the fields used in the description, the fields kept on re-draws and the regular filter. */
export interface CharacterDesign {
  values: Readonly<Record<string, string>>
  included: readonly string[]
  locked: readonly string[]
  regular: boolean
}

export type RandomSource = () => number

export const GROUP_LABELS: Readonly<Record<FieldGroup, Readonly<Record<Lang, string>>>> = {
  identity: { zh: '基础身份', en: 'Identity', ja: '基本情報' },
  world: { zh: '世界背景', en: 'World', ja: '世界' },
  appearance: { zh: '外貌特征', en: 'Appearance', ja: '外見' },
  outfit: { zh: '服装材质', en: 'Outfit', ja: '服装' },
  equipment: { zh: '装备配饰', en: 'Equipment', ja: '装備' },
}

function parseField(raw: RawField): CharacterField {
  const [zh, en, ja] = raw.label
  return {
    key: raw.key,
    group: raw.group,
    label: { zh, en, ja },
    options: raw.pool.map(entry => {
      const exotic = entry.startsWith('*')
      const [zhText, enText] = (exotic ? entry.slice(1) : entry).split('|')
      return { zh: zhText, en: enText ?? zhText, exotic }
    }),
  }
}

export const CHARACTER_FIELDS: readonly CharacterField[] = RAW_FIELDS.map(parseField)
const FIELD_KEYS = CHARACTER_FIELDS.map(field => field.key)
const DEFAULT_INCLUDED = ['age', 'gender', 'occupation', 'species', 'world', 'hair', 'hairColor', 'eyes', 'physique', 'body', 'pants', 'shoes', 'accessory']
const STORAGE_KEY = 'frameronin.randomCharacterDesign'
const MAX_VALUE_LENGTH = 80

export function emptyDesign(): CharacterDesign {
  return { values: {}, included: DEFAULT_INCLUDED, locked: [], regular: false }
}

export function optionText(option: CharacterOption, lang: Lang): string {
  return lang === 'zh' ? option.zh : option.en
}

/** Options for a field; "regular" keeps humans and, for setting fields, the coherent wuxia / fantasy / modern packs. */
export function fieldOptions(field: CharacterField, regular: boolean): readonly CharacterOption[] {
  if (!regular) return field.options
  if (field.key === 'species') return field.options.filter(option => option.en === 'human')
  return packOptions(field.key) ?? field.options.filter(option => !option.exotic)
}

/** Values a re-draw keeps and shows: locked fields, and used fields outside the re-drawn set. */
function keptValues(design: CharacterDesign, keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(design.values).filter(([key, value]) =>
    value.trim() && (design.locked.includes(key) || (!keys.includes(key) && design.included.includes(key)))))
}

/**
 * Re-draws the given fields (default: every included field), keeping locked ones. In regular mode one setting pack
 * is chosen first (matching the kept values) and every setting field is drawn from it.
 */
export function randomizeDesign(design: CharacterDesign, lang: Lang, keys: readonly string[] = design.included, random: RandomSource = Math.random): CharacterDesign {
  const values = { ...design.values }
  const pack = design.regular ? choosePack(keptValues(design, keys), random) : undefined
  for (const field of CHARACTER_FIELDS) {
    if (!keys.includes(field.key) || design.locked.includes(field.key)) continue
    const options = pack?.fields[field.key] ?? fieldOptions(field, design.regular)
    if (!options.length) continue
    values[field.key] = optionText(options[Math.floor(random() * options.length) % options.length], lang)
  }
  return { ...design, values }
}

/** One readable description line built from the included, non-empty fields. */
export function describeDesign(design: CharacterDesign, lang: Lang): string {
  const [pair, separator] = lang === 'zh' ? ['：', '；'] : [': ', '; ']
  return CHARACTER_FIELDS
    .filter(field => design.included.includes(field.key) && design.values[field.key]?.trim())
    .map(field => `${field.label[lang]}${pair}${design.values[field.key].trim()}`)
    .join(separator)
}

/** A fresh character for one draw, honouring locks, the include set and the regular filter. */
export function drawRandomDescription(design: CharacterDesign, lang: Lang, random: RandomSource = Math.random): string {
  return describeDesign(randomizeDesign(design, lang, design.included, random), lang)
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string' && FIELD_KEYS.includes(key)) : []
}

export function sanitizeDesign(raw: unknown): CharacterDesign {
  if (!raw || typeof raw !== 'object') return emptyDesign()
  const value = raw as Record<string, unknown>
  const values: Record<string, string> = {}
  if (value.values && typeof value.values === 'object') {
    for (const [key, text] of Object.entries(value.values as Record<string, unknown>)) {
      if (FIELD_KEYS.includes(key) && typeof text === 'string') values[key] = text.slice(0, MAX_VALUE_LENGTH)
    }
  }
  const included = stringList(value.included)
  return { values, included: included.length ? included : DEFAULT_INCLUDED, locked: stringList(value.locked), regular: value.regular === true }
}

export function loadDesign(): CharacterDesign {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? sanitizeDesign(JSON.parse(stored)) : emptyDesign()
  } catch {
    return emptyDesign()
  }
}

export function saveDesign(design: CharacterDesign): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(design))
  } catch {
    // The design stays in memory when storage is unavailable.
  }
}
