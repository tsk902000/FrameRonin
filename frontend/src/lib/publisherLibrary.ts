import { zipSource } from './npcLibraryArchive'

export const assetKinds = ['character', 'npc', 'weapon', 'preset', 'tutorial', 'plugin'] as const
export type AssetKind = typeof assetKinds[number]
export interface AssetPack {
  id: string
  kind: AssetKind
  path: string
  entries: string[] | null
}
const types: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', zip: 'application/zip',
}
export const publisherLibraryChanges = new EventTarget()

function mediaType(name: string) {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  return Object.hasOwn(types, extension) ? types[extension] : ''
}
function supports(kind: AssetKind, name: string) {
  const mime = mediaType(name)
  if (kind === 'plugin') return mime === 'application/zip'
  return mime.startsWith('image/') || (kind === 'tutorial' && mime.startsWith('video/'))
}

async function transaction<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => () => T): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('frameronin-publisher-library', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('packs', { keyPath: 'id' })
      request.result.createObjectStore('files')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['packs', 'files'], mode)
      tx.onabort = () => reject(tx.error ?? new Error('Asset library transaction aborted'))
      try {
        const result = run(tx)
        tx.oncomplete = () => resolve(result())
      } catch (error) { tx.abort(); reject(error) }
    })
  } finally { db.close() }
}

/** Keep archive bytes once. Read the directory at import time and inflate only the chosen entry. */
export async function importAssetPacks(kind: AssetKind, files: readonly File[]) {
  const packs: { pack: AssetPack; file: File }[] = []
  let count = 0
  for (const file of files) {
    const path = file.webkitRelativePath || file.name
    let entries: string[] | null = null
    if (kind !== 'plugin' && mediaType(path) === 'application/zip') {
      const archive = await zipSource(file)
      entries = archive.paths.filter(name => supports(kind, name) && !name.split('/').some(part => part.startsWith('.') || part === '__MACOSX')).sort()
      if (!entries.length) continue
    } else if (!supports(kind, path)) continue
    count += entries?.length ?? 1
    packs.push({ pack: { id: JSON.stringify([kind, path]), kind, path, entries }, file })
  }
  if (!count) return 0
  await transaction('readwrite', tx => {
    for (const { pack, file } of packs) {
      tx.objectStore('packs').put(pack)
      tx.objectStore('files').put(file, pack.id)
    }
    return () => undefined
  })
  publisherLibraryChanges.dispatchEvent(new Event('change'))
  return count
}

export function listAssetPacks(): Promise<AssetPack[]> {
  return transaction('readonly', tx => {
    const request = tx.objectStore('packs').getAll()
    return () => request.result
  })
}

export async function readAsset(pack: AssetPack, entry?: string): Promise<File> {
  const file: File | undefined = await transaction('readonly', tx => {
    const request = tx.objectStore('files').get(pack.id)
    return () => request.result
  })
  if (!file) throw new Error('The selected pack has been removed.')
  if (!pack.entries) return new File([file], file.name, { type: mediaType(file.name) })
  if (!entry || !pack.entries.includes(entry)) throw new Error('Choose an entry in this pack.')
  const archive = await zipSource(file)
  const bytes = await archive.read(entry, (pack.kind === 'tutorial' ? 256 : 32) * 1024 * 1024)
  return new File([bytes], entry.split('/').pop()!, { type: mediaType(entry) })
}

export async function removeAssetPack(id: string) {
  await transaction('readwrite', tx => {
    tx.objectStore('packs').delete(id)
    tx.objectStore('files').delete(id)
    return () => undefined
  })
  publisherLibraryChanges.dispatchEvent(new Event('change'))
}
