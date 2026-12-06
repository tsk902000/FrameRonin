// Directional NPC sources from the two direction tools: finished Action Pack jobs (animated, one per action and
// facing) and Perfect Eight Directions results (one still view per facing, registered as idle clips).
import { outputDirections, readJob, type Pack } from './actionPack'
import { directionCell, EIGHT_DIRECTIONS, FOUR_DIRECTIONS, type DirectionName } from './perfectDirections'
import type { DirectionResult } from './perfectDirectionsHistory'
import { FACING_TO_SCREEN, type DirectionalSource } from './npcDirectionalSheet'
import { alphaBounds } from './spriteCanvas'

/** Frames of one Action Pack job: 6 columns by 4 rows for attacks, 6 by 6 for the other actions. */
const jobFrames = (action: Pack['jobs'][number]['action']): number => (action === 'attack' ? 4 : 6) * 6

/**
 * One source per finished job, followed by a mirrored copy for every side Action Pack fills by flipping it (right,
 * front-right and back-right when they have no reference of their own). The copies share the job's load, so its
 * sheet is decoded once, and the packer stores them as flipped frames: the direction set then names real clips for
 * those sides. Leave the copies out (or let the packer drop them at the size limits) and the NPC runtime and the
 * studio preview play the opposite side mirrored instead, as they do for entries registered before copies were stored.
 */
export function actionPackSources(pack: Pack): DirectionalSource[] {
  return pack.jobs.flatMap(job => {
    const sheet = job.sheet
    if (job.status !== 'done' || !sheet) return []
    const load = async () => (await readJob(sheet, job.action)).map(frame => frame.canvas)
    const copies = outputDirections(pack, job.direction).filter(direction => direction !== job.direction)
    return [job.direction, ...copies].map((direction): DirectionalSource => ({
      action: job.action, direction: FACING_TO_SCREEN[direction], loop: job.action !== 'attack', frameMs: pack.delay,
      frameCount: jobFrames(job.action), load, ...(direction === job.direction ? {} : { mirrored: true }),
    }))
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
