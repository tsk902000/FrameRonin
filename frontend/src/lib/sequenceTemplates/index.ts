import type { Lang } from '../../i18n/locales'
import { TEMPLATES_T01_T15 } from './catalogBasic'
import { TEMPLATES_T16_T30 } from './catalogMore'
import { TEMPLATES_U01_U20 } from './catalogUnified'
import { l, TEMPLATE_GROUPS, type Localized, type SequenceTemplate, type TemplateField, type TemplateGroup, type TemplateValues } from './types'

export * from './types'

/** Longest typed value (custom option or free text) a template field accepts. */
export const TEMPLATE_VALUE_LIMIT = 200

export const GROUP_LABELS: Readonly<Record<TemplateGroup, Localized>> = {
  basic: l('Basic motion', '基础动作', '基本動作'),
  assets: l('Asset tidy-up', '素材整理', '素材整理'),
  sword: l('Swordplay', '剑术', '剣術'),
  spear: l('Spear', '枪法', '槍術'),
  combat: l('Combat', '战斗', '戦闘'),
  stance: l('Stance', '姿态', '構え'),
  casting: l('Casting', '施术', '術'),
  mechanism: l('Mechanisms and effects', '机关与特效', '仕掛けとエフェクト'),
  life: l('Daily life', '生活剧情', '日常'),
  fist: l('Fist', '拳法', '拳法'),
  beast: l('Beasts', '兽类', '獣'),
}

function checked(templates: readonly SequenceTemplate[]): readonly SequenceTemplate[] {
  const ids = new Set<string>()
  for (const template of templates) {
    if (ids.has(template.id) || !TEMPLATE_GROUPS.includes(template.group)) throw new Error('Invalid sequence template ' + template.id)
    ids.add(template.id)
  }
  return templates
}

/** All 50 templates, T01–T30 then U01–U20. */
export const SEQUENCE_TEMPLATES: readonly SequenceTemplate[] = checked([...TEMPLATES_T01_T15, ...TEMPLATES_T16_T30, ...TEMPLATES_U01_U20])

export function templateToken(template: SequenceTemplate): string {
  return '##' + template.id
}

export function searchTemplates(query: string, group: TemplateGroup | 'all'): SequenceTemplate[] {
  const needle = query.trim().toLowerCase()
  return SEQUENCE_TEMPLATES.filter(template => {
    if (group !== 'all' && template.group !== group) return false
    if (!needle) return true
    const words = [template.id, templateToken(template), ...Object.values(template.title), ...Object.values(GROUP_LABELS[template.group]),
      ...template.tags.flatMap(tag => Object.values(tag))]
    return words.some(word => word.toLowerCase().includes(needle))
  })
}

export function templateMode(template: SequenceTemplate, values: TemplateValues): string | undefined {
  const modes = template.modes
  if (!modes?.length) return undefined
  return modes.some(mode => mode.id === values.mode) ? values.mode : modes[0].id
}

export function visibleFields(template: SequenceTemplate, values: TemplateValues): TemplateField[] {
  const mode = templateMode(template, values)
  return template.fields.filter(field => !field.when || (mode !== undefined && field.when.includes(mode)))
}

export function initialValues(template: SequenceTemplate, lang: Lang): TemplateValues {
  const entries = template.fields.map((field): [string, string] => {
    if (field.kind === 'select') return [field.id, field.initial]
    if (field.kind === 'count') return [field.id, String(field.initial)]
    return [field.id, field.initial?.[lang] ?? '']
  })
  const mode = template.modes?.[0]?.id
  return Object.fromEntries(mode ? [['mode', mode], ...entries] : entries)
}

/** Shown text of a field value: the option label, or the typed value. */
export function fieldText(field: TemplateField, value: string | undefined, lang: Lang): string {
  const raw = (value ?? '').trim()
  if (field.kind !== 'select') return raw
  return field.options.find(option => option.id === raw)?.label[lang] ?? raw
}

/** Field ids whose value is invalid: counts outside the range, unknown fixed options, or overlong text. */
export function invalidFields(template: SequenceTemplate, values: TemplateValues): string[] {
  return visibleFields(template, values).filter(field => {
    const value = (values[field.id] ?? '').trim()
    if (field.kind === 'count') return !/^\d+$/.test(value) || Number(value) < field.min || Number(value) > field.max
    if (field.kind === 'select' && !field.custom) return !field.options.some(option => option.id === value)
    return value.length > TEMPLATE_VALUE_LIMIT
  }).map(field => field.id)
}

/** The motion block a template inserts: title line, body, branch text and one "Label · value" line per filled field. */
export function composeTemplate(template: SequenceTemplate, values: TemplateValues, lang: Lang, importedBody = ''): string {
  const mode = template.modes?.find(entry => entry.id === templateMode(template, values))
  const lines = visibleFields(template, values).flatMap(field => {
    const shown = fieldText(field, values[field.id], lang)
    return shown ? [`${field.label[lang]} · ${shown}`] : []
  })
  return [
    `${templateToken(template)} ${template.title[lang]}`,
    importedBody || template.body[lang] + (mode ? ' ' + mode.body[lang] : ''),
    ...(importedBody && mode ? [mode.label[lang]] : []),
    ...lines,
  ].join('\n')
}
