import { createRecordStore, type StoredRecord } from './localRecordStore'

/** Format of the saved One Image Max result; bump it (and migrate in `readMaxSession`) when the shape changes. */
export const MAX_SESSION_VERSION = 1
const SESSION_ID = 'current'
const MAX_SESSION_BYTES = 96 * 1024 * 1024

export type MaxSessionLayout = 'max1' | 'max2'

/** The accepted sheet plus its alignment and latest edited (cutout / erased / eyes / fine) version. */
export interface MaxSessionState {
  layout: MaxSessionLayout
  /** Accepted, normalized sheet: the restore baseline. */
  sheet: File
  /** Untouched agent output, when the sheet was normalized from one. */
  original?: File
  alignment?: File
  /** Latest edit shown in the viewer. */
  edited?: File
}

export interface MaxSessionRecord extends StoredRecord, MaxSessionState {
  version: typeof MAX_SESSION_VERSION
}

const store = createRecordStore<MaxSessionRecord>('frameronin-max-session', {
  maxItems: 1,
  maxBytes: MAX_SESSION_BYTES,
  sizeOf: record => [record.sheet, record.original, record.alignment, record.edited].reduce((sum, file) => sum + (file?.size ?? 0), 0),
})

function isPng(value: unknown): value is File {
  return value instanceof Blob && value.size > 0 && value.type === 'image/png' && typeof (value as File).name === 'string'
}

function optionalPng(value: unknown): boolean {
  return value === undefined || isPng(value)
}

/** The raw agent output may be any still image format the generator accepted. */
function optionalImage(value: unknown): boolean {
  return value === undefined || (value instanceof Blob && value.size > 0 && value.type.startsWith('image/') && typeof (value as File).name === 'string')
}

/** Drops malformed or unknown-version rows read back from browser storage. */
export function validMaxSession(value: unknown): value is MaxSessionRecord {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<MaxSessionRecord>
  return row.id === SESSION_ID && typeof row.createdAt === 'number' && row.version === MAX_SESSION_VERSION
    && (row.layout === 'max1' || row.layout === 'max2') && isPng(row.sheet)
    && optionalImage(row.original) && optionalPng(row.alignment) && optionalPng(row.edited)
}

export async function readMaxSession(): Promise<MaxSessionRecord | null> {
  const rows: unknown[] = await store.list()
  return rows.find(validMaxSession) ?? null
}

export async function saveMaxSession(state: MaxSessionState): Promise<void> {
  await store.put({ ...state, id: SESSION_ID, createdAt: Date.now(), version: MAX_SESSION_VERSION })
}

export async function clearMaxSession(): Promise<void> {
  await store.remove(SESSION_ID)
}
