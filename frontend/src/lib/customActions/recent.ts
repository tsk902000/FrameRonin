import { CELL_SIZES } from './jobs'
import { cleanName, readRows, readWeaponConfig, type CustomResult } from './result'

const DATABASE = 'spritebook-custom-actions'
const STORE = 'results'
export const MAX_RECENT = 12
const MAX_BYTES = 150 * 1024 * 1024
const FALLBACK_NAME = 'SpriteBook'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Recent results unavailable'))
    request.onblocked = () => reject(new Error('Recent results are blocked by another tab'))
  })
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request ? request.result : undefined)
      tx.onabort = () => reject(tx.error ?? new Error('Recent results transaction aborted'))
    })
  } finally {
    db.close()
  }
}

function readResult(value: unknown): CustomResult | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  // A Max+1-only result has no catalogue rows; every other result needs valid rows.
  const maxOnly = Array.isArray(item.rows) && item.rows.length === 0 && item.maxPlusOne instanceof Blob
  const rows = maxOnly ? [] : readRows(item.rows)
  const cell = (CELL_SIZES as readonly number[]).includes(item.cell as number) ? item.cell as number : null
  if (!rows || !cell || typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.createdAt !== 'number' ||
    !(item.atlas instanceof Blob) || (item.maxPlusOne !== undefined && !(item.maxPlusOne instanceof Blob))
    || (item.composite !== undefined && !(item.composite instanceof Blob))) return null
  const fps = typeof item.fps === 'number' && item.fps >= 1 && item.fps <= 30 ? Math.round(item.fps) : 8
  const asFile = (blob: Blob, name: string) => blob instanceof File ? blob : new File([blob], name, { type: 'image/png' })
  return {
    id: item.id, name: cleanName(item.name) || FALLBACK_NAME, createdAt: item.createdAt, cell, fps, rows,
    atlas: asFile(item.atlas, 'custom-actions-character.png'),
    maxPlusOne: item.maxPlusOne instanceof Blob ? asFile(item.maxPlusOne, 'max-plus-one.png') : undefined,
    composite: item.composite instanceof Blob ? asFile(item.composite, 'custom-actions-edited.png') : undefined,
    weapon: readWeaponConfig(item.weapon, rows, cell),
  }
}

export async function listRecent(): Promise<CustomResult[]> {
  const values = await transaction<unknown[]>('readonly', store => store.index('createdAt').getAll())
  return (values ?? []).map(readResult).filter((item): item is CustomResult => item !== null).reverse()
}

/** Saves a result and trims the oldest entries beyond the count and size limits. */
export async function saveRecent(result: CustomResult): Promise<void> {
  const existing = (await listRecent()).filter(item => item.id !== result.id)
  const kept: CustomResult[] = []
  const sizeOf = (item: CustomResult) => item.atlas.size + (item.maxPlusOne?.size ?? 0) + (item.composite?.size ?? 0)
  let bytes = sizeOf(result)
  for (const item of existing) {
    const size = sizeOf(item)
    if (kept.length + 1 >= MAX_RECENT || bytes + size > MAX_BYTES) continue
    kept.push(item)
    bytes += size
  }
  const drop = existing.filter(item => !kept.includes(item)).map(item => item.id)
  await transaction('readwrite', store => {
    drop.forEach(id => store.delete(id))
    return store.put(result)
  })
}

export async function removeRecent(id: string): Promise<void> {
  await transaction('readwrite', store => store.delete(id))
}
