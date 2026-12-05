import type { ImageAgent } from '../api'
import { maxMotionPrompt } from './maxMotion'

export type BatchStatus = 'pending' | 'running' | 'failed' | 'uncertain' | 'done'
export interface BatchJob {
  name: string
  description: string
  version: 1 | 2
  status: BatchStatus
  references?: MaxReferences
  source?: File
  noWeapons?: boolean
  palette?: boolean
  raw?: File
  file?: File
  detail?: string
}
export type MaxReferences = Partial<Record<'front' | 'side' | 'back', File>>
export interface MaxBatch {
  revision?: string
  id: string
  provider: ImageAgent
  references: MaxReferences
  noWeapons: boolean
  palette: boolean
  background?: string
  jobs: BatchJob[]
}

export function batchFilename(job: BatchJob, index: number) {
  const name = Array.from(job.name.replace(/[<>:"/\\|?*]/g, '_')).filter(c => c.charCodeAt(0) >= 32).slice(0, 80).join('')
  return `${String(index + 1).padStart(3, '0')}-${name}-max${job.version}.png`
}

export function batchPrompt(batch: MaxBatch, job: BatchJob) {
  const grid = job.version === 1 ? '6 columns and 13 rows (384×832)' : '10 columns and 14 rows (640×896)'
  const views = (['front', 'side', 'back'] as const).filter(view => (job.references ?? batch.references)[view])
  return [
    `Create one ${batch.background ? '' : 'transparent '}HD-2D pixel-art Max+${job.version} character atlas with exactly ${grid}, using 64×64 square cells.`,
    `Character: ${job.name}. ${job.description}`,
    job.version === 1 ? maxMotionPrompt(384, 832) : maxMotionPrompt(640, 896),
    job.source ? 'Convert the attached complete Max+1 atlas to Max+2. Preserve the source character and pixel-art style.' : views.map((view, i) => `Reference ${i + 1}: ${view} view.`).join(' '),
    (job.noWeapons ?? batch.noWeapons) ? 'No weapons.' : 'Preserve requested weapons or held props.',
    `Group frames by action and direction in rows. Animate left to right. Keep consistent costume, scale and footing, with clear space around each sprite. Leave unused cells ${batch.background ?? 'transparent'}. No labels, grid or scenery.`,
    batch.background ? `Use a flat uniform ${batch.background} background in all empty areas.` : '',
  ].filter(Boolean).join('\n')
}

// Each checkpoint commits before another CLI request may start. Files use structured clone.
export async function batchCheckpoint(value?: MaxBatch | null): Promise<MaxBatch | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('frameronin-max-batch', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('plans')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('plans', value === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('plans')
      const req = value === undefined ? store.get('current') : value === null ? store.delete('current') : store.put(value, 'current')
      tx.oncomplete = () => resolve(value === undefined ? req.result : undefined)
      tx.onabort = () => reject(tx.error ?? new Error('Batch checkpoint failed'))
    })
  } finally { db.close() }
}
