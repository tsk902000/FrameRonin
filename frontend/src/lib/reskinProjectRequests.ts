/** Builds the agent requests (prompt + reference images + task record) for each advanced reskin step. */
import { dedupeContext, FrameDedupeError, findFrameRepeats, readFramePixels } from './frameDedupe'
import {
  adoptedDesign, APPEARANCE_VIEWS, type ChunkLayout, type DesignCandidate, type GenerationRun, type ProjectRepeat,
  type ProjectTask, type ReskinProject, type RunChunk, type RunKind,
} from './reskinProject'
import { chunkLayout, cropFrames, frameCanvases, packedFile, projectCell } from './reskinProjectFrames'
import { planChunks, runProgress } from './reskinProjectOps'
import { designPrompt, repairPrompt, sequencePrompt } from './reskinProjectPrompts'

/** One request for the local agent plus the task that tracks it in the project. */
export interface AgentRequestSpec {
  task: ProjectTask
  prompt: string
  references: File[]
}

/** Missing inputs for a step; `kind` maps to a message in the UI. */
export class RequestError extends Error {
  readonly kind: 'noSource' | 'noKeyframes' | 'noDescription' | 'noDesign' | 'noFrames' | 'nothingMissing'
  constructor(kind: RequestError['kind']) {
    super(kind)
    this.kind = kind
  }
}

function newTask(title: string, target: ProjectTask['target']): ProjectTask {
  return { id: crypto.randomUUID(), createdAt: Date.now(), title, target, status: 'submitted', checks: 0 }
}

function appearanceFiles(project: ReskinProject): { views: string[]; files: File[] } {
  const present = APPEARANCE_VIEWS.filter(view => project.design.references[view])
  return { views: present, files: present.map(view => asPng(project.design.references[view]!, `${view}-reference`)) }
}

function asPng(blob: Blob, name: string): File {
  const extension = blob.type === 'image/jpeg' ? '.jpg' : blob.type === 'image/webp' ? '.webp' : '.png'
  return new File([blob], name + extension, { type: blob.type || 'image/png' })
}

function requireSource(project: ReskinProject) {
  if (!project.source) throw new RequestError('noSource')
  return project.source
}

function requireDesign(project: ReskinProject): DesignCandidate {
  const design = adoptedDesign(project)
  if (!design) throw new RequestError('noDesign')
  if (!project.design.description.trim()) throw new RequestError('noDescription')
  return design
}

/** Character design: the selected keyframes packed in one row-major grid, one request per draw. */
export async function designRequests(project: ReskinProject, sheet: HTMLCanvasElement): Promise<AgentRequestSpec[]> {
  const source = requireSource(project)
  if (!project.keyframes.length) throw new RequestError('noKeyframes')
  if (!project.design.description.trim()) throw new RequestError('noDescription')
  const layout = chunkLayout(project.keyframes.length, projectCell(project.keyframes.map(index => source.frames[index])))
  const motion = await packedFile(cropFrames(sheet, source.frames, project.keyframes), layout, 'keyframes.png')
  const { views, files } = appearanceFiles(project)
  const prompt = designPrompt({ design: project.design, keyframes: project.keyframes, layout, views })
  return Array.from({ length: project.settings.draws }, (_, draw) => ({
    task: newTask(`${project.name} · ${draw + 1}`, { kind: 'design', keyframes: [...project.keyframes] }),
    prompt, references: [motion, ...files],
  }))
}

/** Frames that repeat or mirror an earlier frame; null when the browser cannot read the pixels. */
export function sourceRepeats(project: ReskinProject, sheet: HTMLCanvasElement): ProjectRepeat[] | null {
  const source = requireSource(project)
  try {
    const context = dedupeContext(sheet, 'detect')
    return findFrameRepeats(source.frames.map(box => readFramePixels(context, box.x, box.y, box.width, box.height)))
  } catch (cause) {
    if (cause instanceof FrameDedupeError) return null
    throw cause
  }
}

interface ChunkContext {
  project: ReskinProject
  sheet: HTMLCanvasElement
  run: GenerationRun
  design: DesignCandidate
  /** Packed source motion per chunk frame list, shared between draws. */
  motion: Map<string, File>
}

