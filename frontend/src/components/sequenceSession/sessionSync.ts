import type { SequenceFrame } from '../../lib/sequenceFrames'
import { editedSheetFile } from '../../lib/sequenceFrameOps'
import type { SequenceResultArchive } from '../../lib/sequenceResultArchive'
import { archivedReferences, restoredReferences, type ReferenceSlots } from '../../lib/sequenceArchiveRefs'
import type { AuxiliaryReference } from '../../lib/sequenceReferencePack'
import {
  cachedResultBytes, loadSession, MAX_DRAFT_REFERENCE_BYTES, MAX_SESSION_BYTES, MAX_SESSION_RESULTS, SESSION_SCHEMA,
  type CachedResult, type SessionDraft,
} from '../../lib/sequenceSessionCache'
import { applyDraftFields, type SequenceDraftFields, type SequenceDraftSetters } from '../../lib/sequenceSessionDraft'

type View = SequenceResultArchive['view']

export interface SessionVariant {
  sheet: { file: File; original?: File; columns: number; rows: number; version: number; archiveView?: View }
  frames: SequenceFrame[]
}

export interface SequenceSessionOptions {
  /** Free Sequence without an effect template; nothing is cached or restored otherwise. */
  enabled: boolean
  /** False when the page was opened with a hand-off (reference, motion) that must not be replaced by the draft. */
  restoreDraft: boolean
  variants: readonly SessionVariant[]
  activeVersion?: number
  activeView: () => View
  currentVersion: () => number
  draft: SequenceDraftFields
  setters: SequenceDraftSetters
  references: ReferenceSlots
  auxiliary: readonly AuxiliaryReference[]
  restoreReferences: (slots: ReferenceSlots, auxiliary: AuxiliaryReference[]) => void
  /** Re-accepts a cached result; false when another result took over meanwhile. */
  restoreResult: (entry: CachedResult) => Promise<boolean>
}

export interface SessionStatus { count: number; bytes: number; skipped: number }

interface Written { framesId: number; viewKey: string; bytes: number }

/** What this page knows about the cache; frame arrays are only referenced weakly. */
export interface SessionMemory {
  ids: WeakMap<File, string>
  written: Map<string, Written>
  frameIds: WeakMap<SequenceFrame[], number>
  nextFrameId: number
  edited: WeakMap<SequenceFrame[], File>
  /** Records this page loaded or wrote; only these are ever deleted (other tabs keep theirs). */
  known: Set<string>
  /** Cached results from the last session that were not reopened (the user started something else): kept, not deleted. */
  unrestored: Map<string, number>
}

export function newSessionMemory(): SessionMemory {
  return { ids: new WeakMap(), written: new Map(), frameIds: new WeakMap(), nextFrameId: 1, edited: new WeakMap(), known: new Set(), unrestored: new Map() }
}

const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

function framesId(memory: SessionMemory, frames: SequenceFrame[]): number {
  const known = memory.frameIds.get(frames)
  if (known) return known
  const id = memory.nextFrameId++
  memory.frameIds.set(frames, id)
  return id
}

async function cachedRecord(variant: SessionVariant, id: string, view: View, edited: SessionMemory['edited']): Promise<CachedResult> {
  const { sheet, frames } = variant
  let processed: File | undefined
  if (frames.some(frame => frame.edited)) {
    processed = edited.get(frames) ?? await editedSheetFile(frames, sheet.columns, sheet.rows, sheet.file.name)
    edited.set(frames, processed)
  } else if (sheet.original && sheet.original !== sheet.file) processed = sheet.file
  return {
    schema: SESSION_SCHEMA, id, order: sheet.version, original: sheet.original ?? sheet.file, processed, columns: sheet.columns, rows: sheet.rows,
    frames: frames.map(({ sourceIndex, delay }) => ({ sourceIndex: sourceIndex!, delay })), view,
  }
}

const viewOf = (o: SequenceSessionOptions, sheet: SessionVariant['sheet']): View =>
  sheet.version === o.activeVersion ? o.activeView() : sheet.archiveView ?? { index: 0, columns: sheet.columns }
const viewKeyOf = (sheet: SessionVariant['sheet'], view: View) => `${sheet.version}:${JSON.stringify(view)}`

export interface SyncPlan {
  put: CachedResult[]
  keep: string[]
  marks: [string, Written][]
  status: SessionStatus
}

