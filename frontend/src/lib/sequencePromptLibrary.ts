import { MOTION_PROMPT_LIMIT } from './sequenceModularPrompt'

/**
 * Browser-local Free Sequence prompt library. Prompts stay in this browser's localStorage only.
 * The key is shared with the archive's older prompt history so existing entries carry over.
 */
export const PROMPT_LIBRARY_KEY = 'spritebook-sequence-motion-history'
export const PROMPT_LIBRARY_LIMIT = 200
/** Matches the Free Sequence motion prompt limit (four-field prompts run longer than free ones). */
export const PROMPT_MAX_LENGTH = MOTION_PROMPT_LIMIT

function parse(raw: string | null): string[] {
  if (!raw) return []
  const value: unknown = JSON.parse(raw)
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.slice(0, PROMPT_MAX_LENGTH))
    .slice(0, PROMPT_LIBRARY_LIMIT)
}

/** Throws when storage is unavailable or corrupt so callers can show the failure. */
export function sequencePrompts(): string[] {
  return parse(localStorage.getItem(PROMPT_LIBRARY_KEY))
}

function store(prompts: readonly string[]): void {
  localStorage.setItem(PROMPT_LIBRARY_KEY, JSON.stringify(prompts.slice(0, PROMPT_LIBRARY_LIMIT)))
  window.dispatchEvent(new Event(PROMPT_LIBRARY_KEY))
}

/** Moves the prompt to the front of the library, adding it when new. */
export function rememberSequencePrompt(value: string): void {
  const text = value.trim().slice(0, PROMPT_MAX_LENGTH)
  if (!text) return
  const current = sequencePrompts()
  if (current[0] === text) return
  store([text, ...current.filter((prompt) => prompt !== text)])
}

export function forgetSequencePrompt(value: string): void {
  store(sequencePrompts().filter((prompt) => prompt !== value))
}

export function filterPrompts(prompts: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase()
  return needle ? prompts.filter((prompt) => prompt.toLowerCase().includes(needle)) : [...prompts]
}
