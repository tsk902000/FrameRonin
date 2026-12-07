import { ARCHIVED_REFERENCE_ROLES, MAX_ARCHIVED_REFERENCES, type ArchivedReference, type SequenceResultArchive } from './sequenceResultArchive'
import { validLoop } from './sequenceSelection'

/**
 * Automatic Free Sequence session cache (IndexedDB): the newest results with their frame edits and editor
 * view, plus the form draft, restored after a reload. Separate from the named archive, which is kept until deleted.
 */
export const SESSION_SCHEMA = 1
export const MAX_SESSION_RESULTS = 6
export const MAX_SESSION_BYTES = 96 * 1024 ** 2
/** Reference images in the draft beyond this total are not cached; the text and settings still are. */
export const MAX_DRAFT_REFERENCE_BYTES = 24 * 1024 ** 2
const MAX_IMAGE_BYTES = 64 * 1024 ** 2
const MAX_CELLS = 512
const MAX_DELAY_MS = 655350
const DB_NAME = 'spritebook-sequence-session'
const RESULTS = 'results'
const DRAFT = 'draft'
const DRAFT_KEY = 'current'

export type SessionFrame = { sourceIndex: number; delay: number }

export interface CachedResult {
  schema: typeof SESSION_SCHEMA
  id: string
  /** Position among the cached results (oldest first). */
  order: number
  original: File
  /** Cutout sheet including pixel edits, when it differs from the original. */
  processed?: File
  columns: number
  rows: number
  frames: SessionFrame[]
  view: SequenceResultArchive['view']
}

export interface SessionDraft {
  schema: typeof SESSION_SCHEMA
  savedAt: number
  /** Id of the result that was open. */
  activeId?: string
  /** Form values; read back field by field through readDraftFields. */
  fields: Record<string, unknown>
  references?: ArchivedReference[]
}

export interface StoredSession {
  results: CachedResult[]
  draft: SessionDraft | null
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, SESSION_SCHEMA)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(RESULTS)) db.createObjectStore(RESULTS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(DRAFT)) db.createObjectStore(DRAFT)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

/** Runs `work` in one transaction over both stores and resolves once it has committed. */
async function transact<T>(mode: IDBTransactionMode, work: (results: IDBObjectStore, draft: IDBObjectStore) => () => T): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([RESULTS, DRAFT], mode)
      const read = work(tx.objectStore(RESULTS), tx.objectStore(DRAFT))
      tx.oncomplete = () => resolve(read())
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'))
    })
  } finally { db.close() }
}

const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

function imageFile(value: unknown, name: string): File | null {
  if (!(value instanceof Blob) || value.size === 0 || value.size > MAX_IMAGE_BYTES || !/^image\/(png|jpeg|webp)$/.test(value.type)) return null
  return value instanceof File ? value : new File([value], name, { type: value.type })
}

function readFrames(value: unknown, cells: number): SessionFrame[] | null {
  if (!Array.isArray(value) || !value.length || value.length > cells) return null
  const frames = value.map(frame => isRecord(frame) && isInt(frame.sourceIndex, 0, cells - 1) && typeof frame.delay === 'number'
    && Number.isFinite(frame.delay) && frame.delay >= 0 && frame.delay <= MAX_DELAY_MS ? { sourceIndex: frame.sourceIndex, delay: frame.delay } : null)
  return frames.every(Boolean) ? frames as SessionFrame[] : null
}

function readView(value: unknown, frames: number, columns: number): SequenceResultArchive['view'] {
  const fallback = { index: 0, columns }
  if (!isRecord(value) || !isInt(value.index, 0, 4095) || !isInt(value.columns, 1, 4096)) return fallback
  const excluded = Array.isArray(value.excluded) && value.excluded.every(index => isInt(index, 0, 4095)) ? value.excluded as number[] : undefined
  const loop = validLoop(value.loop as SequenceResultArchive['view']['loop'], frames) ? value.loop as SequenceResultArchive['view']['loop'] : null
  return { index: Math.min(value.index, frames - 1), columns: value.columns, excluded, loop }
}

