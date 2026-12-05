import JSZip from 'jszip'
import type { SequenceResultArchive } from './sequenceResultArchive'

/** Local ZIP backup of archived Free Sequence results: manifest.json plus one folder of images per entry. */
export const BACKUP_FORMAT = 'frameronin-sequence-archive'
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024
export const MAX_BACKUP_ENTRIES = 500
const MAX_IMAGE_BYTES = 64 * 1024 * 1024
const IMAGE_PATH = /^entries\/\d{1,4}\/(original|processed)\.(png|jpg|jpeg|webp)$/
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

type EntryMeta = Omit<SequenceResultArchive, 'original' | 'processed'> & { original: string; processed?: string }

interface Manifest {
  format: typeof BACKUP_FORMAT
  version: 1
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
    meta.push({ ...entry, original, processed })
    progress?.(index + 1)
  }
  const manifest: Manifest = { format: BACKUP_FORMAT, version: 1, entries: meta }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  return zip.generateAsync({ type: 'blob' })
}

const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max

function validFrames(value: unknown, cells: number): boolean {
  return Array.isArray(value) && value.length >= 1 && value.length <= cells &&
    value.every(frame => frame && typeof frame === 'object' && isInt(frame.sourceIndex, 0, cells - 1) && isInt(frame.delay, 10, 655350))
}

function validView(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const view = value as Record<string, unknown>
  return isInt(view.index, 0, 4095) && isInt(view.columns, 1, 4096) &&
    (view.excluded === undefined || (Array.isArray(view.excluded) && view.excluded.every(i => isInt(i, 0, 4095)))) &&
    (view.loop === undefined || view.loop === null || (typeof view.loop === 'object' && isInt((view.loop as Record<string, unknown>).count, 1, 99)))
}

/** Checks one manifest entry; returns a reason or null. */
export function entryProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'entry'
  const entry = value as Record<string, unknown>
  if (!isText(entry.name, 100) || !entry.name.trim()) return 'name'
  if (!isInt(entry.columns, 1, 64) || !isInt(entry.rows, 1, 64)) return 'layout'
  if (!validFrames(entry.frames, (entry.columns as number) * (entry.rows as number))) return 'frames'
  if (!validView(entry.view)) return 'view'
  const output = entry.output as Record<string, unknown> | undefined
  if (!output || !['off', 'auto', 'manual'].includes(output.grid as string) || !isInt(output.cell, 1, 64) || typeof output.aa !== 'boolean') return 'output'
  if (!isText(entry.description, 4000) || !isText(entry.character, 4000)) return 'text'
  if (entry.createdAt !== undefined && !isInt(entry.createdAt, 0, 8.64e15)) return 'date'
  if (!isText(entry.original, 64) || !IMAGE_PATH.test(entry.original)) return 'path'
  if (entry.processed !== undefined && (!isText(entry.processed, 64) || !IMAGE_PATH.test(entry.processed))) return 'path'
  return null
}

async function imageFile(zip: JSZip, path: string): Promise<File> {
  const item = zip.file(path)
  if (!item) throw new Error('Missing ' + path)
  const bytes = await item.async('arraybuffer')
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('Image size ' + path)
  const type = IMAGE_TYPES[path.split('.').pop()!]!
  return new File([bytes], path.split('/').pop()!, { type })
}

/** Reads and validates a backup ZIP; every entry is checked before anything is returned. */
export async function readSequenceArchive(file: File): Promise<SequenceResultArchive[]> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds 512 MiB')
  const zip = await JSZip.loadAsync(file)
  const manifestFile = zip.file('manifest.json')
  if (!manifestFile) throw new Error('manifest.json missing')
  const manifest: unknown = JSON.parse(await manifestFile.async('string'))
  const record = manifest as Partial<Manifest> | null
  if (!record || record.format !== BACKUP_FORMAT || record.version !== 1 || !Array.isArray(record.entries)) throw new Error('Not a Free Sequence backup')
  if (record.entries.length > MAX_BACKUP_ENTRIES) throw new Error('Too many entries')
  const entries: SequenceResultArchive[] = []
  for (const meta of record.entries) {
    const problem = entryProblem(meta)
    if (problem) throw new Error('Invalid entry (' + problem + ')')
    const original = await imageFile(zip, meta.original)
    const processed = meta.processed ? await imageFile(zip, meta.processed) : undefined
    entries.push({ ...meta, name: meta.name.trim(), original, processed })
  }
  return entries
}

/** Content fingerprint: metadata plus both images, so a re-import of the same result is recognised under any name. */
export async function entryHash(entry: SequenceResultArchive): Promise<string> {
  const meta = JSON.stringify([entry.columns, entry.rows, entry.frames, entry.description, entry.character])
  const parts = [new TextEncoder().encode(meta), new Uint8Array(await entry.original.arrayBuffer()),
    new Uint8Array(entry.processed ? await entry.processed.arrayBuffer() : new ArrayBuffer(0))]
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
