/** Pure state changes for advanced reskin projects: sources, designs, runs, tasks and result versions. */
import {
  MAX_DESIGNS, MAX_KEYFRAMES, MAX_RUNS, MAX_TASKS, MAX_VERSIONS, type ChunkLayout, type GenerationRun, type ProjectSource,
  type ProjectTask, type ReskinProject, type ResultVersion, type RunChunk, type VersionOrigin,
} from './reskinProject'

/** A project action that cannot run in the current state; `kind` maps to a message in the UI. */
export class ProjectOpError extends Error {
  readonly kind: 'baseChanged' | 'noFrames' | 'keyframeLimit' | 'missingRun' | 'sourceChanged' | 'stale'
  constructor(kind: ProjectOpError['kind']) {
    super(kind)
    this.kind = kind
  }
}

/** Replace or reslice the source; everything tied to the old frame layout is cleared (and an effects layer of another size). */
export function withSource(project: ReskinProject, source: Omit<ProjectSource, 'id'>): ReskinProject {
  const sameSize = project.source?.width === source.width && project.source?.height === source.height
  return {
    ...project, source: { ...source, id: crypto.randomUUID() }, effect: sameSize ? project.effect : undefined, keyframes: [], designs: [],
    adoptedDesignId: undefined, runs: [], versions: [], currentVersionId: undefined, tasks: [],
  }
}

/** Refuse to record requests that were prepared against a source layout that has since been replaced or resliced. */
export function guardSource(project: ReskinProject, sourceId: string | undefined): ReskinProject {
  if (!project.source || project.source.id !== sourceId) throw new ProjectOpError('sourceChanged')
  return project
}

export function toggleKeyframe(project: ReskinProject, index: number): ReskinProject {
  if (project.keyframes.includes(index)) return { ...project, keyframes: project.keyframes.filter(frame => frame !== index) }
  if (project.keyframes.length >= MAX_KEYFRAMES) throw new ProjectOpError('keyframeLimit')
  return { ...project, keyframes: [...project.keyframes, index].sort((a, b) => a - b) }
}

export function setKeyframes(project: ReskinProject, indices: readonly number[]): ReskinProject {
  const unique = [...new Set(indices)].sort((a, b) => a - b)
  if (unique.length > MAX_KEYFRAMES) throw new ProjectOpError('keyframeLimit')
  return { ...project, keyframes: unique }
}

export function addDesign(project: ReskinProject, image: Blob, keyframes: readonly number[], id: string = crypto.randomUUID()): ReskinProject {
  const designs = [...project.designs, { id, createdAt: Date.now(), image, keyframes: [...keyframes] }]
  const overflow = designs.length - MAX_DESIGNS
  const dropped = new Set(designs.filter(design => design.id !== project.adoptedDesignId).slice(0, Math.max(0, overflow)).map(design => design.id))
  return { ...project, designs: designs.filter(design => !dropped.has(design.id)) }
}

export function adoptDesign(project: ReskinProject, id: string): ReskinProject {
  return project.designs.some(design => design.id === id) ? { ...project, adoptedDesignId: id } : project
}

export function removeDesign(project: ReskinProject, id: string): ReskinProject {
  return { ...project, designs: project.designs.filter(design => design.id !== id),
    adoptedDesignId: project.adoptedDesignId === id ? undefined : project.adoptedDesignId }
}

function trimTasks(tasks: readonly ProjectTask[]): ProjectTask[] {
  const overflow = tasks.length - MAX_TASKS
  if (overflow <= 0) return [...tasks]
  const removable = new Set(tasks.filter(task => task.status !== 'submitted').slice(0, overflow).map(task => task.id))
  return tasks.filter(task => !removable.has(task.id))
}

function hasPending(run: GenerationRun): boolean {
  return run.chunks.some(chunk => chunk.status === 'pending')
}

/** Add runs and their tasks together; the oldest finished runs are dropped beyond the run limit. */
export function addRuns(project: ReskinProject, runs: readonly GenerationRun[], tasks: readonly ProjectTask[]): ReskinProject {
  const all = [...project.runs, ...runs]
  const overflow = all.length - MAX_RUNS
  const dropped = new Set(all.filter(run => !hasPending(run)).slice(0, Math.max(0, overflow)).map(run => run.id))
  return { ...project, runs: all.filter(run => !dropped.has(run.id)),
    tasks: trimTasks([...project.tasks.filter(task => task.target.kind !== 'chunk' || !dropped.has(task.target.runId)), ...tasks]) }
}

