/**
 * Advanced Quick Reskin projects (复杂版): one source sheet sliced into frames, a character design step, generation
 * candidates, result versions and the generation tasks sent to the local agent. Projects live in this browser.
 */

/** Saved project format. Bump it and add a migration in `parseProject` whenever a stored field changes meaning. */
export const PROJECT_FORMAT = 1
export const MAX_PROJECT_FRAMES = 256
export const MAX_SOURCE_BYTES = 18 * 1024 * 1024
export const MAX_SOURCE_PIXELS = 16_777_216
export const MAX_REFERENCE_BYTES = 8 * 1024 * 1024
/** Largest frame (in source pixels) a request cell may hold. */
export const MAX_FRAME_SIDE = 512
export const MAX_KEYFRAMES = 4
export const MAX_DRAWS = 4
export const MAX_VERSIONS = 40
export const MAX_RUNS = 24
export const MAX_DESIGNS = 16
export const MAX_TASKS = 200
export const MIN_CHUNK_FRAMES = 1
export const MAX_CHUNK_FRAMES = 64
export const DEFAULT_CHUNK_FRAMES = 16
export const MAX_DESCRIPTION = 1200
export const MAX_NAME = 80

export type SliceMethod = 'auto' | 'horizontal' | 'grid'
export const SLICE_METHODS: readonly SliceMethod[] = ['auto', 'horizontal', 'grid']

export interface SliceSettings {
  method: SliceMethod
  columns: number
  rows: number
  /** Minimum transparent gutter (px) between frames for auto-detect. */
  gap: number
}

export interface FrameBox {
  x: number
  y: number
  width: number
  height: number
}

export interface ProjectSource {
  /** New for every upload or reslice, so requests prepared against an older frame layout can be refused. */
  id: string
  name: string
  sheet: Blob
  width: number
  height: number
  slice: SliceSettings
  frames: FrameBox[]
}

export const CAPE_OPTIONS = ['none', 'short', 'long', 'hooded', 'tattered'] as const
export const HELMET_OPTIONS = ['none', 'open', 'full', 'horned', 'circlet'] as const
export const BEARD_OPTIONS = ['none', 'stubble', 'short', 'long', 'braided'] as const
export type CapeOption = typeof CAPE_OPTIONS[number]
export type HelmetOption = typeof HELMET_OPTIONS[number]
export type BeardOption = typeof BEARD_OPTIONS[number]
export type AppearanceView = 'front' | 'back' | 'side'
export const APPEARANCE_VIEWS: readonly AppearanceView[] = ['front', 'back', 'side']

export interface CharacterDesign {
  description: string
  cape: CapeOption
  capeColor: string
  helmet: HelmetOption
  beard: BeardOption
  references: Partial<Record<AppearanceView, Blob>>
}

/** A generated character design: the selected keyframes redrawn as the new character. */
export interface DesignCandidate {
  id: string
  createdAt: number
  image: Blob
  keyframes: number[]
}

/** Grid of one request image: `columns` × `rows` cells of `cellWidth` × `cellHeight` source pixels. */
export interface ChunkLayout {
  columns: number
  rows: number
  cellWidth: number
  cellHeight: number
}

export type ChunkStatus = 'pending' | 'done' | 'failed'

/** One request of a run: the frames it covers, in cell order. */
export interface RunChunk {
  id: string
  frames: number[]
  layout: ChunkLayout
  status: ChunkStatus
  error?: string
}

/** `target` is rebuilt from the generated `from` frame, flipped left-right when `mirrored`. */
export interface ProjectRepeat {
  target: number
  from: number
  mirrored: boolean
}

export type RunKind = 'sequence' | 'repair'

/** A generation candidate: a full-sequence draw or a repair of selected frames. */
export interface GenerationRun {
  id: string
  createdAt: number
  kind: RunKind
  /** 1-based draw within the batch it was started with. */
  draw: number
  designId: string
  /** Repair runs are generated against this result version. */
  baseVersionId?: string
  notes: string
  /** Generated frame per source frame; null where nothing has arrived yet. */
  frames: (Blob | null)[]
  /** Frames this run is meant to produce. */
  requested: number[]
  repeats: ProjectRepeat[]
  chunks: RunChunk[]
}

export type TaskTarget = { kind: 'design'; keyframes: number[] } | { kind: 'chunk'; runId: string; chunkId: string }
export type TaskStatus = 'submitted' | 'done' | 'failed'

/** A request handed to the local agent; `jobId` refers to the in-memory job queue of the tab that sent it. */
export interface ProjectTask {
  id: string
  createdAt: number
  title: string
  target: TaskTarget
  status: TaskStatus
  jobId?: string
  /** "Check again" presses that could not find the job. */
  checks: number
  error?: string
}

export type VersionOrigin = { kind: 'adopt'; runId: string; frames: number[] } | { kind: 'edit'; frames: number[] }

export interface ResultVersion {
  id: string
  createdAt: number
  number: number
  origin: VersionOrigin
  frames: (Blob | null)[]
}

export interface ProjectSettings {
  draws: number
  chunkFrames: number
  dedupe: boolean
}

export interface ReskinProject {
  format: typeof PROJECT_FORMAT
  id: string
  name: string
  createdAt: number
  updatedAt: number
  source?: ProjectSource
  keyframes: number[]
  effect?: Blob
  design: CharacterDesign
  designs: DesignCandidate[]
  adoptedDesignId?: string
  runs: GenerationRun[]
  versions: ResultVersion[]
  currentVersionId?: string
  tasks: ProjectTask[]
  settings: ProjectSettings
  nextVersion: number
}

/** What the project switcher lists without loading any images. */
export interface ProjectSummary {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  bytes: number
  frames: number
}

export const defaultDesign: CharacterDesign = { description: '', cape: 'none', capeColor: '', helmet: 'none', beard: 'none', references: {} }
export const defaultProjectSettings: ProjectSettings = { draws: 1, chunkFrames: DEFAULT_CHUNK_FRAMES, dedupe: false }

export function newProject(name: string, now: number = Date.now()): ReskinProject {
  return {
    format: PROJECT_FORMAT, id: crypto.randomUUID(), name: cleanName(name), createdAt: now, updatedAt: now, keyframes: [],
    design: defaultDesign, designs: [], runs: [], versions: [], tasks: [], settings: defaultProjectSettings, nextVersion: 1,
  }
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
}

const blobSize = (blob: Blob | null | undefined): number => blob?.size ?? 0

export function projectBytes(project: ReskinProject): number {
  const frames = (list: (Blob | null)[]) => list.reduce((sum, blob) => sum + blobSize(blob), 0)
  return blobSize(project.source?.sheet) + blobSize(project.effect) +
    Object.values(project.design.references).reduce((sum, blob) => sum + blobSize(blob), 0) +
    project.designs.reduce((sum, design) => sum + design.image.size, 0) +
    project.runs.reduce((sum, run) => sum + frames(run.frames), 0) +
    project.versions.reduce((sum, version) => sum + frames(version.frames), 0)
}

export function summarize(project: ReskinProject): ProjectSummary {
  return { id: project.id, name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt,
    bytes: projectBytes(project), frames: project.source?.frames.length ?? 0 }
}

export function currentVersion(project: ReskinProject): ResultVersion | undefined {
  return project.versions.find(version => version.id === project.currentVersionId)
}

export function adoptedDesign(project: ReskinProject): DesignCandidate | undefined {
  return project.designs.find(design => design.id === project.adoptedDesignId)
}
