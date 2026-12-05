import type { defaultSequenceOutput } from './sequenceOutput'
import type { LoopRange } from './sequenceSelection'

export interface SequenceResultArchive {
  name: string
  original: File
  processed?: File
  columns: number
  rows: number
  frames: { sourceIndex: number; delay: number }[]
  /** Editor view: current frame, export columns, unselected frame indices and the loop range. */
  view: { index: number; columns: number; excluded?: number[]; loop?: LoopRange | null }
  output: typeof defaultSequenceOutput
  description: string
  character: string
  /** Epoch milliseconds; missing on entries saved before archive browsing existed. */
  createdAt?: number
}

async function access<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('frameronin-sequence-archive', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('results', { keyPath: 'name' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('results', mode)
      const request = op(tx.objectStore('results'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error ?? request.error)
    })
  } finally { db.close() }
}

export const listSequenceResults = () => access('readonly', store => store.getAllKeys())
export const saveSequenceResult = (entry: SequenceResultArchive) => access('readwrite', store => store.add(entry))
export const openSequenceResult = (name: string): Promise<SequenceResultArchive | undefined> => access('readonly', store => store.get(name))
export const deleteSequenceResult = (name: string) => access('readwrite', store => store.delete(name))
export const listSequenceResultEntries = (): Promise<SequenceResultArchive[]> => access('readonly', store => store.getAll())
export const clearSequenceResults = () => access('readwrite', store => store.clear())

const promptKey = 'frameronin-sequence-motion-history'
export function sequencePrompts(): string[] {
  const value = JSON.parse(localStorage.getItem(promptKey) ?? '[]')
  return Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string').slice(0, 30) : []
}
export function rememberSequencePrompt(value: string) {
  const text = value.trim()
  if (!text) return
  localStorage.setItem(promptKey, JSON.stringify([text, ...sequencePrompts().filter(p => p !== text)].slice(0, 30)))
  window.dispatchEvent(new Event(promptKey))
}
export { promptKey }