export function addTasks(project: ReskinProject, tasks: readonly ProjectTask[]): ReskinProject {
  return { ...project, tasks: trimTasks([...project.tasks, ...tasks]) }
}

export function setTaskJobs(project: ReskinProject, jobs: ReadonlyMap<string, string>): ReskinProject {
  return { ...project, tasks: project.tasks.map(task => jobs.has(task.id) ? { ...task, jobId: jobs.get(task.id) } : task) }
}

function patchTask(project: ReskinProject, taskId: string, patch: Partial<ProjectTask>): ReskinProject {
  return { ...project, tasks: project.tasks.map(task => task.id === taskId ? { ...task, ...patch } : task) }
}

function patchChunk(project: ReskinProject, runId: string, chunkId: string, patch: (chunk: RunChunk) => RunChunk): ReskinProject {
  return { ...project, runs: project.runs.map(run => run.id !== runId ? run
    : { ...run, chunks: run.chunks.map(chunk => chunk.id === chunkId ? patch(chunk) : chunk) }) }
}

/** Longest stored error text; longer bridge messages are cut so the saved project stays valid. */
const MAX_ERROR = 500

/** Mark a task (and the chunk it was generating) as failed. */
export function failTask(project: ReskinProject, taskId: string, message: string): ReskinProject {
  const error = message.slice(0, MAX_ERROR)
  const task = project.tasks.find(item => item.id === taskId)
  if (!task || task.status === 'done') return project
  const failed = patchTask(project, taskId, { status: 'failed', error })
  if (task.target.kind !== 'chunk') return failed
  return patchChunk(failed, task.target.runId, task.target.chunkId, chunk => chunk.status === 'pending' ? { ...chunk, status: 'failed', error } : chunk)
}

export function countTaskCheck(project: ReskinProject, taskId: string): ReskinProject {
  const task = project.tasks.find(item => item.id === taskId)
  return task ? patchTask(project, taskId, { checks: Math.min(MAX_TASK_CHECKS, task.checks + 1) }) : project
}

/** Upper bound for stored "check again" counts (the parser accepts up to 1000). */
const MAX_TASK_CHECKS = 100

export function completeDesignTask(project: ReskinProject, taskId: string, image: Blob): ReskinProject {
  const task = project.tasks.find(item => item.id === taskId)
  if (!task || task.target.kind !== 'design') throw new ProjectOpError('stale')
  return addDesign(patchTask(project, taskId, { status: 'done', error: undefined }), image, task.target.keyframes)
}

/** Store the frames one chunk returned (in chunk order) plus repeated frames rebuilt from them. */
export function completeChunkTask(project: ReskinProject, taskId: string, frames: readonly (Blob | null)[], fills: ReadonlyMap<number, Blob>): ReskinProject {
  const task = project.tasks.find(item => item.id === taskId)
  if (!task || task.target.kind !== 'chunk') throw new ProjectOpError('stale')
  const { runId, chunkId } = task.target
  const run = project.runs.find(item => item.id === runId)
  const chunk = run?.chunks.find(item => item.id === chunkId)
  if (!run || !chunk) throw new ProjectOpError('stale')
  const updates = new Map<number, Blob>(fills)
  chunk.frames.forEach((frame, slot) => { if (frames[slot]) updates.set(frame, frames[slot]!) })
  const nextRun = { ...run, frames: run.frames.map((blob, index) => updates.get(index) ?? blob),
    chunks: run.chunks.map(item => item.id === chunkId ? { ...item, status: 'done' as const, error: undefined } : item) }
  return { ...patchTask(project, taskId, { status: 'done', error: undefined }), runs: project.runs.map(item => item.id === runId ? nextRun : item) }
}

export interface RunProgress {
  generated: number
  requested: number
  /** Requested frames still empty and not waiting on a pending request (repeat targets follow their source frame). */
  missing: number[]
  pending: number
  failed: number
}

