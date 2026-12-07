/** Local Quick Reskin history: inputs, settings and every generated page, kept in this browser's IndexedDB. */
import type { ReskinColor, ReskinSource } from './reskin'
import { normalizeReskinSettings, RESKIN_CUTOUTS, type ReskinCutout, type ReskinSettings } from './reskinOptions'

const DB_NAME = 'spritebook-quick-reskin'
const STORE = 'runs'
export const MAX_HISTORY_RUNS = 12
const MAX_RUN_BYTES = 96 * 1024 * 1024
const MAX_SOURCES = 64
const MAX_DRAWS = 20

export interface ReskinHistorySource {
  name: string
  sheet: Blob
  columns: number
  rows: number
  width: number
  height: number
  delays: number[]
  gifLoopCount?: number | null
}

export interface ReskinHistoryEntry {
  id: string
  /** Epoch milliseconds when the run started. */
  createdAt: number
  appearance: string
  settings: ReskinSettings
  cutout: ReskinCutout
  aiMatte: boolean
  /** Backdrop actually requested ('auto' is stored resolved). */
  color: 'transparent' | ReskinColor
  effect?: Blob
  sources: ReskinHistorySource[]
  /** One entry per draw; each lists the generated image of every page. */
  draws: Blob[][]
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'))
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request ? request.result : undefined)
      tx.onabort = () => reject(tx.error ?? new Error('Quick Reskin history transaction failed'))
    })
  } finally { db.close() }
}

const positiveInt = (value: unknown, max: number): boolean => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max

function validSource(value: unknown): value is ReskinHistorySource {
  if (typeof value !== 'object' || !value) return false
  const s = value as Record<string, unknown>
  return typeof s.name === 'string' && s.sheet instanceof Blob && positiveInt(s.columns, 256) && positiveInt(s.rows, 256) &&
    positiveInt(s.width, 4096) && positiveInt(s.height, 4096) && Array.isArray(s.delays) && s.delays.length >= 1 &&
    s.delays.length <= (s.columns as number) * (s.rows as number) && s.delays.every(d => positiveInt(d, 655350))
}

const COLOURS = ['transparent', 'white', 'green', 'blue', 'purple', 'red', 'yellow', 'cyan', 'magenta']

/** Rows come from this origin's database, but are still checked before they drive canvas work. */
export function validHistoryEntry(value: unknown): value is ReskinHistoryEntry {
  if (typeof value !== 'object' || !value) return false
  const e = value as Record<string, unknown>
  return typeof e.id === 'string' && typeof e.createdAt === 'number' && typeof e.appearance === 'string' &&
    RESKIN_CUTOUTS.includes(e.cutout as ReskinCutout) && typeof e.aiMatte === 'boolean' && COLOURS.includes(e.color as string) &&
    (e.effect === undefined || e.effect instanceof Blob) &&
    Array.isArray(e.sources) && e.sources.length >= 1 && e.sources.length <= MAX_SOURCES && e.sources.every(validSource) &&
    Array.isArray(e.draws) && e.draws.length <= MAX_DRAWS && e.draws.every(d => Array.isArray(d) && d.length >= 1 && d.every(b => b instanceof Blob))
}

export async function listReskinHistory(): Promise<ReskinHistoryEntry[]> {
  const rows = await transact<unknown[]>('readonly', store => store.getAll())
  return (rows ?? []).filter(validHistoryEntry)
    .map(entry => ({ ...entry, settings: normalizeReskinSettings(entry.settings) }))
    .sort((a, b) => b.createdAt - a.createdAt)
}

function entryBytes(entry: ReskinHistoryEntry): number {
  return entry.sources.reduce((n, s) => n + s.sheet.size, entry.effect?.size ?? 0) +
    entry.draws.flat().reduce((n, blob) => n + blob.size, 0)
}

/** Insert or update one run, then keep only the newest runs. */
export async function saveReskinHistory(entry: ReskinHistoryEntry): Promise<void> {
  if (entryBytes(entry) > MAX_RUN_BYTES) throw new Error('Quick Reskin history: run exceeds 96 MiB and was not saved.')
  await transact('readwrite', store => store.put(entry))
  const stale = (await listReskinHistory()).slice(MAX_HISTORY_RUNS)
  if (stale.length) await transact('readwrite', store => { stale.forEach(old => store.delete(old.id)) })
}

export async function deleteReskinHistory(id: string): Promise<void> {
  await transact('readwrite', store => store.delete(id))
}

export async function clearReskinHistory(): Promise<void> {
  await transact('readwrite', store => store.clear())
}

export function historySource(source: ReskinSource): ReskinHistorySource {
  const { file, sheet, columns, rows, width, height, delays, gifLoopCount } = source
  return { name: file.name, sheet, columns, rows, width, height, delays: [...delays], gifLoopCount }
}

/** Still sheets are stored as uploaded, so a restored sheet keeps its own type (decoders check the header against it). */
const SHEET_EXTENSIONS = new Map([['image/png', '.png'], ['image/jpeg', '.jpg'], ['image/webp', '.webp']])

export function restoreSource(saved: ReskinHistorySource): ReskinSource {
  const type = SHEET_EXTENSIONS.has(saved.sheet.type) ? saved.sheet.type : 'image/png'
  const sheet = new File([saved.sheet], saved.name + SHEET_EXTENSIONS.get(type), { type })
  return { file: new File([saved.sheet], saved.name, { type }), sheet, columns: saved.columns, rows: saved.rows,
    width: saved.width, height: saved.height, delays: [...saved.delays], gifLoopCount: saved.gifLoopCount }
}
