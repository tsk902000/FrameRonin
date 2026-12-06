import JSZip from 'jszip'
import { isRecord, type LoadedImage } from './mapStitchCore'
import { archiveSnapshot, type SavedImageState, type StitchSnapshot } from './mapStitchState'
import { derivedLayers } from './mapTileLayers'

/**
 * Browser cache of the latest Map Stitch 2 project, so a reload or accidental navigation restores it.
 * IndexedDB keeps one manifest (the state-archive JSON with cache paths) and the image files by path.
 * Images are written once: a file keeps its cache path for as long as the page holds it, so later saves
 * only rewrite the manifest and the files that changed.
 */
export const STITCH_CACHE_DB = 'frameronin-map-stitch2-cache'
/** Stored entry format. Bump it (and read the old one) whenever the stored shape changes. */
export const STITCH_CACHE_FORMAT = 1
/** Where the restored state archive expects the layer-editor copy. */
export const REGION_PROJECT_ENTRY = 'region-project.zip'
const DB_VERSION = 1
const META = 'meta'
const FILES = 'files'
const CURRENT = 'current'

export interface StitchCacheInfo { savedAt: number; bytes: number; files: number }

/** What one save stores: the manifest and every file it references. */
export interface StitchCachePlan {
  state: Record<string, unknown>
  files: ReadonlyMap<string, Blob>
  regionPath: string | null
}

export interface StitchCacheEntry {
  savedAt: number
  bytes: number
  state: Record<string, unknown>
  files: Map<string, Blob>
  regionPath: string | null
}

interface StoredMeta { format: number; savedAt: number; bytes: number; paths: string[]; regionPath: string | null; state: Record<string, unknown> }

const cachePaths = new WeakMap<Blob, string>()
const session = Math.random().toString(36).slice(2, 8)
let counter = 0

function extensionOf(blob: Blob): string {
  if (blob.type === 'image/jpeg') return '.jpg'
  if (blob.type === 'image/webp') return '.webp'
  return blob.type === 'application/zip' ? '.zip' : '.png'
}

/** The cache path of a file, assigned on first use and kept for the file's lifetime. */
function cachePathFor(blob: Blob, folder: 'images' | 'regions'): string {
  const known = cachePaths.get(blob)
  if (known) return known
  const path = `${folder}/${session}-${(++counter).toString(36)}${extensionOf(blob)}`
  cachePaths.set(blob, path)
  return path
}

function describe(image: LoadedImage, files: Map<string, Blob>): SavedImageState {
  const path = cachePathFor(image.file, 'images')
  files.set(path, image.file)
  return { fileName: image.file.name, type: image.file.type, size: image.file.size, width: image.width, height: image.height, path }
}

/** Manifest and files for the current project; `extras` holds the editor settings saved with it. */
export function planStitchCache(snapshot: StitchSnapshot, extras: Record<string, unknown>, region: Blob | null): StitchCachePlan {
  const folder = new JSZip().folder('images')
  if (!folder) throw new Error('Cache manifest could not be prepared')
  const files = new Map<string, Blob>()
  const uploads = Object.entries(snapshot.uploads).flatMap(([key, image]) => (image ? [[key, describe(image, files)] as const] : []))
  const layers = Object.entries(snapshot.layers).map(([key, tileLayers]) => [key, Object.fromEntries(
    derivedLayers.flatMap(layer => {
      const image = tileLayers?.[layer]
      return image ? [[layer, describe(image, files)] as const] : []
    }),
  )] as const)
  const state = {
    ...archiveSnapshot(folder, snapshot), ...extras,
    source: describe(snapshot.source, files), tileUploads: Object.fromEntries(uploads), tileLayers: Object.fromEntries(layers),
  }
  const regionPath = region ? cachePathFor(region, 'regions') : null
  if (region && regionPath) files.set(regionPath, region)
  return { state, files, regionPath }
}

function remember(saved: unknown, image: LoadedImage | undefined): void {
  if (image && isRecord(saved) && typeof saved.path === 'string') cachePaths.set(image.file, saved.path)
}

