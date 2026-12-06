import type { GeneratedImageProvider } from './history'
import type { TemplateSettings } from '../lib/templateSettings'

export interface TemplateHistoryAsset {
  name: string
  blob: Blob
}

/** One template result kept in this browser: request details, the original sheet and processed outputs. */
export interface TemplateHistoryEntry {
  id: string
  createdAt: number
  templateId: string
  title: string
  provider: GeneratedImageProvider | 'import' | 'publisher-template'
  prompt: string
  description: string
  settings: TemplateSettings
  processorId?: string
  original: TemplateHistoryAsset
  processed: readonly TemplateHistoryAsset[]
}

const DB_NAME = 'frameronin-template-history'
const STORE = 'jobs'
const MAX_ENTRIES = 60
const MAX_BYTES = 200 * 1024 * 1024
export const TEMPLATE_HISTORY_PAGE_SIZE = 8
export const templateHistoryChanges = new EventTarget()

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Template history is unavailable.'))
    request.onblocked = () => reject(new Error('Template history is blocked by another tab.'))
  })
}

async function withStore(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Template history transaction aborted.'))
      tx.onerror = () => reject(tx.error ?? new Error('Template history transaction failed.'))
      run(tx.objectStore(STORE))
    })
  } finally {
    db.close()
  }
}

export function entryBytes(entry: TemplateHistoryEntry): number {
  return entry.original.blob.size + entry.processed.reduce((sum, asset) => sum + asset.blob.size, 0)
}

/** Inserts or replaces an entry, then trims the oldest entries beyond the count or size budget. */
export async function saveTemplateHistory(entry: TemplateHistoryEntry): Promise<void> {
  if (entryBytes(entry) > MAX_BYTES) throw new Error('This result is too large to keep in browser history.')
  await withStore('readwrite', store => {
    store.put(entry)
    let count = 0
    let bytes = 0
    const cursorRequest = store.index('createdAt').openCursor(null, 'prev')
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result
      if (!cursor) return
      const value = cursor.value as TemplateHistoryEntry
      if (value.id !== entry.id) {
        count++
        bytes += entryBytes(value)
      }
      if (value.id !== entry.id && (count >= MAX_ENTRIES || bytes + entryBytes(entry) > MAX_BYTES)) cursor.delete()
      cursor.continue()
    }
  })
  templateHistoryChanges.dispatchEvent(new Event('change'))
}

export async function listTemplateHistory(): Promise<TemplateHistoryEntry[]> {
  const entries: TemplateHistoryEntry[] = []
  await withStore('readonly', store => {
    const request = store.index('createdAt').getAll()
    request.onsuccess = () => entries.push(...(request.result as TemplateHistoryEntry[]).reverse())
  })
  return entries
}

export async function removeTemplateHistory(id: string): Promise<void> {
  await withStore('readwrite', store => { store.delete(id) })
  templateHistoryChanges.dispatchEvent(new Event('change'))
}
