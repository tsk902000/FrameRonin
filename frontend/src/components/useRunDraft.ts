import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

const drafts = new Map<string, unknown>()

/**
 * Page state that outlives the page while generations run (selection and generation settings), so returning shows the
 * same sheets with their progress. It stays in memory only, like the jobs themselves.
 */
export function useRunDraft<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => drafts.has(key) ? drafts.get(key) as T : initial)
  useEffect(() => { drafts.set(key, value) }, [key, value])
  return [value, setValue]
}

/**
 * Sets a draft from outside its page, before the page opens (a hand-off). A page that is already open keeps the
 * value it holds.
 */
export function setRunDraft<T>(key: string, value: T): void {
  drafts.set(key, value)
}

/** Forgets a draft: for one that was set for a single opening of its page (a hand-off to a page that keeps no drafts). */
export function clearRunDraft(key: string): void {
  drafts.delete(key)
}

/** The draft a page last held, or undefined when the page has not been opened or set. */
export function peekRunDraft(key: string): unknown {
  return drafts.get(key)
}
