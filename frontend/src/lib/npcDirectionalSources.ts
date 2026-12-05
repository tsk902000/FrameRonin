// Directional NPC sources from the two direction tools: finished Action Pack jobs (animated, one per action and
// facing) and Perfect Eight Directions results (one still view per facing, registered as idle clips).
import { readJob, type Pack } from './actionPack'
import { directionCell, EIGHT_DIRECTIONS, FOUR_DIRECTIONS, type DirectionName } from './perfectDirections'
import type { DirectionResult } from './perfectDirectionsHistory'
import { FACING_TO_SCREEN, type DirectionalSource } from './npcDirectionalSheet'
import { alphaBounds } from './spriteCanvas'

/** Frames of one Action Pack job: 6 columns by 4 rows for attacks, 6 by 6 for the other actions. */
const jobFrames = (action: Pack['jobs'][number]['action']): number => (action === 'attack' ? 4 : 6) * 6

/**
 * One source per finished job. Mirrored directions are not copied: the NPC runtime and the studio preview play the
 * opposite side mirrored when a side is missing, which is how Action Pack fills the right-hand views by default.
 */
export function actionPackSources(pack: Pack): DirectionalSource[] {
  return pack.jobs.flatMap(job => {
    const sheet = job.sheet
    if (job.status !== 'done' || !sheet) return []
    return [{
      action: job.action, direction: FACING_TO_SCREEN[job.direction], loop: job.action !== 'attack', frameMs: pack.delay,
      frameCount: jobFrames(job.action), load: async () => (await readJob(sheet, job.action)).map(frame => frame.canvas),
    }]
  })
}

/** Directions a result shows: every eight for complex runs and 8-direction grids, the four sides otherwise. */
function resultDirections(result: DirectionResult): readonly DirectionName[] {
  const base = result.kind === 'complex' || result.count === 8 ? EIGHT_DIRECTIONS : FOUR_DIRECTIONS
  return base.filter(direction => result.grid.slots.includes(direction))
}

/** One single-frame idle source per filled direction cell of a Perfect Eight Directions result. */
export function directionResultSources(result: DirectionResult): DirectionalSource[] {
  return resultDirections(result).flatMap(direction => {
    const cell = directionCell(result.grid, direction)
    if (!cell || !alphaBounds(cell)) return []
    return [{ action: 'idle' as const, direction: FACING_TO_SCREEN[direction], loop: true, frameMs: 1000, frameCount: 1, load: async () => [cell] }]
  })
}
