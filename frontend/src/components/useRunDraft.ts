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
