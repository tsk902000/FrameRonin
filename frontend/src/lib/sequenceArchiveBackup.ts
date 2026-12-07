import JSZip from 'jszip'
import { ARCHIVED_REFERENCE_ROLES, MAX_ARCHIVED_REFERENCES, type ArchivedReference, type ArchivedReferenceRole, type SequenceResultArchive } from './sequenceResultArchive'
import { validLoop } from './sequenceSelection'
import { readCanvasSettings } from './sequenceCanvasSettings'

/** Local ZIP backup of archived Free Sequence results: manifest.json plus one folder of images per entry. */
export const BACKUP_FORMAT = 'spritebook-sequence-archive'
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024
export const MAX_BACKUP_ENTRIES = 500
const MAX_IMAGE_BYTES = 64 * 1024 * 1024
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024
/** Inflated bytes allowed for one whole import; images barely compress, so a real backup stays near its ZIP size. */
const MAX_INFLATED_BYTES = 2 * MAX_BACKUP_BYTES
/** Same cell limit as Hosted Job Recovery and the sheet import, the largest layouts the app archives. */
const MAX_CELLS = 512
/** Largest GIF frame delay (65535 centiseconds). */
const MAX_DELAY_MS = 655350
const IMAGE_PATH = /^entries\/\d{1,4}\/(original|processed|reference-\d)\.(png|jpg|jpeg|webp)$/
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
const MAX_NOTE = 400
/** Version 2 adds each entry's reference images and pose canvas; version 1 backups still import. */
const BACKUP_VERSION = 2

interface ReferenceMeta { role: ArchivedReferenceRole; path: string; note?: string }
type EntryMeta = Omit<SequenceResultArchive, 'original' | 'processed' | 'references'> & { original: string; processed?: string; references?: ReferenceMeta[] }

interface Manifest {
  format: typeof BACKUP_FORMAT
  version: 1 | typeof BACKUP_VERSION
  entries: EntryMeta[]
}

function extension(file: File): string {
  return file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png'
}

/** Builds the backup ZIP; `progress` is told how many entries are written. */
export async function exportSequenceArchive(entries: readonly SequenceResultArchive[], progress?: (done: number) => void): Promise<Blob> {
  const zip = new JSZip()
  const meta: EntryMeta[] = []
  for (const [index, entry] of entries.entries()) {
    const folder = `entries/${index}`
    const original = `${folder}/original.${extension(entry.original)}`
    zip.file(original, entry.original)
    const processed = entry.processed ? `${folder}/processed.${extension(entry.processed)}` : undefined
    if (entry.processed && processed) zip.file(processed, entry.processed)
    const references = entry.references?.map(({ role, file, note }, at) => {
      const path = `${folder}/reference-${at}.${extension(file)}`
      zip.file(path, file)
      return note ? { role, path, note } : { role, path }
    })
    meta.push({ ...entry, original, processed, references })
    progress?.(index + 1)
  }
  const manifest: Manifest = { format: BACKUP_FORMAT, version: BACKUP_VERSION, entries: meta }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  return zip.generateAsync({ type: 'blob' })
}

const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max

/** Delays are kept as saved: hosted results can carry fractional or sub-10 ms durations. */
const isDelay = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_DELAY_MS

function validFrames(value: unknown, cells: number): value is { sourceIndex: number; delay: number }[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= cells &&
    value.every(frame => frame && typeof frame === 'object' && isInt(frame.sourceIndex, 0, cells - 1) && isDelay(frame.delay))
}

function validView(value: unknown, frames: number): boolean {
  if (!value || typeof value !== 'object') return false
  const view = value as Record<string, unknown>
  return isInt(view.index, 0, 4095) && isInt(view.columns, 1, 4096) &&
    (view.excluded === undefined || (Array.isArray(view.excluded) && view.excluded.every(i => isInt(i, 0, 4095)))) &&
    (view.loop === undefined || view.loop === null || (typeof view.loop === 'object' && validLoop(view.loop as SequenceResultArchive['view']['loop'], frames)))
}

function validReferences(value: unknown): boolean {
  if (value === undefined) return true
  return Array.isArray(value) && value.length <= MAX_ARCHIVED_REFERENCES && value.every(item => item && typeof item === 'object'
    && ARCHIVED_REFERENCE_ROLES.includes(item.role) && isText(item.path, 64) && IMAGE_PATH.test(item.path) && /\/reference-\d\./.test(item.path)
    && (item.note === undefined || isText(item.note, MAX_NOTE)))
}

function validPose(value: unknown): boolean {
  if (value === undefined) return true
  if (!value || typeof value !== 'object') return false
  const { layout, canvas } = value as Record<string, unknown>
  if (!layout || typeof layout !== 'object' || !canvas || typeof canvas !== 'object') return false
  const fields = layout as Record<string, unknown>
  return ['left', 'right', 'top', 'bottom', 'x', 'y'].every(key => isInt(fields[key], -4096, 4096))
}

/** Checks one manifest entry; returns a reason or null. */
export function entryProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'entry'
  const entry = value as Record<string, unknown>
  if (!isText(entry.name, 100) || !entry.name.trim()) return 'name'
  if (!isInt(entry.columns, 1, MAX_CELLS) || !isInt(entry.rows, 1, MAX_CELLS) || entry.columns * entry.rows > MAX_CELLS) return 'layout'
  if (!validFrames(entry.frames, entry.columns * entry.rows)) return 'frames'
  if (!validView(entry.view, entry.frames.length)) return 'view'
  const output = entry.output as Record<string, unknown> | undefined
  if (!output || !['off', 'auto', 'manual'].includes(output.grid as string) || !isInt(output.cell, 1, 64) || typeof output.aa !== 'boolean') return 'output'
  if (!isText(entry.description, 4000) || !isText(entry.character, 4000)) return 'text'
  if (entry.createdAt !== undefined && !isInt(entry.createdAt, 0, 8.64e15)) return 'date'
  if (!isText(entry.original, 64) || !IMAGE_PATH.test(entry.original)) return 'path'
  if (entry.processed !== undefined && (!isText(entry.processed, 64) || !IMAGE_PATH.test(entry.processed))) return 'path'
  if (!validReferences(entry.references)) return 'references'
  if (!validPose(entry.pose)) return 'pose'
  return null
}

