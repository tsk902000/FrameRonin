import { useRef } from 'react'

export interface ResultPrompts {
  /** The motion prompt that produced this result sheet, when known. */
  promptOf: (sheet: File | undefined) => string | undefined
  /** Call before the sheet is accepted (or before another state change) so the next render reads it. */
  remember: (sheet: File, prompt: string) => void
}

/**
 * Motion prompts by result sheet, so "Copy prompt" copies what produced the shown result, not the current draft.
 * Weakly keyed: removed result variants (which can be many megabytes each) are not kept alive by this cache.
 */
export function useResultPrompts(): ResultPrompts {
  const prompts = useRef(new WeakMap<File, string>())
  return {
    promptOf: sheet => sheet ? prompts.current.get(sheet) : undefined,
    remember: (sheet, prompt) => { prompts.current.set(sheet, prompt) },
  }
}