/** After a restore, give the restored files their cached paths so the next save does not write them again. */
export function rememberRestoredFiles(state: Record<string, unknown>, snapshot: StitchSnapshot, region: Blob | null, regionPath: string | null): void {
  remember(state.source, snapshot.source)
  if (isRecord(state.tileUploads)) for (const [key, saved] of Object.entries(state.tileUploads)) remember(saved, snapshot.uploads[key])
  if (isRecord(state.tileLayers)) {
    for (const [key, saved] of Object.entries(state.tileLayers)) {
      if (!isRecord(saved)) continue
      for (const layer of derivedLayers) remember(saved[layer], snapshot.layers[key]?.[layer])
    }
  }
  if (region && regionPath) cachePaths.set(region, regionPath)
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STITCH_CACHE_DB, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The map cache is unavailable.'))
    request.onblocked = () => reject(new Error('The map cache is blocked by another tab.'))
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (meta: IDBObjectStore, files: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await openDatabase()
  try {
    const tx = db.transaction([META, FILES], mode)
    // A failed request aborts the transaction; only `abort` reliably carries the cause (such as QuotaExceededError).
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('The map cache transaction was aborted.'))
    })
    let result: T
    try {
      result = await run(tx.objectStore(META), tx.objectStore(FILES))
    } catch (error) {
      // Nothing from a failed run may be committed.
      try { tx.abort() } catch { /* the transaction already finished */ }
      await done.catch(() => undefined)
      throw error
    }
    await done
    return result
  } finally {
    db.close()
  }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('The map cache request failed.'))
  })
}

function readMeta(value: unknown): StoredMeta | null {
  if (!isRecord(value) || value.format !== STITCH_CACHE_FORMAT || !isRecord(value.state) || !Array.isArray(value.paths)) return null
  const paths = value.paths.filter((path): path is string => typeof path === 'string')
  const regionPath = typeof value.regionPath === 'string' ? value.regionPath : null
  const savedAt = typeof value.savedAt === 'number' ? value.savedAt : 0
  const bytes = typeof value.bytes === 'number' ? value.bytes : 0
  return { format: STITCH_CACHE_FORMAT, savedAt, bytes, paths, regionPath, state: value.state }
}

/**
 * Store a plan as the cached project in one transaction: files not stored yet are written, stored files the
 * plan no longer references are deleted, then the manifest is replaced. A path always names the same bytes,
 * so a stored path is never rewritten.
 */
export async function writeStitchCache(plan: StitchCachePlan): Promise<StitchCacheInfo> {
  const bytes = [...plan.files.values()].reduce((sum, blob) => sum + blob.size, 0)
  const meta: StoredMeta = { format: STITCH_CACHE_FORMAT, savedAt: Date.now(), bytes, paths: [...plan.files.keys()], regionPath: plan.regionPath, state: plan.state }
  await transact('readwrite', async (metaStore, fileStore) => {
    const stored = new Set((await request(fileStore.getAllKeys())).filter((key): key is string => typeof key === 'string'))
    for (const [path, blob] of plan.files) if (!stored.has(path)) fileStore.put(blob, path)
    for (const path of stored) if (!plan.files.has(path)) fileStore.delete(path)
    metaStore.put(meta, CURRENT)
  })
  return { savedAt: meta.savedAt, bytes, files: plan.files.size }
}

/** The cached project, or null when there is none or it has an unknown format. Throws when a cached file is missing. */
export async function readStitchCache(): Promise<StitchCacheEntry | null> {
  return transact('readonly', async (metaStore, fileStore) => {
    const meta = readMeta(await request(metaStore.get(CURRENT)))
    if (!meta) return null
    const files = new Map<string, Blob>()
    for (const path of meta.paths) {
      const blob: unknown = await request(fileStore.get(path))
      if (!(blob instanceof Blob)) throw new Error(`The cached file ${path} is missing.`)
      files.set(path, blob)
    }
    return { savedAt: meta.savedAt, bytes: meta.bytes, files, regionPath: meta.regionPath, state: meta.state }
  })
}

/** Size and time of the cached project without reading its files. */
export async function stitchCacheInfo(): Promise<StitchCacheInfo | null> {
  return transact('readonly', async metaStore => {
    const meta = readMeta(await request(metaStore.get(CURRENT)))
    return meta ? { savedAt: meta.savedAt, bytes: meta.bytes, files: meta.paths.length } : null
  })
}

export async function clearStitchCache(): Promise<void> {
  await transact('readwrite', (metaStore, fileStore) => {
    metaStore.clear()
    fileStore.clear()
  })
}

/** An in-memory archive of a cached entry, in the layout the state loader reads. */
export function cacheArchive(entry: StitchCacheEntry): JSZip {
  const zip = new JSZip()
  for (const [path, blob] of entry.files) zip.file(path === entry.regionPath ? REGION_PROJECT_ENTRY : path, blob)
  return zip
}
