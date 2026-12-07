/** Catalogue names such as "电弧命中 V18" or "地面静电跳弧 V3 · A" are styles (versions) of one effect. */
const VERSION_SUFFIX = /\s+(V\d+(?:\s*·\s*[A-Z])?)$/

export function effectBaseTitle(name: string): string {
  return name.replace(VERSION_SUFFIX, '')
}

export function effectVersionLabel(name: string): string | null {
  return VERSION_SUFFIX.exec(name)?.[1] ?? null
}

/** Names that share the active record's base title, in catalogue order. */
export function effectVersions<T extends { name: string }>(records: readonly T[], name: string): T[] {
  const base = effectBaseTitle(name)
  return records.filter(record => effectBaseTitle(record.name) === base)
}

/** Customization draft kept per effect so a half-finished request can be continued later. */
export interface EffectDraft {
  size: number
  count: number
  color: string
  speed: number
  intensity: number
  radius: number
  amount: string
  direction: string
  prompt: string
}

const DRAFT_PREFIX = 'spritebook-effect-draft:'

function isDraft(value: unknown): value is EffectDraft {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  const numbers = ['size', 'count', 'speed', 'intensity', 'radius'].every(key => typeof v[key] === 'number' && Number.isFinite(v[key]))
  const strings = ['color', 'amount', 'direction', 'prompt'].every(key => typeof v[key] === 'string' && (v[key] as string).length <= 1000)
  return numbers && strings
}

export function loadEffectDraft(name: string): EffectDraft | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DRAFT_PREFIX + name) || 'null')
    return isDraft(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveEffectDraft(name: string, draft: EffectDraft): void {
  try { localStorage.setItem(DRAFT_PREFIX + name, JSON.stringify(draft)) } catch { /* Draft stays in this session only. */ }
}

export function clearEffectDraft(name: string): void {
  try { localStorage.removeItem(DRAFT_PREFIX + name) } catch { /* Nothing to clear. */ }
}