/** Newest results first, within the count and byte limits; unchanged records are kept instead of rewritten. */
export async function planSync(o: SequenceSessionOptions, memory: SessionMemory): Promise<SyncPlan> {
  const recent = o.variants.slice(-MAX_SESSION_RESULTS).reverse()
  const plan: SyncPlan = { put: [], keep: [], marks: [], status: { count: 0, bytes: 0, skipped: o.variants.length - recent.length } }
  for (const variant of recent) {
    if (variant.frames.some(frame => frame.sourceIndex === undefined)) { plan.status.skipped++; continue }
    const original = variant.sheet.original ?? variant.sheet.file
    const id = memory.ids.get(original) ?? newId()
    memory.ids.set(original, id)
    const view = viewOf(o, variant.sheet)
    const written: Omit<Written, 'bytes'> = { framesId: framesId(memory, variant.frames), viewKey: viewKeyOf(variant.sheet, view) }
    const previous = memory.written.get(id)
    const same = previous && previous.framesId === written.framesId && previous.viewKey === written.viewKey
    const record = same ? null : await cachedRecord(variant, id, view, memory.edited)
    const size = record ? cachedResultBytes(record) : previous!.bytes
    if (plan.status.bytes + size > MAX_SESSION_BYTES) { plan.status.skipped++; continue }
    plan.status.bytes += size
    if (record) { plan.put.push(record); plan.marks.push([id, { ...written, bytes: size }]) } else plan.keep.push(id)
  }
  for (const [id, size] of memory.unrestored) {
    if (plan.put.length + plan.keep.length >= MAX_SESSION_RESULTS || plan.status.bytes + size > MAX_SESSION_BYTES) break
    plan.status.bytes += size
    plan.keep.push(id)
  }
  plan.status.count = plan.put.length + plan.keep.length
  return plan
}

/** Records the plan as written: frame identities for the kept ids only, and every written id as known. */
export function commitPlan(memory: SessionMemory, plan: SyncPlan): void {
  const live = new Set([...plan.keep, ...plan.put.map(entry => entry.id)])
  plan.marks.forEach(([id, written]) => memory.written.set(id, written))
  for (const id of [...memory.written.keys()]) if (!live.has(id)) memory.written.delete(id)
  for (const id of [...memory.known]) if (!live.has(id)) memory.known.delete(id)
  for (const id of [...memory.unrestored.keys()]) if (!live.has(id)) memory.unrestored.delete(id)
  live.forEach(id => memory.known.add(id))
}

/** True when the open result's editor view (cursor, columns, selection, loop) differs from what was cached. */
export function activeViewChanged(o: SequenceSessionOptions, memory: SessionMemory): boolean {
  const sheet = o.variants.find(variant => variant.sheet.version === o.activeVersion)?.sheet
  const id = sheet && memory.ids.get(sheet.original ?? sheet.file)
  const written = id ? memory.written.get(id) : undefined
  return !!sheet && !!written && written.viewKey !== viewKeyOf(sheet, viewOf(o, sheet))
}

function activeLast(results: readonly CachedResult[], activeId?: string): CachedResult[] {
  const active = results.find(entry => entry.id === activeId)
  return active ? [...results.filter(entry => entry !== active), active] : [...results]
}

function applyDraft(draft: SessionDraft, options: SequenceSessionOptions): void {
  applyDraftFields(draft.fields, options.setters)
  if (!draft.references) return
  const { slots, auxiliary } = restoredReferences(draft.references)
  options.restoreReferences(slots, auxiliary)
}

/**
 * Puts the draft back, then re-accepts the cached results until the user starts something else. Results left
 * unopened that way stay cached; entries that fail to decode are dropped by the next sync.
 */
export async function restoreSession(read: () => SequenceSessionOptions, memory: SessionMemory, cancelled: () => boolean): Promise<number> {
  let expected = read().currentVersion()
  const { results, draft } = await loadSession()
  if (cancelled()) return 0
  results.forEach(entry => memory.known.add(entry.id))
  if (draft && read().restoreDraft) applyDraft(draft, read())
  let count = 0
  let stopped = false
  for (const entry of activeLast(results, draft?.activeId)) {
    if (cancelled()) break
    const keepForLater = () => memory.unrestored.set(entry.id, cachedResultBytes(entry))
    // Once the user has opened or generated something, nothing more is reopened over it.
    stopped ||= read().currentVersion() !== expected
    if (stopped) { keepForLater(); continue }
    memory.ids.set(entry.original, entry.id)
    try {
      if (await read().restoreResult(entry)) count++
      else { stopped = true; keepForLater() }
    } catch { /* Damaged entry: not kept. */ }
    expected = read().currentVersion()
  }
  return count
}

export function draftRecord(o: SequenceSessionOptions, ids: SessionMemory['ids']): SessionDraft {
  const references = archivedReferences(o.references, o.auxiliary)
  const bytes = references?.reduce((sum, reference) => sum + reference.file.size, 0) ?? 0
  const active = o.variants.find(variant => variant.sheet.version === o.activeVersion)?.sheet
  return {
    schema: SESSION_SCHEMA, savedAt: Date.now(), fields: { ...o.draft },
    activeId: active ? ids.get(active.original ?? active.file) : undefined,
    references: bytes <= MAX_DRAFT_REFERENCE_BYTES ? references : undefined,
  }
}
