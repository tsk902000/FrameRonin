/**
 * Browser cache of the unsaved Free Image canvas, so a page reload restores it. The canvas is stored as its saved-file
 * JSON (validated again by readProject on restore) under one key in IndexedDB.
 */
const DATABASE = 'spritebook-free-image'
const STORE = 'canvas'
const KEY = 'current'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The canvas cache is unavailable.'))
    request.onblocked = () => reject(new Error('The canvas cache is blocked by another tab.'))
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error ?? new Error('The canvas cache transaction was aborted.'))
      tx.onerror = () => reject(tx.error ?? new Error('The canvas cache transaction failed.'))
    })
  } finally {
    db.close()
  }
}

export async function saveCachedCanvas(text: string): Promise<void> {
  await withStore('readwrite', store => store.put(text, KEY))
}

export async function loadCachedCanvas(): Promise<string | null> {
  const value = await withStore<unknown>('readonly', store => store.get(KEY))
  return typeof value === 'string' ? value : null
}
