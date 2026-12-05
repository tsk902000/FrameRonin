// Library folders: <library>/<pack>/<id>/npc.json + sprite.png (+ raw.png).
// Scanning accepts a ZIP or a picked folder and reports problems per entry.
import JSZip from 'jszip'
import type { NpcEntry, NpcIssue } from './npcLibrary'
import { validateClipBounds, validateNpcEntry } from './npcLibraryValidate'

export interface NpcRecord {
  npc: NpcEntry
  pack: string
  sprite: Blob
  raw?: Blob
  savedAt: number
}

export interface ScannedNpc {
  path: string
  pack: string
  id: string
  displayName: string
  issues: NpcIssue[]
  record: NpcRecord | null
}

export interface NpcFileSource {
  paths: readonly string[]
  read: (path: string, limit: number) => Promise<Blob>
}

export const NPC_LIBRARY_ROOT = 'FrameRonin-NPC-Library'
const MIB = 1024 * 1024
const MAX_ARCHIVE = 256 * MIB
const MAX_UNCOMPRESSED = 1024 * MIB
const MAX_JSON = MIB
const MAX_PNG = 32 * MIB
const PACK_PATTERN = /^[\p{L}\p{N}_ .-]{1,64}$/u

/** A file ('file') or the whole scan ('archive') went over its byte limit. */
export class NpcSizeLimitError extends Error {
  readonly scope: 'file' | 'archive'
  constructor(message: string, scope: 'file' | 'archive') {
    super(message)
    this.name = 'NpcSizeLimitError'
    this.scope = scope
  }
}

const isArchiveLimit = (error: unknown) => error instanceof NpcSizeLimitError && error.scope === 'archive'
const errorDetail = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 120)

type StreamableEntry = JSZip.JSZipObject & {
  _data?: { uncompressedSize?: number }
  internalStream(kind: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
}

/**
 * Inflates one entry without ever holding more than `limit` bytes: the declared
 * size rejects it up front, and the streamed byte count stops a ZIP that lies.
 */
function inflateBounded(entry: JSZip.JSZipObject, limit: number, failure: () => NpcSizeLimitError): Promise<Uint8Array> {
  const streamable = entry as StreamableEntry
  if ((streamable._data?.uncompressedSize ?? 0) > limit) return Promise.reject(failure())
  const stream = streamable.internalStream('uint8array')
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = []
    let length = 0
    let stopped = false
    stream.on('data', chunk => {
      if (stopped) return
      if (chunk.byteLength > limit - length) {
        stopped = true
        stream.pause()
        chunks.length = 0
        reject(failure())
        return
      }
      length += chunk.byteLength
      chunks.push(chunk)
    }).on('error', error => {
      stopped = true
      reject(error)
    }).on('end', () => {
      if (stopped) return
      const bytes = new Uint8Array(length)
      let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
      resolve(bytes)
    }).resume()
  })
}

export function npcPackName(text: string, fallback = 'local'): string {
  const trimmed = text.trim().slice(0, 64)
  return PACK_PATTERN.test(trimmed) && !/^\.+$/.test(trimmed) ? trimmed : fallback
}

