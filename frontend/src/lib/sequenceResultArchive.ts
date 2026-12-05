import type { defaultSequenceOutput } from './sequenceOutput'

export interface SequenceResultArchive {
  name: string
  original: File
  processed?: File
  columns: number
  rows: number
  frames: { sourceIndex: number; delay: number }[]
  view: { index: number; columns: number }
  output: typeof defaultSequenceOutput
  description: string
  character: string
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

// Prompt history lives in the prompt library module; these re-exports keep older imports working.
export { PROMPT_LIBRARY_KEY as promptKey, rememberSequencePrompt, sequencePrompts } from './sequencePromptLibrary'