type StreamableEntry = JSZip.JSZipObject & { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> }

class InflateLimitError extends Error {}
/** The whole import would inflate past MAX_INFLATED_BYTES; nothing more is read. */
class BudgetError extends Error {}

/** Inflates one ZIP entry chunk by chunk and stops as soon as it passes `limit` bytes, so a zip bomb never fills memory. */
function inflateLimited(item: JSZip.JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = []
    let total = 0
    let settled = false
    const stream = (item as StreamableEntry).internalStream('uint8array')
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      stream.pause()
      reject(error)
    }
    stream.on('data', chunk => {
      if (settled) return
      total += chunk.length
      if (total > limit) fail(new InflateLimitError('Too large: ' + item.name))
      else chunks.push(chunk)
    })
    stream.on('error', fail)
    stream.on('end', () => {
      if (settled) return
      settled = true
      const bytes = new Uint8Array(total)
      let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
      resolve(bytes)
    })
    stream.resume()
  })
}

/** Inflated bytes still allowed for the rest of the import. */
interface Budget { left: number }

async function imageFile(zip: JSZip, path: string, budget: Budget): Promise<File> {
  const item = zip.file(path)
  if (!item) throw new Error('Missing ' + path)
  const limitedByBudget = budget.left < MAX_IMAGE_BYTES
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = await inflateLimited(item, Math.min(MAX_IMAGE_BYTES, budget.left))
  } catch (cause) {
    // A single oversized image only invalidates its entry; running out of the whole-import budget stops the import.
    if (cause instanceof InflateLimitError && limitedByBudget) throw new BudgetError('Backup inflates beyond ' + MAX_INFLATED_BYTES + ' bytes')
    throw cause
  }
  budget.left -= bytes.length
  if (bytes.byteLength === 0) throw new Error('Empty ' + path)
  const type = IMAGE_TYPES[path.split('.').pop()!]!
  return new File([bytes], path.split('/').pop()!, { type })
}

export interface BackupContents {
  entries: SequenceResultArchive[]
  /** Manifest entries skipped because their metadata or images were invalid. */
  invalid: number
}

/** Reads a backup ZIP. Invalid entries are skipped and counted; a broken manifest or an oversized backup rejects the whole file. */
export async function readSequenceArchive(file: File): Promise<BackupContents> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds 512 MiB')
  const zip = await JSZip.loadAsync(file)
  const manifestFile = zip.file('manifest.json')
  if (!manifestFile) throw new Error('manifest.json missing')
  const manifest: unknown = JSON.parse(new TextDecoder().decode(await inflateLimited(manifestFile, MAX_MANIFEST_BYTES)))
  const record = manifest as Partial<Manifest> | null
  if (!record || record.format !== BACKUP_FORMAT || (record.version !== 1 && record.version !== BACKUP_VERSION) || !Array.isArray(record.entries)) {
    throw new Error('Not a Free Sequence backup')
  }
  if (record.entries.length > MAX_BACKUP_ENTRIES) throw new Error('Too many entries')
  const budget: Budget = { left: MAX_INFLATED_BYTES }
  const entries: SequenceResultArchive[] = []
  let invalid = 0
  for (const meta of record.entries) {
    if (entryProblem(meta)) { invalid++; continue }
    try {
      const original = await imageFile(zip, meta.original, budget)
      const processed = meta.processed ? await imageFile(zip, meta.processed, budget) : undefined
      const references: ArchivedReference[] = []
      for (const { role, path, note } of meta.references ?? []) references.push({ role, file: await imageFile(zip, path, budget), ...(note ? { note } : {}) })
      const pose = meta.pose && { layout: { ...meta.pose.layout }, canvas: readCanvasSettings(meta.pose.canvas) }
      entries.push({ ...meta, name: meta.name.trim(), original, processed, references: references.length ? references : undefined, pose })
    } catch (cause) {
      if (cause instanceof BudgetError) throw cause
      invalid++
    }
  }
  return { entries, invalid }
}

/** Content fingerprint: metadata plus both images, so a re-import of the same result is recognised under any name. */
export async function entryHash(entry: SequenceResultArchive): Promise<string> {
  const meta = JSON.stringify([entry.columns, entry.rows, entry.frames, entry.description, entry.character])
  const parts = [new TextEncoder().encode(meta), new Uint8Array(await entry.original.arrayBuffer()),
    new Uint8Array(entry.processed ? await entry.processed.arrayBuffer() : new ArrayBuffer(0))]
  // Entries without references hash exactly as before, so older backups are still recognised as duplicates.
  for (const reference of entry.references ?? []) {
    parts.push(new TextEncoder().encode(reference.role + (reference.note ?? '')), new Uint8Array(await reference.file.arrayBuffer()))
  }
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0))
  let offset = 0
  for (const part of parts) { joined.set(part, offset); offset += part.length + 1 }
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', joined)), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** A free name: `name`, else `name (2)`, `name (3)`… */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name
  for (let n = 2; ; n++) {
    const candidate = `${name.slice(0, 92)} (${n})`
    if (!taken.has(candidate)) return candidate
  }
}