/** Width and height from a PNG header, or null when the bytes are not a PNG. */
export async function pngSize(blob: Blob): Promise<{ width: number; height: number } | null> {
  const view = new DataView(await blob.slice(0, 24).arrayBuffer())
  if (view.byteLength < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a || view.getUint32(12) !== 0x49484452) return null
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

function safePath(path: string): boolean {
  const control = Array.from(path).some(char => char.charCodeAt(0) < 32)
  return !control && !/[\\:]|^\/|(^|\/)\.\.(\/|$)/.test(path)
}

export async function zipSource(file: Blob | Uint8Array): Promise<NpcFileSource> {
  const size = file instanceof Uint8Array ? file.byteLength : file.size
  if (size > MAX_ARCHIVE) throw new Error('ZIP exceeds 256 MiB')
  const zip = await JSZip.loadAsync(file instanceof Uint8Array ? file : await file.arrayBuffer())
  const entries = Object.values(zip.files).filter(entry => !entry.dir)
  if (entries.length > 8192) throw new Error('ZIP exceeds 8192 files')
  if (entries.some(entry => entry.unsafeOriginalName !== entry.name || !safePath(entry.name))) throw new Error('Unsafe ZIP path')
  let inflated = 0
  return {
    paths: entries.map(entry => entry.name),
    async read(path, limit) {
      const entry = zip.file(path)
      if (!entry) throw new Error(`Missing ${path}`)
      const budget = MAX_UNCOMPRESSED - inflated
      const bytes = await inflateBounded(entry, Math.min(limit, budget), () => limit > budget
        ? new NpcSizeLimitError(`The ZIP expands to more than ${MAX_UNCOMPRESSED / MIB} MiB`, 'archive')
        : new NpcSizeLimitError(`${path} is larger than ${limit / MIB} MiB`, 'file'))
      inflated += bytes.byteLength
      return new Blob([bytes as BlobPart])
    },
  }
}

/** Files from <input webkitdirectory>, addressed by their relative path. */
export function folderSource(files: readonly File[]): NpcFileSource {
  const byPath = new Map(files.map(file => [(file.webkitRelativePath || file.name).replace(/\\/g, '/'), file]))
  return {
    paths: [...byPath.keys()].filter(safePath),
    async read(path, limit) {
      const file = byPath.get(path)
      if (!file) throw new Error(`Missing ${path}`)
      if (file.size > limit) throw new NpcSizeLimitError(`${path} is larger than ${limit / MIB} MiB`, 'file')
      return file
    },
  }
}

async function readJson(source: NpcFileSource, path: string, issues: NpcIssue[]): Promise<unknown> {
  try {
    return JSON.parse(await (await source.read(path, MAX_JSON)).text())
  } catch (error) {
    if (isArchiveLimit(error)) throw error
    issues.push({ path: 'npc.json', code: 'json', detail: errorDetail(error) })
    return undefined
  }
}

async function readTexture(source: NpcFileSource, folder: string, name: string, key: string, issues: NpcIssue[]) {
  const path = folder + name
  if (!source.paths.includes(path)) {
    issues.push({ path: key, code: 'missing-file', detail: name })
    return null
  }
  let blob: Blob
  try {
    blob = (await source.read(path, MAX_PNG)).slice(0, undefined, 'image/png')
  } catch (error) {
    if (isArchiveLimit(error)) throw error
    issues.push({ path: key, code: error instanceof NpcSizeLimitError ? 'size' : 'png', detail: `${name}: ${errorDetail(error)}` })
    return null
  }
  const size = await pngSize(blob)
  if (!size) issues.push({ path: key, code: 'png', detail: name })
  return size ? { blob, size } : null
}

async function scanEntry(source: NpcFileSource, path: string): Promise<ScannedNpc> {
  const folder = path.slice(0, -'npc.json'.length)
  const parts = folder.split('/').filter(Boolean)
  const id = parts.at(-1) ?? ''
  const pack = parts.at(-2) ?? ''
  const issues: NpcIssue[] = []
  if (parts.length < 2) issues.push({ path: 'folder', code: 'folder', detail: '<library>/<pack>/<id>/npc.json' })
  const raw = await readJson(source, path, issues)
  const { entry, issues: entryIssues } = raw === undefined ? { entry: null, issues: [] } : validateNpcEntry(raw)
  issues.push(...entryIssues)
  const named = raw && typeof raw === 'object' ? raw as { id?: unknown; meta?: { displayName?: unknown } } : {}
  if (typeof named.id === 'string' && named.id !== id) issues.push({ path: 'id', code: 'folder', detail: `${id} ≠ ${named.id}` })
  const spriteName = entry?.textures.sprite ?? 'sprite.png'
  const sprite = await readTexture(source, folder, spriteName, 'textures.sprite', issues)
  const rawTexture = entry?.textures.raw ? await readTexture(source, folder, entry.textures.raw, 'textures.raw', issues) : null
  if (entry && sprite && (sprite.size.width !== entry.sheet.width || sprite.size.height !== entry.sheet.height)) {
    issues.push({ path: 'sheet', code: 'size', detail: `${sprite.size.width}×${sprite.size.height}` })
    issues.push(...validateClipBounds(entry.clips, sprite.size.width, sprite.size.height))
  }
  const displayName = typeof named.meta?.displayName === 'string' ? named.meta.displayName.slice(0, 64) : id
  const record = entry && sprite && !issues.length
    ? { npc: entry, pack: npcPackName(pack), sprite: sprite.blob, ...(rawTexture ? { raw: rawTexture.blob } : {}), savedAt: Date.now() }
    : null
  return { path, pack, id: entry?.id ?? id, displayName, issues, record }
}

/** One entry's scan; an unexpected failure becomes a problem on that entry instead of ending the import. */
async function scanEntrySafely(source: NpcFileSource, path: string): Promise<ScannedNpc> {
  try {
    return await scanEntry(source, path)
  } catch (error) {
    if (isArchiveLimit(error)) throw error
    const parts = path.split('/').slice(0, -1)
    const id = parts.at(-1) ?? ''
    return { path, pack: parts.at(-2) ?? '', id, displayName: id, issues: [{ path: 'npc.json', code: 'json', detail: errorDetail(error) }], record: null }
  }
}

/** Validates every npc.json in the source, including duplicate ids across packs. */
export async function scanNpcLibrary(source: NpcFileSource): Promise<ScannedNpc[]> {
  const paths = source.paths.filter(path => path === 'npc.json' || path.endsWith('/npc.json')).sort()
  if (!paths.length) throw new Error('No npc.json files found')
  if (paths.length > 2048) throw new Error('More than 2048 NPC entries')
  const scanned: ScannedNpc[] = []
  for (const path of paths) scanned.push(await scanEntrySafely(source, path))
  const counts = new Map<string, number>()
  scanned.forEach(item => counts.set(item.id, (counts.get(item.id) ?? 0) + 1))
  return scanned.map(item => (counts.get(item.id) ?? 0) > 1
    ? { ...item, record: null, issues: [...item.issues, { path: 'id', code: 'duplicate-id', detail: item.id }] }
    : item)
}

/** Keeps NPCs already in the library: valid entries with a taken id are reported as skipped instead of saved. */
export function skipExisting(scanned: readonly ScannedNpc[], existing: ReadonlySet<string>): ScannedNpc[] {
  return scanned.map(item => item.record && existing.has(item.record.npc.id)
    ? { ...item, record: null, issues: [...item.issues, { path: 'id', code: 'exists', detail: item.record.npc.id }] }
    : item)
}

/** npc.json text for a record, naming the textures that are written beside it. */
export function npcJsonText(record: NpcRecord): string {
  const textures = record.raw ? { sprite: 'sprite.png', raw: 'raw.png' } : { sprite: 'sprite.png' }
  return JSON.stringify({ ...record.npc, textures }, null, 2) + '\n'
}

export function writeNpcFolder(zip: JSZip, record: NpcRecord, folder: string): void {
  const base = folder.replace(/\/+$/, '')
  zip.file(`${base}/npc.json`, npcJsonText(record))
  zip.file(`${base}/sprite.png`, record.sprite)
  if (record.raw) zip.file(`${base}/raw.png`, record.raw)
}

export function npcFolderPath(record: NpcRecord, root = NPC_LIBRARY_ROOT): string {
  return `${root}/${npcPackName(record.pack)}/${record.npc.id}`
}

export async function buildNpcLibraryZip(records: readonly NpcRecord[], root = NPC_LIBRARY_ROOT): Promise<Blob> {
  const zip = new JSZip()
  records.forEach(record => writeNpcFolder(zip, record, npcFolderPath(record, root)))
  return zip.generateAsync({ type: 'blob' })
}