export function runProgress(run: GenerationRun): RunProgress {
  const waiting = new Set(run.chunks.filter(chunk => chunk.status === 'pending').flatMap(chunk => chunk.frames))
  const targets = new Map(run.repeats.map(repeat => [repeat.target, repeat.from]))
  const missing = run.requested.filter(frame => {
    if (run.frames[frame]) return false
    const from = targets.get(frame)
    return from === undefined ? !waiting.has(frame) : !waiting.has(from) && !run.frames[from]
  }).map(frame => targets.get(frame) ?? frame)
  return {
    generated: run.requested.filter(frame => run.frames[frame]).length, requested: run.requested.length,
    missing: [...new Set(missing)].sort((a, b) => a - b),
    pending: run.chunks.filter(chunk => chunk.status === 'pending').length,
    failed: run.chunks.filter(chunk => chunk.status === 'failed').length,
  }
}

/** Split frames into request chunks of at most `size` frames. */
export function planChunks(frames: readonly number[], size: number, layoutFor: (count: number) => ChunkLayout): RunChunk[] {
  const chunks: RunChunk[] = []
  for (let start = 0; start < frames.length; start += size) {
    const part = frames.slice(start, start + size)
    chunks.push({ id: crypto.randomUUID(), frames: part, layout: layoutFor(part.length), status: 'pending' })
  }
  return chunks
}

/** Add chunks (with their tasks) to an existing run, e.g. to continue an incomplete run. */
export function extendRun(project: ReskinProject, runId: string, chunks: readonly RunChunk[], tasks: readonly ProjectTask[]): ReskinProject {
  if (!project.runs.some(run => run.id === runId)) throw new ProjectOpError('missingRun')
  return { ...project, runs: project.runs.map(run => run.id === runId ? { ...run, chunks: [...run.chunks, ...chunks] } : run),
    tasks: trimTasks([...project.tasks, ...tasks]) }
}

export function removeRun(project: ReskinProject, runId: string): ReskinProject {
  return { ...project, runs: project.runs.filter(run => run.id !== runId),
    tasks: project.tasks.filter(task => task.target.kind !== 'chunk' || task.target.runId !== runId) }
}

function blankFrames(project: ReskinProject): (Blob | null)[] {
  return Array.from({ length: project.source?.frames.length ?? 0 }, () => null)
}

/** Add a result version and make it current; the oldest versions beyond the limit are dropped. */
export function pushVersion(project: ReskinProject, frames: (Blob | null)[], origin: VersionOrigin): ReskinProject {
  const version: ResultVersion = { id: crypto.randomUUID(), createdAt: Date.now(), number: project.nextVersion, origin, frames }
  const versions = [...project.versions, version]
  const overflow = versions.length - MAX_VERSIONS
  const dropped = new Set(versions.slice(0, Math.max(0, overflow)).map(item => item.id))
  return { ...project, versions: versions.filter(item => !dropped.has(item.id)), currentVersionId: version.id, nextVersion: project.nextVersion + 1 }
}

/** Adopt frames of a candidate into a new version based on the current result. */
export function adoptRunFrames(project: ReskinProject, runId: string, indices: readonly number[]): ReskinProject {
  const run = project.runs.find(item => item.id === runId)
  if (!run) throw new ProjectOpError('missingRun')
  if (run.kind === 'repair' && run.baseVersionId !== project.currentVersionId) throw new ProjectOpError('baseChanged')
  const picked = [...new Set(indices)].filter(index => run.frames[index]).sort((a, b) => a - b)
  if (!picked.length) throw new ProjectOpError('noFrames')
  const base = project.versions.find(item => item.id === project.currentVersionId)?.frames ?? blankFrames(project)
  const frames = base.map((blob, index) => picked.includes(index) ? run.frames[index] : blob)
  return pushVersion(project, frames, { kind: 'adopt', runId, frames: picked })
}

export function restoreVersion(project: ReskinProject, versionId: string): ReskinProject {
  return project.versions.some(version => version.id === versionId) ? { ...project, currentVersionId: versionId } : project
}

/** Save edited frames (copy brush / eraser) as a new version. */
export function editFrames(project: ReskinProject, edits: ReadonlyMap<number, Blob | null>): ReskinProject {
  if (!edits.size) return project
  const base = project.versions.find(item => item.id === project.currentVersionId)?.frames ?? blankFrames(project)
  const frames = base.map((blob, index) => edits.has(index) ? edits.get(index)! : blob)
  return pushVersion(project, frames, { kind: 'edit', frames: [...edits.keys()].sort((a, b) => a - b) })
}
