import type { ImageAgent } from '../api'
import type { BrowserImageModel } from './browserImage'
import type { RechargeModel } from './rechargeClient'

export type GeneratedImageProvider = ImageAgent | BrowserImageModel | RechargeModel

export interface GeneratedImageEntry {
  id: string
  createdAt: number
  provider: GeneratedImageProvider
  filename: string
  png: Blob
}

const STORE = 'images'
const MAX_ITEMS = 20
const MAX_BYTES = 100 * 1024 * 1024
export const historyChanges = new EventTarget()

function openHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('frameronin-agent-images', 1)
    let blocked = false
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    }
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('History database is blocked'))
    }
  })
}

async function withStore(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
  const db = await openHistory()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('History transaction aborted'))
      run(tx.objectStore(STORE))
    })
  } finally {
    db.close()
  }
}

export async function recordGeneratedImage(provider: GeneratedImageProvider, png: Blob): Promise<boolean> {
  if (!png.size || png.size > MAX_BYTES) return false
  try {
    const id = crypto.randomUUID()
    const entry: GeneratedImageEntry = {
      id, createdAt: Date.now(), provider, filename: `frameronin-${provider}-${id}.png`, png,
    }
    await withStore('readwrite', (store) => {
      let count = 1
      let bytes = png.size
      const request = store.index('createdAt').openCursor(null, 'prev')
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) {
          store.add(entry)
          return
        }
        count++
        bytes += (cursor.value as GeneratedImageEntry).png.size
        if (count > MAX_ITEMS || bytes > MAX_BYTES) cursor.delete()
        cursor.continue()
      }
    })
    historyChanges.dispatchEvent(new Event('change'))
    return true
  } catch {
    // Generation and download remain available when browser storage is unavailable.
    return false
  }
}

export async function listGeneratedImages() {
  const entries: GeneratedImageEntry[] = []
  await withStore('readonly', (store) => {
    const request = store.index('createdAt').getAll()
    request.onsuccess = () => entries.push(...request.result.reverse())
  })
  return entries
}

export async function removeGeneratedImage(id: string) {
  await withStore('readwrite', (store) => { store.delete(id) })
  historyChanges.dispatchEvent(new Event('change'))
}
