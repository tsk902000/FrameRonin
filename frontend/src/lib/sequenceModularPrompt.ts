/**
 * Free Sequence "modular" prompts: four labelled fields (appearance, basic action, specific action,
 * notes) stored in one string so the prompt library, the archive and copy/paste keep working.
 *
 * Stored layout (a marker line, then one marker line per field):
 *   ##FR4
 *   ##A0
 *   <appearance>
 *
 *   ##A1
 *   <basic action>
 *   …
 */
import { insertMotionTemplate } from './sequenceMotionPresets'

export const MODULAR_MARKER = '##FR4'
export const MODULAR_FIELD_COUNT = 4
export const MODULAR_FIELD_LIMIT = 600
/** Longest motion prompt the Free Sequence editor, library and optimiser accept. */
export const MOTION_PROMPT_LIMIT = 2600

export type ModularFields = readonly [string, string, string, string]
export const EMPTY_MODULAR: ModularFields = ['', '', '', '']

/** English labels used when the fields are expanded into the generation prompt. */
const EXPANDED_LABELS = ['Appearance', 'Basic action', 'Specific action', 'Notes'] as const
const MARKER_LINE = /^\s*##(?:FR4|A[0-3])\s*$/

export function isModularPrompt(text: string): boolean {
  return /^\s*##FR4(?:\s|$)/u.test(text)
}

/** Drops lines that would be read as section markers and trims the field. */
function cleanField(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').filter(line => !MARKER_LINE.test(line)).join('\n').trim()
}

export function serializeModular(fields: ModularFields): string {
  const sections = fields.map((field, index) => `##A${index}\n${cleanField(field)}`)
  return MODULAR_MARKER + '\n' + sections.join('\n\n')
}

/** Reads a modular prompt; tolerant of missing sections, extra blank lines and CRLF. Null when not modular. */
export function parseModular(text: string): ModularFields | null {
  if (!isModularPrompt(text)) return null
  const fields = ['', '', '', '']
  let current = -1
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  for (const line of lines.slice(lines.findIndex(entry => /^\s*##FR4/.test(entry)) + 1)) {
    const marker = /^\s*##A([0-3])\s*$/.exec(line)
    if (marker) current = Number(marker[1])
    else if (current >= 0) fields[current] += (fields[current] ? '\n' : '') + line
  }
  return [fields[0].trim(), fields[1].trim(), fields[2].trim(), fields[3].trim()]
}

/** The generation prompt form: labelled sections, empty ones left out. Free prompts pass through unchanged. */
export function expandModularPrompt(text: string): string {
  const fields = parseModular(text)
  if (!fields) return text
  return fields.flatMap((field, index) => field ? [`${EXPANDED_LABELS[index]}: ${field}`] : []).join('\n')
}

/** Starts a modular prompt from free text, which becomes the specific action. */
export function modularFromFree(text: string): string {
  return serializeModular(['', '', text.trim(), ''])
}

export function replaceModularField(fields: ModularFields, index: number, value: string): ModularFields {
  const [a, b, c, d] = fields
  return [index === 0 ? value : a, index === 1 ? value : b, index === 2 ? value : c, index === 3 ? value : d]
}

export function withModularField(text: string, index: number, value: string): string {
  return serializeModular(replaceModularField(parseModular(text) ?? EMPTY_MODULAR, index, value))
}

/**
 * Inserts a motion block while keeping one active template (see insertMotionTemplate). In a modular
 * prompt the block goes into the basic-action field.
 */
export function insertIntoPrompt(current: string, previous: string, next: string): string {
  const fields = parseModular(current)
  if (!fields) return insertMotionTemplate(current, previous, next)
  return withModularField(current, 1, insertMotionTemplate(fields[1], previous, next))
}

/** Every ##token in the text (except the modular markers), for checks that a rewrite kept them. */
export function promptTokens(text: string): string[] {
  const found = text.match(/##[^\s#，。,;；:：]+/gu) ?? []
  return [...new Set(found)].filter(token => !/^##(?:FR4|A[0-3])$/.test(token))
}
