/** Checks advanced reskin projects read back from IndexedDB before they drive any canvas work. */
import {
  APPEARANCE_VIEWS, BEARD_OPTIONS, CAPE_OPTIONS, HELMET_OPTIONS, MAX_CHUNK_FRAMES, MAX_DESCRIPTION, MAX_DRAWS, MAX_FRAME_SIDE,
  MAX_KEYFRAMES, MAX_NAME, MAX_PROJECT_FRAMES, MIN_CHUNK_FRAMES, PROJECT_FORMAT, SLICE_METHODS,
  type CharacterDesign, type ChunkLayout, type DesignCandidate, type FrameBox, type GenerationRun, type ProjectSettings,
  type ProjectSource, type ProjectTask, type ReskinProject, type ResultVersion, type RunChunk,
} from './reskinProject'

/** A stored project that this version cannot read (corrupt, or saved by a newer version). */
export class ProjectFormatError extends Error {}

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const isString = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 64
const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T => allowed.includes(value as T)

function indexList(value: unknown, frames: number, max: number): number[] | null {
  if (!Array.isArray(value) || value.length > max || !value.every(index => isInt(index, 0, Math.max(0, frames - 1)))) return null
  return [...new Set(value as number[])]
}

function frameList(value: unknown, frames: number): (Blob | null)[] | null {
  if (!Array.isArray(value) || value.length !== frames) return null
  return value.every(item => item === null || item instanceof Blob) ? value as (Blob | null)[] : null
}

function box(value: unknown, width: number, height: number): value is FrameBox {
  return isRecord(value) && isInt(value.x, 0, width - 1) && isInt(value.y, 0, height - 1) &&
    isInt(value.width, 1, MAX_FRAME_SIDE) && isInt(value.height, 1, MAX_FRAME_SIDE) &&
    (value.x as number) + (value.width as number) <= width && (value.y as number) + (value.height as number) <= height
}

function source(value: unknown): ProjectSource | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value) || !isId(value.id) || !isString(value.name, 260) || !(value.sheet instanceof Blob)) throw new ProjectFormatError('source')
  const { width, height, slice, frames } = value
  if (!isInt(width, 1, 16384) || !isInt(height, 1, 16384) || !isRecord(slice) || !oneOf(slice.method, SLICE_METHODS) ||
    !isInt(slice.columns, 1, 256) || !isInt(slice.rows, 1, 256) || !isInt(slice.gap, 1, 64) ||
    !Array.isArray(frames) || !frames.length || frames.length > MAX_PROJECT_FRAMES || !frames.every(item => box(item, width, height))) {
    throw new ProjectFormatError('source')
  }
  return { id: value.id, name: value.name, sheet: value.sheet, width, height, frames: frames as FrameBox[],
    slice: { method: slice.method, columns: slice.columns, rows: slice.rows, gap: slice.gap } }
}

function design(value: unknown): CharacterDesign {
  if (!isRecord(value) || !isString(value.description, MAX_DESCRIPTION) || !oneOf(value.cape, CAPE_OPTIONS) ||
    !isString(value.capeColor, 60) || !oneOf(value.helmet, HELMET_OPTIONS) || !oneOf(value.beard, BEARD_OPTIONS) || !isRecord(value.references)) {
    throw new ProjectFormatError('design')
  }
  const refs = value.references
  const references = Object.fromEntries(APPEARANCE_VIEWS.filter(view => refs[view] instanceof Blob).map(view => [view, refs[view] as Blob]))
  return { description: value.description, cape: value.cape, capeColor: value.capeColor, helmet: value.helmet, beard: value.beard, references }
}

function designCandidate(value: unknown, frames: number): DesignCandidate {
  const keyframes = isRecord(value) ? indexList(value.keyframes, frames, MAX_KEYFRAMES) : null
  if (!isRecord(value) || !isId(value.id) || !isTime(value.createdAt) || !(value.image instanceof Blob) || !keyframes) {
    throw new ProjectFormatError('design candidate')
  }
  return { id: value.id, createdAt: value.createdAt, image: value.image, keyframes }
}

function layout(value: unknown): ChunkLayout {
  if (!isRecord(value) || !isInt(value.columns, 1, 64) || !isInt(value.rows, 1, 64) ||
    !isInt(value.cellWidth, 1, MAX_FRAME_SIDE) || !isInt(value.cellHeight, 1, MAX_FRAME_SIDE)) throw new ProjectFormatError('layout')
  return { columns: value.columns, rows: value.rows, cellWidth: value.cellWidth, cellHeight: value.cellHeight }
}

function chunk(value: unknown, frames: number): RunChunk {
  const list = isRecord(value) ? indexList(value.frames, frames, MAX_CHUNK_FRAMES) : null
  if (!isRecord(value) || !isId(value.id) || !list || !list.length || !oneOf(value.status, ['pending', 'done', 'failed'] as const) ||
    (value.error !== undefined && !isString(value.error, 2000))) throw new ProjectFormatError('chunk')
  const shape = layout(value.layout)
  if (list.length > shape.columns * shape.rows) throw new ProjectFormatError('chunk')
  return { id: value.id, frames: list, layout: shape, status: value.status, error: value.error as string | undefined }
}

function repeats(value: unknown, frames: number): GenerationRun['repeats'] {
  if (!Array.isArray(value)) throw new ProjectFormatError('repeats')
  return value.map(item => {
    if (!isRecord(item) || !isInt(item.target, 0, frames - 1) || !isInt(item.from, 0, frames - 1) || typeof item.mirrored !== 'boolean') {
      throw new ProjectFormatError('repeats')
    }
    return { target: item.target, from: item.from, mirrored: item.mirrored }
  })
}

