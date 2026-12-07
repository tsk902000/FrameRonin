/**
 * The template language of custom tile export formats (original to SpriteBook, interpreted, never evaluated):
 *   {{name}} or {{a.b}}          a value, optionally piped through a filter: {{name|xml}} (xml, json, csv, upper, lower)
 *   {{#list}}…{{/list}}          repeat for every item (inside, the item's fields and index/number/first/last are in scope)
 *   {{?flag}}…{{/flag}}          only when the value is truthy; {{^flag}}…{{/flag}} only when it is not
 *   {{guid}} / {{guid:key}}      a new GUID, or one GUID per key for the whole export
 */
export type TemplateNode =
  | { kind: 'text'; text: string }
  | { kind: 'value'; path: string[]; filter?: TemplateFilter; line: number }
  | { kind: 'guid'; key?: string }
  | { kind: 'section'; mode: '#' | '?' | '^'; path: string[]; children: TemplateNode[]; line: number }

export type TemplateFilter = 'xml' | 'json' | 'csv' | 'upper' | 'lower'

type Tag = TemplateNode | { kind: 'close'; path: string[] } | { kind: 'open'; mode: '#' | '?' | '^'; path: string[] }
type SectionNode = Extract<TemplateNode, { kind: 'section' }>

const FILTERS: readonly TemplateFilter[] = ['xml', 'json', 'csv', 'upper', 'lower']
const NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/
const GUID_KEY = /^[\w.-]{1,64}$/
const MAX_DEPTH = 8
const LOOP_FIELDS = ['index', 'number', 'first', 'last']

export class TemplateError extends Error {}

function lineOf(source: string, offset: number) {
  return source.slice(0, offset).split('\n').length
}

function parseValue(body: string, line: number): TemplateNode {
  const [name, filter, extra] = body.split('|').map(part => part.trim())
  if (extra !== undefined || !NAME.test(name)) throw new TemplateError(`Line ${line}: "{{${body}}}" is not a valid value`)
  if (filter !== undefined && !FILTERS.includes(filter as TemplateFilter)) {
    throw new TemplateError(`Line ${line}: unknown filter "${filter}" (use ${FILTERS.join(', ')})`)
  }
  return { kind: 'value', path: name.split('.'), filter: filter as TemplateFilter | undefined, line }
}

function parseTag(tag: string, line: number): Tag {
  const body = tag.trim()
  if (body === 'guid') return { kind: 'guid' }
  if (body.startsWith('guid:')) {
    const key = body.slice(5).trim()
    if (!GUID_KEY.test(key)) throw new TemplateError(`Line ${line}: "${body}" needs a key of letters, digits, "_", "-" or "."`)
    return { kind: 'guid', key }
  }
  const mode = body[0]
  if (mode !== '#' && mode !== '?' && mode !== '^' && mode !== '/') return parseValue(body, line)
  const name = body.slice(1).trim()
  if (!NAME.test(name)) throw new TemplateError(`Line ${line}: "{{${body}}}" is not a valid section name`)
  return mode === '/' ? { kind: 'close', path: name.split('.') } : { kind: 'open', mode, path: name.split('.') }
}

const label = (node: SectionNode) => `{{${node.mode}${node.path.join('.')}}}`

/** Parse a template; throws a TemplateError naming the line of the first problem. */
export function parseTemplate(source: string): TemplateNode[] {
  const root: TemplateNode[] = []
  const stack: SectionNode[] = []
  const append = (node: TemplateNode) => (stack.length ? stack[stack.length - 1].children : root).push(node)
  let offset = 0
  for (let start = source.indexOf('{{'); start >= 0; start = source.indexOf('{{', offset)) {
    const end = source.indexOf('}}', start + 2)
    const line = lineOf(source, start)
    if (end < 0) throw new TemplateError(`Line ${line}: "{{" is never closed with "}}"`)
    if (start > offset) append({ kind: 'text', text: source.slice(offset, start) })
    const tag = parseTag(source.slice(start + 2, end), line)
    if (tag.kind === 'open') {
      if (stack.length >= MAX_DEPTH) throw new TemplateError(`Line ${line}: sections nest deeper than ${MAX_DEPTH}`)
      const node: SectionNode = { kind: 'section', mode: tag.mode, path: tag.path, children: [], line }
      append(node)
      stack.push(node)
    } else if (tag.kind === 'close') {
      const open = stack.pop()
      if (!open || open.path.join('.') !== tag.path.join('.')) {
        throw new TemplateError(`Line ${line}: {{/${tag.path.join('.')}}} does not close ${open ? label(open) : 'any section'}`)
      }
    } else append(tag)
    offset = end + 2
  }
  if (offset < source.length) append({ kind: 'text', text: source.slice(offset) })
  const unclosed = stack.pop()
  if (unclosed) throw new TemplateError(`Line ${unclosed.line}: ${label(unclosed)} is never closed`)
  return root
}

