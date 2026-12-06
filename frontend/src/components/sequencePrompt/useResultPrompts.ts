import { useState } from 'react'

export interface ResultPrompts {
  /** The motion prompt that produced this result sheet, when known. */
  promptOf: (sheet: File | undefined) => string | undefined
  remember: (sheet: File, prompt: string) => void
}

/** Motion prompts by result sheet, so "Copy prompt" copies what produced the shown result, not the current draft. */
export function useResultPrompts(): ResultPrompts {
  const [prompts, setPrompts] = useState<ReadonlyMap<File, string>>(() => new Map())
  return {
    promptOf: sheet => sheet ? prompts.get(sheet) : undefined,
    remember: (sheet, prompt) => setPrompts(previous => new Map(previous).set(sheet, prompt)),
  }
}
