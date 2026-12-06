import { createRecordStore, type StoredRecord } from './localRecordStore'

/**
 * The One Image Max viewer's erase / edit undo history, kept in IndexedDB so it survives a reload next to the saved
 * result ('Restore last result'). One record holds the steps (PNG, oldest first) behind one image file, identified by
 * a fingerprint of that file's bytes (the very PNG the session keeps), so the history is only offered for exactly
 * the image it was made on. Pixels are not hashed: a PNG round trip drops the colour of fully transparent pixels.
 */
export const ERASE_HISTORY_VERSION = 1
/** Most undo steps kept, matching the viewer's in-memory limit. */
export const MAX_ERASE_HISTORY_STEPS = 20
const HISTORY_ID = 'current'
const MAX_HISTORY_BYTES = 64 * 1024 * 1024

export interface EraseHistoryRecord extends StoredRecord {
  version: typeof ERASE_HISTORY_VERSION
  /** Fingerprint of the image file the steps lead back from. */
  head: string
  width: number
  height: number
  /** Earlier versions of the image as PNG, oldest first; the last one is what Undo brings back first. */
  steps: Blob[]
}

/** The image file a history belongs to: its fingerprint and pixel size. */
export interface EraseHistoryHead {
  fingerprint: string
  width: number
  height: number
}

const store = createRecordStore<EraseHistoryRecord>('frameronin-max-erase-history', {
  maxItems: 1,
  maxBytes: MAX_HISTORY_BYTES,
  sizeOf: record => record.steps.reduce((sum, step) => sum + step.size, 0),
})

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193

/** Byte length plus a 32-bit FNV-1a hash of a file: enough to tell whether a history belongs to this exact image file. */
export async function fileFingerprint(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let hash = FNV_OFFSET
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], FNV_PRIME)
  return `${bytes.length}:${(hash >>> 0).toString(16).padStart(8, '0')}`
}

function isPng(value: unknown): value is Blob {
  return value instanceof Blob && value.size > 0 && value.type === 'image/png'
}

/** Drops malformed or unknown-version rows read back from browser storage. */
export function validEraseHistory(value: unknown): value is EraseHistoryRecord {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<EraseHistoryRecord>
  return row.id === HISTORY_ID && row.version === ERASE_HISTORY_VERSION && typeof row.createdAt === 'number'
    && typeof row.head === 'string' && Number.isInteger(row.width) && Number.isInteger(row.height)
    && Array.isArray(row.steps) && row.steps.length <= MAX_ERASE_HISTORY_STEPS && row.steps.every(isPng)
}

export async function readEraseHistory(): Promise<EraseHistoryRecord | null> {
  const rows: unknown[] = await store.list()
  return rows.find(validEraseHistory) ?? null
}

/** Keeps the newest steps that fit the byte budget (an over-budget history loses its oldest steps first). */
export async function saveEraseHistory(head: EraseHistoryHead, steps: readonly Blob[]): Promise<void> {
  let kept = steps.slice(-MAX_ERASE_HISTORY_STEPS)
  while (kept.length && kept.reduce((sum, step) => sum + step.size, 0) > MAX_HISTORY_BYTES) kept = kept.slice(1)
  await store.put({
    id: HISTORY_ID, createdAt: Date.now(), version: ERASE_HISTORY_VERSION, head: head.fingerprint,
    width: head.width, height: head.height, steps: kept,
  })
}

export async function clearEraseHistory(): Promise<void> {
  await store.remove(HISTORY_ID)
}
