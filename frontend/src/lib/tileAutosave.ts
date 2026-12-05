import { TILE_MAP_MAX_BRUSH } from './tileLayers'

const DB_NAME = 'frameronin-tile-autosave'
const STORE = 'projects'
const KEY = 'current'
const PREFS_KEY = 'frameronin-tile-preferences'

export interface TileAutosave {
  savedAt: number
  project: Blob
}

export interface TilePreferences {
  brushSize: number
  showGrid: boolean
}

export const DEFAULT_TILE_PREFERENCES: TilePreferences = { brushSize: 1, showGrid: true }

async function access<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = op(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error ?? request.error)
      tx.onerror = () => reject(tx.error ?? request.error)
    })
  } finally {
    db.close()
  }
}

export function writeTileAutosave(project: Blob): Promise<IDBValidKey> {
  const entry: TileAutosave = { savedAt: Date.now(), project }
  return access('readwrite', store => store.put(entry, KEY))
}

/** The autosaved project, or undefined when none exists or storage is unavailable. */
export async function readTileAutosave(): Promise<TileAutosave | undefined> {
  try {
    const value: unknown = await access('readonly', store => store.get(KEY))
    if (!value || typeof value !== 'object') return undefined
    const entry = value as Partial<TileAutosave>
    return typeof entry.savedAt === 'number' && entry.project instanceof Blob ? { savedAt: entry.savedAt, project: entry.project } : undefined
  } catch {
    return undefined
  }
}

export async function clearTileAutosave(): Promise<void> {
  await access('readwrite', store => store.delete(KEY))
}

export function readTilePreferences(): TilePreferences {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')
    if (!value || typeof value !== 'object') return DEFAULT_TILE_PREFERENCES
    const prefs = value as Partial<TilePreferences>
    const size = prefs.brushSize
    const brushSize = typeof size === 'number' && Number.isInteger(size) && size >= 1 && size <= TILE_MAP_MAX_BRUSH
      ? size : DEFAULT_TILE_PREFERENCES.brushSize
    return { brushSize, showGrid: typeof prefs.showGrid === 'boolean' ? prefs.showGrid : DEFAULT_TILE_PREFERENCES.showGrid }
  } catch {
    return DEFAULT_TILE_PREFERENCES
  }
}

export function writeTilePreferences(prefs: TilePreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Preferences are a convenience; the editor keeps working without storage.
  }
}