async function chunkSpec(context: ChunkContext, chunk: RunChunk, index: number, total: number): Promise<AgentRequestSpec> {
  const { project, sheet, run, design } = context
  const source = requireSource(project)
  const { views, files } = appearanceFiles(project)
  const key = chunk.frames.join(',')
  const motion = context.motion.get(key) ?? await packedFile(cropFrames(sheet, source.frames, chunk.frames), chunk.layout, `source-${index + 1}.png`)
  context.motion.set(key, motion)
  const designFile = asPng(design.image, 'design')
  const base = run.kind === 'repair' ? project.versions.find(version => version.id === run.baseVersionId) : undefined
  const current = base ? await frameCanvases(base.frames, chunk.frames) : []
  const hasCurrent = current.some(Boolean)
  const currentFile = hasCurrent ? [await packedFile(current, chunk.layout, `current-${index + 1}.png`)] : []
  const common = { design: project.design, layout: chunk.layout, frames: chunk.frames, designKeyframes: design.keyframes, views }
  const prompt = run.kind === 'repair'
    ? repairPrompt({ ...common, notes: run.notes, hasCurrent })
    : sequencePrompt({ ...common, part: { index, total, frames: source.frames.length }, skipped: run.repeats.length > 0 })
  const label = run.kind === 'repair' ? 'repair' : `#${run.draw}`
  return {
    task: { ...newTask(`${project.name} · ${label} · ${index + 1}/${total}`, { kind: 'chunk', runId: run.id, chunkId: chunk.id }) },
    prompt, references: [motion, ...currentFile, designFile, ...files],
  }
}

function layoutFor(project: ReskinProject): (count: number) => ChunkLayout {
  const cell = projectCell(requireSource(project).frames)
  return count => chunkLayout(count, cell)
}

function newRun(project: ReskinProject, kind: RunKind, draw: number, design: DesignCandidate, requested: number[], repeats: ProjectRepeat[], notes: string): GenerationRun {
  const targets = new Set(repeats.map(repeat => repeat.target))
  const send = requested.filter(frame => !targets.has(frame))
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), kind, draw, designId: design.id, notes,
    baseVersionId: kind === 'repair' ? project.currentVersionId : undefined,
    frames: Array.from({ length: requireSource(project).frames.length }, () => null), requested, repeats,
    chunks: planChunks(send, project.settings.chunkFrames, layoutFor(project)),
  }
}

/**
 * Chunks are packed one at a time (not all at once) to bound memory on large sheets; the packed source motion is
 * shared between draws through `motion`.
 */
async function runSpecs(project: ReskinProject, sheet: HTMLCanvasElement, run: GenerationRun, chunks: readonly RunChunk[],
  motion: Map<string, File> = new Map()): Promise<AgentRequestSpec[]> {
  if (!project.design.description.trim()) throw new RequestError('noDescription')
  const design = project.designs.find(item => item.id === run.designId) ?? requireDesign(project)
  const context = { project, sheet, run, design, motion }
  const specs: AgentRequestSpec[] = []
  for (const [index, chunk] of chunks.entries()) specs.push(await chunkSpec(context, chunk, index, chunks.length))
  return specs
}

export interface RunRequests {
  runs: GenerationRun[]
  specs: AgentRequestSpec[]
  /** False when repeated frames should have been skipped but the browser could not read the pixels. */
  dedupeChecked: boolean
}

/** Full sequence: one run per draw, each split into chunks; repeated frames are left out when enabled. */
export async function sequenceRequests(project: ReskinProject, sheet: HTMLCanvasElement): Promise<RunRequests> {
  const design = requireDesign(project)
  const all = requireSource(project).frames.map((_, index) => index)
  const found = project.settings.dedupe ? sourceRepeats(project, sheet) : []
  const runs = Array.from({ length: project.settings.draws }, (_, draw) => newRun(project, 'sequence', draw + 1, design, all, found ?? [], ''))
  const motion = new Map<string, File>()
  const specs: AgentRequestSpec[] = []
  for (const run of runs) specs.push(...await runSpecs(project, sheet, run, run.chunks, motion))
  return { runs, specs, dedupeChecked: found !== null }
}

/** Repair selected frames of the current result; the run remembers the version it was based on. */
export async function repairRequests(project: ReskinProject, sheet: HTMLCanvasElement, frames: readonly number[], notes: string): Promise<RunRequests> {
  const design = requireDesign(project)
  if (!frames.length) throw new RequestError('noFrames')
  const picked = [...new Set(frames)].sort((a, b) => a - b)
  const run = newRun(project, 'repair', 1, design, picked, [], notes)
  return { runs: [run], specs: await runSpecs(project, sheet, run, run.chunks), dedupeChecked: true }
}

/** Continue (补齐) an incomplete run: new chunks for frames that are still missing. */
export async function continueRequests(project: ReskinProject, sheet: HTMLCanvasElement, runId: string): Promise<{ chunks: RunChunk[]; specs: AgentRequestSpec[] }> {
  const run = project.runs.find(item => item.id === runId)
  if (!run) throw new RequestError('noFrames')
  const missing = runProgress(run).missing
  if (!missing.length) throw new RequestError('nothingMissing')
  const chunks = planChunks(missing, project.settings.chunkFrames, layoutFor(project))
  return { chunks, specs: await runSpecs(project, sheet, run, chunks) }
}