/** Names available in a scope: plain fields, nested objects, and lists whose items have their own fields. */
export interface TemplateSchema {
  fields: readonly string[]
  lists?: Readonly<Record<string, TemplateSchema>>
  objects?: Readonly<Record<string, TemplateSchema>>
}

function resolveSchema(scopes: readonly TemplateSchema[], path: readonly string[]): { list?: TemplateSchema } | undefined {
  for (let depth = scopes.length - 1; depth >= 0; depth--) {
    let schema: TemplateSchema | undefined = scopes[depth]
    for (let i = 0; i < path.length - 1 && schema; i++) schema = schema.objects?.[path[i]]
    const last = path[path.length - 1]
    if (!schema) continue
    if (schema.fields.includes(last) || (path.length === 1 && depth > 0 && LOOP_FIELDS.includes(last))) return {}
    if (schema.lists?.[last]) return { list: schema.lists[last] }
  }
  return undefined
}

/** Check every name against the schema of the data an export provides; throws on the first unknown one. */
export function checkTemplate(nodes: readonly TemplateNode[], scopes: readonly TemplateSchema[]): void {
  for (const node of nodes) {
    if (node.kind === 'value' && (!resolveSchema(scopes, node.path) || resolveSchema(scopes, node.path)?.list)) {
      throw new TemplateError(`Line ${node.line}: unknown value {{${node.path.join('.')}}} here`)
    }
    if (node.kind !== 'section') continue
    const found = resolveSchema(scopes, node.path)
    if (!found) throw new TemplateError(`Line ${node.line}: unknown section ${label(node)} here`)
    if (node.mode === '#' && !found.list) throw new TemplateError(`Line ${node.line}: ${label(node)} needs a list; use {{?…}} for a condition`)
    checkTemplate(node.children, found.list && node.mode === '#' ? [...scopes, found.list] : scopes)
  }
}

export type TemplateValue = string | number | boolean | TemplateData | readonly TemplateData[] | undefined
export interface TemplateData {
  readonly [key: string]: TemplateValue
}

function lookup(scopes: readonly TemplateData[], path: readonly string[]): TemplateValue {
  for (let depth = scopes.length - 1; depth >= 0; depth--) {
    if (!(path[0] in scopes[depth])) continue
    let value: TemplateValue = scopes[depth]
    for (const part of path) value = value && typeof value === 'object' && !Array.isArray(value) ? (value as TemplateData)[part] : undefined
    return value
  }
  return undefined
}

function filtered(value: TemplateValue, filter: TemplateFilter | undefined): string {
  const text = value === undefined || typeof value === 'object' ? '' : String(value)
  if (filter === 'xml') return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  if (filter === 'json') return JSON.stringify(text).slice(1, -1)
  if (filter === 'csv') return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  if (filter === 'upper') return text.toUpperCase()
  return filter === 'lower' ? text.toLowerCase() : text
}

export interface RenderLimits {
  /** Characters left for the whole export; rendering throws when it runs out. */
  budget: { remaining: number }
  guid: (key?: string) => string
}

function emit(out: string[], text: string, limits: RenderLimits) {
  limits.budget.remaining -= text.length
  if (limits.budget.remaining < 0) throw new TemplateError('The export is larger than its text size limit')
  out.push(text)
}

function renderSection(out: string[], node: SectionNode, scopes: readonly TemplateData[], limits: RenderLimits) {
  const value = lookup(scopes, node.path)
  const empty = !value || (Array.isArray(value) && !value.length)
  if (node.mode === '^') {
    if (empty) renderInto(out, node.children, scopes, limits)
  } else if (node.mode === '#' && Array.isArray(value)) {
    value.forEach((item, index) => renderInto(out, node.children, [...scopes,
      { ...item, index, number: index + 1, first: index === 0, last: index === value.length - 1 }], limits))
  } else if (!empty) renderInto(out, node.children, scopes, limits)
}

function renderInto(out: string[], nodes: readonly TemplateNode[], scopes: readonly TemplateData[], limits: RenderLimits) {
  for (const node of nodes) {
    if (node.kind === 'text') emit(out, node.text, limits)
    else if (node.kind === 'guid') emit(out, limits.guid(node.key), limits)
    else if (node.kind === 'value') emit(out, filtered(lookup(scopes, node.path), node.filter), limits)
    else renderSection(out, node, scopes, limits)
  }
}

/** Render parsed nodes with data; no code from the template is ever run. */
export function renderTemplate(nodes: readonly TemplateNode[], data: TemplateData, limits: RenderLimits): string {
  const out: string[] = []
  renderInto(out, nodes, [data], limits)
  return out.join('')
}
