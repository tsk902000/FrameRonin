/** Frame selection, N-drop-M sampling and in-sequence loop ranges for the Free Sequence result editor. */

export interface SamplingRatio {
  group: number
  remove: number
}

export const SAMPLING_RATIOS: readonly SamplingRatio[] = [
  { group: 2, remove: 1 }, { group: 3, remove: 1 }, { group: 4, remove: 1 }, { group: 5, remove: 1 },
  { group: 6, remove: 1 }, { group: 3, remove: 2 }, { group: 4, remove: 2 }, { group: 4, remove: 3 },
]

/** Splits the selected indices (in order) into groups of `group` and drops the last `remove` of each full or partial group. */
export function sampleSelection(selected: readonly number[], { group, remove }: SamplingRatio): number[] {
  if (!Number.isInteger(group) || !Number.isInteger(remove) || group < 2 || remove < 1 || remove >= group) throw new Error('Invalid sampling ratio')
  return selected.filter((_, position) => position % group < group - remove)
}

/** Loop over frames start..end (indices into the exported sequence) played `count` times in total. */
export interface LoopRange {
  start: number
  end: number
  count: number
}

export const MAX_LOOP_COUNT = 99

export function validLoop(loop: LoopRange | null | undefined, total: number): loop is LoopRange {
  return !!loop && Number.isInteger(loop.start) && Number.isInteger(loop.end) && Number.isInteger(loop.count) &&
    loop.start >= 0 && loop.end >= loop.start && loop.end < total && loop.count >= 1 && loop.count <= MAX_LOOP_COUNT
}

/** Frame order for one pass: intro, the loop range `count` times, then the remaining frames. */
export function loopPlaylist(total: number, loop?: LoopRange | null): number[] {
  const all = Array.from({ length: total }, (_, index) => index)
  if (!validLoop(loop, total)) return all
  const range = all.slice(loop.start, loop.end + 1)
  return [...all.slice(0, loop.start), ...Array.from({ length: loop.count }, () => range).flat(), ...all.slice(loop.end + 1)]
}

/**
 * Maps a loop stored on editor frame indices to positions within the exported (selected) frames.
 * Returns null when no selected frame lies inside the range.
 */
export function exportLoop(loop: LoopRange | null | undefined, selected: readonly number[]): LoopRange | null {
  if (!loop) return null
  const inside = selected.map((frame, position) => ({ frame, position })).filter(({ frame }) => frame >= loop.start && frame <= loop.end)
  if (!inside.length) return null
  return { start: inside[0]!.position, end: inside[inside.length - 1]!.position, count: loop.count }
}

/** Nearest selected frame from `from` in direction `step` (±1), or `from` when none. */
export function stepSelected(selected: readonly number[], from: number, step: 1 | -1): number {
  const candidates = step > 0 ? selected.filter(index => index > from) : selected.filter(index => index < from).reverse()
  return candidates[0] ?? from
}
