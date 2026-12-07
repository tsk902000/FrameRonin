import type { defaultSequenceOutput } from './sequenceOutput'
import type { LoopRange } from './sequenceSelection'
import type { PoseLayout } from './sequencePoseLayout'
import type { SequenceCanvasSettings } from './sequenceCanvasSettings'

export type ArchivedReferenceRole = 'primary' | 'start' | 'end' | 'auxiliary'
export const ARCHIVED_REFERENCE_ROLES: readonly ArchivedReferenceRole[] = ['primary', 'start', 'end', 'auxiliary']
/** Main, first-frame and last-frame slots plus up to three auxiliary images. */
export const MAX_ARCHIVED_REFERENCES = 6

export interface ArchivedReference {
  role: ArchivedReferenceRole
  file: File
  /** Role description of an auxiliary image. */
  note?: string
}

/** Endpoint canvas used for the generation: padding / offsets and the canvas settings (end offset, exact size…). */
export interface ArchivedPose {
  layout: PoseLayout
  canvas: SequenceCanvasSettings
}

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
  /** Reference images in the slots when the result was archived; missing on older entries. */
  references?: ArchivedReference[]
  pose?: ArchivedPose
}

async function access<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('spritebook-sequence-archive', 1)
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

// Prompt history lives in the prompt library module; these re-exports keep older imports working.
export { PROMPT_LIBRARY_KEY as promptKey, rememberSequencePrompt, sequencePrompts } from './sequencePromptLibrary'