function run(value: unknown, frames: number): GenerationRun {
  if (!isRecord(value) || !isId(value.id) || !isTime(value.createdAt) || !oneOf(value.kind, ['sequence', 'repair'] as const) ||
    !isInt(value.draw, 1, MAX_DRAWS) || !isId(value.designId) || (value.baseVersionId !== undefined && !isId(value.baseVersionId)) ||
    !isString(value.notes, MAX_DESCRIPTION) || !Array.isArray(value.chunks)) throw new ProjectFormatError('run')
  const list = frameList(value.frames, frames)
  const requested = indexList(value.requested, frames, MAX_PROJECT_FRAMES)
  if (!list || !requested) throw new ProjectFormatError('run')
  return { id: value.id, createdAt: value.createdAt, kind: value.kind, draw: value.draw, designId: value.designId,
    baseVersionId: value.baseVersionId as string | undefined, notes: value.notes, frames: list, requested,
    repeats: repeats(value.repeats, frames), chunks: value.chunks.map(item => chunk(item, frames)) }
}

function version(value: unknown, frames: number): ResultVersion {
  if (!isRecord(value) || !isId(value.id) || !isTime(value.createdAt) || !isInt(value.number, 1, 1_000_000) || !isRecord(value.origin)) {
    throw new ProjectFormatError('version')
  }
  const list = frameList(value.frames, frames)
  const picked = indexList(value.origin.frames, frames, MAX_PROJECT_FRAMES)
  const kind = value.origin.kind
  if (!list || !picked || !(kind === 'edit' || (kind === 'adopt' && isId(value.origin.runId)))) throw new ProjectFormatError('version')
  const origin: ResultVersion['origin'] = kind === 'adopt'
    ? { kind: 'adopt', runId: value.origin.runId as string, frames: picked } : { kind: 'edit', frames: picked }
  return { id: value.id, createdAt: value.createdAt, number: value.number, origin, frames: list }
}

function task(value: unknown, frames: number): ProjectTask {
  if (!isRecord(value) || !isId(value.id) || !isTime(value.createdAt) || !isString(value.title, 200) || !isRecord(value.target) ||
    !oneOf(value.status, ['submitted', 'done', 'failed'] as const) || (value.jobId !== undefined && !isId(value.jobId)) ||
    !isInt(value.checks, 0, 1000) || (value.error !== undefined && !isString(value.error, 2000))) throw new ProjectFormatError('task')
  const target = value.target
  const keyframes = target.kind === 'design' ? indexList(target.keyframes, frames, MAX_KEYFRAMES) : null
  const parsed = keyframes ? { kind: 'design' as const, keyframes }
    : target.kind === 'chunk' && isId(target.runId) && isId(target.chunkId) ? { kind: 'chunk' as const, runId: target.runId, chunkId: target.chunkId } : null
  if (!parsed) throw new ProjectFormatError('task')
  return { id: value.id, createdAt: value.createdAt, title: value.title, target: parsed, status: value.status,
    jobId: value.jobId as string | undefined, checks: value.checks, error: value.error as string | undefined }
}

function settings(value: unknown): ProjectSettings {
  if (!isRecord(value) || !isInt(value.draws, 1, MAX_DRAWS) || !isInt(value.chunkFrames, MIN_CHUNK_FRAMES, MAX_CHUNK_FRAMES) ||
    typeof value.dedupe !== 'boolean') throw new ProjectFormatError('settings')
  return { draws: value.draws, chunkFrames: value.chunkFrames, dedupe: value.dedupe }
}

function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ProjectFormatError('list')
  return value.map(parse)
}

/** Validate a stored project. Older formats would be migrated here; newer ones are refused rather than misread. */
export function parseProject(value: unknown): ReskinProject {
  if (!isRecord(value)) throw new ProjectFormatError('record')
  if (value.format !== PROJECT_FORMAT) throw new ProjectFormatError(`format ${String(value.format)}`)
  if (!isId(value.id) || !isString(value.name, MAX_NAME) || !isTime(value.createdAt) || !isTime(value.updatedAt) ||
    !isInt(value.nextVersion, 1, 1_000_001) || (value.effect !== undefined && !(value.effect instanceof Blob))) throw new ProjectFormatError('project')
  const parsedSource = source(value.source)
  const frames = parsedSource?.frames.length ?? 0
  const keyframes = indexList(value.keyframes, frames, MAX_KEYFRAMES)
  if (!keyframes) throw new ProjectFormatError('keyframes')
  const optionalId = (id: unknown) => id === undefined || isId(id)
  if (!optionalId(value.adoptedDesignId) || !optionalId(value.currentVersionId)) throw new ProjectFormatError('ids')
  return {
    format: PROJECT_FORMAT, id: value.id, name: value.name, createdAt: value.createdAt, updatedAt: value.updatedAt,
    source: parsedSource, keyframes, effect: value.effect as Blob | undefined, design: design(value.design),
    designs: list(value.designs, item => designCandidate(item, frames)), adoptedDesignId: value.adoptedDesignId as string | undefined,
    runs: list(value.runs, item => run(item, frames)), versions: list(value.versions, item => version(item, frames)),
    currentVersionId: value.currentVersionId as string | undefined, tasks: list(value.tasks, item => task(item, frames)),
    settings: settings(value.settings), nextVersion: value.nextVersion,
  }
}
