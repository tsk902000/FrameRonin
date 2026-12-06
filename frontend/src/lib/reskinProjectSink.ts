/**
 * Delivers background agent results into stored advanced reskin projects. It works from IndexedDB alone, so results
 * still land in the project after the view has closed or the user switched to another tool.
 */
import { FrameDedupeError } from './frameDedupe'
import type { GenerationRun, ReskinProject } from './reskinProject'
import { loadFrame, mirroredFrame, ProjectImageError, unpackChunk } from './reskinProjectFrames'
import { completeChunkTask, completeDesignTask, failTask, guardSource, ProjectOpError } from './reskinProjectOps'
import { loadProject, updateProject } from './reskinProjectStore'

/** A result arrived for a task the project no longer has (resliced source, deleted run or project). */
export class StaleTaskError extends Error {}

function errorText(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : String(cause)
}

/** Repeated frames rebuilt from frames that just arrived (flipped where the source frames mirror each other). */
async function repeatFills(run: GenerationRun, chunkFrames: readonly number[], frames: readonly (Blob | null)[]): Promise<Map<number, Blob>> {
  const available = new Map<number, Blob>()
  chunkFrames.forEach((frame, slot) => { if (frames[slot]) available.set(frame, frames[slot]!) })
  const fills = new Map<number, Blob>()
  try {
    for (const repeat of run.repeats) {
      const blob = available.get(repeat.from)
      if (blob) fills.set(repeat.target, repeat.mirrored ? await mirroredFrame(blob) : blob)
    }
  } catch (cause) {
    throw new FrameDedupeError('rebuild', errorText(cause))
  }
  return fills
}

/**
 * Unpack against the layout read before decoding; completeChunkTask refuses the write if the run, chunk or task has
 * gone meanwhile (every reslice replaces all runs), so frames are never stored under another layout.
 */
async function deliverChunk(project: ReskinProject, taskId: string, runId: string, chunkId: string, file: File): Promise<void> {
  const run = project.runs.find(item => item.id === runId)
  const chunk = run?.chunks.find(item => item.id === chunkId)
  const source = project.source
  if (!run || !chunk || !source) throw new StaleTaskError('This result no longer matches the project.')
  const frames = await unpackChunk(file, chunk.layout, chunk.frames.map(index => source.frames[index]))
  if (!frames.some(Boolean)) throw new ProjectImageError('none', 'The generated image has no visible frames.')
  const fills = await repeatFills(run, chunk.frames, frames)
  await updateProject(project.id, current => guardSource(completeChunkTask(current, taskId, frames, fills), source.id))
}

function staleText(cause: unknown): string {
  return cause instanceof ProjectOpError && (cause.kind === 'stale' || cause.kind === 'sourceChanged')
    ? 'This result no longer matches the project (the run was deleted or the source sheet changed).' : errorText(cause)
}

/** Store one generated image for a task; a failure marks the task failed and is re-thrown for the job dock. */
export async function deliverTaskImage(projectId: string, taskId: string, file: File): Promise<void> {
  const project = await loadProject(projectId)
  const task = project.tasks.find(item => item.id === taskId)
  if (!task) throw new StaleTaskError('This result no longer matches the project.')
  try {
    if (task.target.kind === 'design') {
      await loadFrame(file)
      await updateProject(projectId, current => completeDesignTask(current, taskId, file))
    } else {
      await deliverChunk(project, taskId, task.target.runId, task.target.chunkId, file)
    }
  } catch (cause) {
    await reportTaskFailure(projectId, taskId, staleText(cause))
    throw cause instanceof ProjectOpError ? new StaleTaskError(staleText(cause)) : cause
  }
}

/** Record a failed or cancelled job; the project may have been deleted meanwhile, which is not an error here. */
export async function reportTaskFailure(projectId: string, taskId: string, message: string): Promise<void> {
  try {
    await updateProject(projectId, current => failTask(current, taskId, message))
  } catch {
    // The project is gone; there is nothing left to mark.
  }
}
