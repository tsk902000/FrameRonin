import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { DEFAULT_DIRECTION_OPTIONS, type DirectionOptions } from '../../lib/perfectDirections'
import { clearRunDraft, peekRunDraft, setRunDraft } from '../useRunDraft'

const HANDED_OPTIONS = 'turnaround:options'

/** Sets the options Character Turnaround opens with the next time it opens, and only then (a Sample Library hand-over). */
export function handDirectionOptions(options: DirectionOptions): void {
  setRunDraft(HANDED_OPTIONS, options)
}

function handedOptions(): DirectionOptions | undefined {
  const value = peekRunDraft(HANDED_OPTIONS)
  return typeof value === 'object' && value !== null && 'finishedStyle' in value && 'count' in value ? value as DirectionOptions : undefined
}

/**
 * The studio's generation settings. It keeps none between visits: each opening starts from the defaults, or from the
 * options handed over for that one opening, which are forgotten once the studio is open.
 */
export function useDirectionOptions(): [DirectionOptions, Dispatch<SetStateAction<DirectionOptions>>] {
  const state = useState<DirectionOptions>(() => handedOptions() ?? DEFAULT_DIRECTION_OPTIONS)
  useEffect(() => clearRunDraft(HANDED_OPTIONS), [])
  return state
}