/** A stored result checked field by field; anything unexpected (older schema, damaged data) gives null. */
export function readCachedResult(value: unknown): CachedResult | null {
  if (!isRecord(value) || value.schema !== SESSION_SCHEMA || typeof value.id !== 'string' || value.id.length > 64) return null
  if (!isInt(value.columns, 1, MAX_CELLS) || !isInt(value.rows, 1, MAX_CELLS) || value.columns * value.rows > MAX_CELLS) return null
  const original = imageFile(value.original, 'cached-result.png')
  const processed = value.processed === undefined ? undefined : imageFile(value.processed, 'cached-result-edited.png')
  const frames = readFrames(value.frames, value.columns * value.rows)
  if (!original || processed === null || !frames) return null
  return {
    schema: SESSION_SCHEMA, id: value.id, order: isInt(value.order, 0, 1000) ? value.order : 0, original, processed,
    columns: value.columns, rows: value.rows, frames, view: readView(value.view, frames.length, value.columns),
  }
}

function readReferences(value: unknown): ArchivedReference[] | undefined {
  if (!Array.isArray(value)) return undefined
  const list = value.slice(0, MAX_ARCHIVED_REFERENCES).flatMap((item, index) => {
    if (!isRecord(item) || !ARCHIVED_REFERENCE_ROLES.includes(item.role as ArchivedReference['role'])) return []
    const file = imageFile(item.file, `reference-${index}.png`)
    if (!file) return []
    const note = typeof item.note === 'string' ? item.note.slice(0, 400) : undefined
    return [{ role: item.role as ArchivedReference['role'], file, ...(note ? { note } : {}) }]
  })
  return list.length ? list : undefined
}

export function readSessionDraft(value: unknown): SessionDraft | null {
  if (!isRecord(value) || value.schema !== SESSION_SCHEMA || !isRecord(value.fields)) return null
  return {
    schema: SESSION_SCHEMA, savedAt: isInt(value.savedAt, 0, 8.64e15) ? value.savedAt : 0, fields: value.fields,
    activeId: typeof value.activeId === 'string' ? value.activeId : undefined, references: readReferences(value.references),
  }
}

export async function loadSession(): Promise<StoredSession> {
  const raw = await transact('readonly', (results, draft) => {
    const all = results.getAll()
    const current = draft.get(DRAFT_KEY)
    return () => ({ results: all.result as unknown[], draft: current.result as unknown })
  })
  const results = raw.results.map(readCachedResult).filter((entry): entry is CachedResult => !!entry).sort((a, b) => a.order - b.order)
  return { results, draft: readSessionDraft(raw.draft) }
}

export function cachedResultBytes(entry: Pick<CachedResult, 'original' | 'processed'>): number {
  return entry.original.size + (entry.processed?.size ?? 0)
}

/**
 * Writes `put` and deletes the `known` records that are neither written nor kept. Records this page never
 * loaded or wrote (another tab's results) are left alone.
 */
export function replaceSessionResults(put: readonly CachedResult[], keep: readonly string[], known: Iterable<string>): Promise<void> {
  const wanted = new Set([...keep, ...put.map(entry => entry.id)])
  const stale = [...known].filter(id => !wanted.has(id))
  return transact('readwrite', results => {
    put.forEach(entry => results.put(entry))
    stale.forEach(id => results.delete(id))
    return () => undefined
  })
}

export function saveSessionDraft(draft: SessionDraft): Promise<void> {
  return transact('readwrite', (_results, store) => { store.put(draft, DRAFT_KEY); return () => undefined })
}

export function clearSession(): Promise<void> {
  return transact('readwrite', (results, draft) => { results.clear(); draft.clear(); return () => undefined })
}
