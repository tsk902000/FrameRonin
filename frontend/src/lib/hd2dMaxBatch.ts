import type { ImageAgent } from '../api'
import type { Lang } from '../i18n/locales'
import { maxMotionPrompt } from './maxMotion'
import { drawRandomDescription, type CharacterDesign, type RandomSource } from './randomCharacter'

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

/** Appends `count` uniquely named rows, each with its own freshly drawn random character description. */
export function randomBatchRows(text: string, count: number, prefix: string, design: CharacterDesign, lang: Lang, random: RandomSource = Math.random): string {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const names = new Set(lines.map(line => (line.includes('|') ? line.slice(0, line.indexOf('|')) : line).trim()))
  const added: string[] = []
  for (let index = 1; added.length < count; index++) {
    const name = `${prefix} ${index}`
    if (names.has(name)) continue
    names.add(name)
    added.push(`${name} | ${drawRandomDescription(design, lang, random)}`)
  }
  return [...lines, ...added].join('\n')
}

export function batchPrompt(batch: MaxBatch, job: BatchJob, hasGuide = false) {
  const grid = job.version === 1 ? '6 columns and 13 rows (384×832)' : '10 columns and 14 rows (640×896)'
  const views = (['front', 'side', 'back'] as const).filter(view => (job.references ?? batch.references)[view])
  const noWeapons = job.noWeapons ?? batch.noWeapons
  return [
    `Create one ${batch.background ? '' : 'transparent '}HD-2D pixel-art Max+${job.version} character atlas with exactly ${grid}, using 64×64 square cells.`,
    `Character: ${job.name}. ${job.description}`,
    'Use authentic 16-bit/32-bit HD-2D JRPG pixel art (Octopath Traveler quality): classic chibi RPG proportions (2.5 to 3 heads tall) filling ~85% of each cell height, with a large clearly readable head, crisp distinct dark pixel eyes, clear hair silhouette, crisp 1px dark selective outline, limited harmonious palette, hard pixel edges, zero anti-aliasing, zero blur, zero mixels. Generate at highest resolution (2K / 1536px+).',
    hasGuide ? `The last reference image (max-plus-${job.version}-guide.png) is a ${grid} mannequin pose guide in this exact cell layout. Repaint EVERY occupied mannequin cell in-place as the target character, matching each cell’s exact row, column, facing direction, limb motion, uniform character height, and foot baseline. Keep every empty cell completely empty and do NOT draw the yellow mannequin.` : '',
    job.version === 1 ? maxMotionPrompt(384, 832, noWeapons) : maxMotionPrompt(640, 896, noWeapons),
    job.source ? 'Convert the attached complete Max+1 atlas to Max+2. Preserve the source character and pixel-art style.' : views.map((view, i) => `Reference ${i + 1}: ${view} view.`).join(' '),
    noWeapons
      ? 'No physical steel weapons: keep each row’s exact action stance and timing, adapting weapon rows into bare-handed or character-appropriate magic/casting gestures.'
      : 'Preserve requested weapons or held props matching each row’s action.',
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
