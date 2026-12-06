import JSZip from 'jszip'
import { MapArchiveReader } from './mapRegionArchive'
import { MAX_ARCHIVE_IMAGE_PIXELS, loadBoundedImageFile, type ExpandSplit, type LoadedImage } from './mapStitchCore'
import type { StitchSnapshot } from './mapStitchState'

/**
 * Files offered to "Load Godot": one exported ZIP, or a selection of loose files (a manifest JSON plus its images,
 * picked file by file or as a folder). Paths are normalised and checked so nothing outside the selection is referenced.
 */

export const GODOT_IMPORT_BUDGET = 768 * 1024 * 1024
export const GODOT_ENTRY_LIMIT = 96 * 1024 * 1024
export const GODOT_JSON_LIMIT = 8 * 1024 * 1024
export const MAX_GODOT_FILES = 4096
export const MAX_GODOT_TILES = 512
/**
 * Decoded pixels allowed across every image of one import (4 GiB of RGBA). Each image is also capped on its own;
 * this stops a small archive of tiny, highly compressed PNGs from declaring billions of pixels in total.
 */
export const GODOT_IMPORT_PIXELS = 1024 * 1024 * 1024

export interface RestoredGodotStitch {
  snapshot: StitchSnapshot
  overlap: { horizontal: number; vertical: number }
  expandSplit: ExpandSplit
}

/** The manifest was read but some images it references were not selected; the caller can ask for them. */
export class GodotImagesMissingError extends Error {
  readonly missing: readonly string[]
  readonly manifest: string
  constructor(manifest: string, missing: readonly string[]) {
    super(`Godot manifest 引用的图片未选择：${missing.slice(0, 3).join('、')}${missing.length > 3 ? ` 等 ${missing.length} 张` : ''}`)
    this.missing = missing
    this.manifest = manifest
  }
}

export interface GodotSourceFile {
  /** Normalised relative path ('/' separated, no leading slash, no '..'). */
  path: string
  read: (limit: number) => Promise<Blob>
}

export interface GodotSourceSet {
  files: GodotSourceFile[]
  byPath: Map<string, GodotSourceFile>
}

/** Normalise a relative path from a manifest or archive; null for absolute, parent-relative or empty paths. */
export function normalizeGodotPath(raw: string): string | null {
  const path = raw.trim().replace(/\\/g, '/').replace(/^res:\/\//i, '').replace(/\/+/g, '/').replace(/^(\.\/)+/, '')
  if (!path || path.startsWith('/') || /^[a-z]:/i.test(path) || path.includes('\0')) return null
  const parts = path.split('/').filter(part => part !== '.')
  if (parts.some(part => part === '..' || part === '')) return null
  return parts.join('/')
}

export function directoryOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index >= 0 ? path.slice(0, index) : ''
}

function joinPath(base: string, path: string): string {
  return base ? `${base}/${path}` : path
}

function isZip(file: File): boolean {
  return /\.zip$/i.test(file.name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed'
}

function makeSet(files: GodotSourceFile[]): GodotSourceSet {
  return { files, byPath: new Map(files.map(file => [file.path.toLowerCase(), file])) }
}

async function zipSources(file: File): Promise<GodotSourceSet> {
  if (file.size > GODOT_IMPORT_BUDGET) throw new Error('Godot ZIP 过大')
  const zip = await JSZip.loadAsync(file)
  const reader = new MapArchiveReader(GODOT_IMPORT_BUDGET)
  const entries = Object.values(zip.files).filter(entry => !entry.dir)
  if (entries.length > MAX_GODOT_FILES) throw new Error(`Godot ZIP 超过 ${MAX_GODOT_FILES} 个文件`)
  return makeSet(entries.flatMap(entry => {
    const path = normalizeGodotPath(entry.name)
    return path ? [{ path, read: (limit: number) => reader.read(entry, Math.min(limit, GODOT_ENTRY_LIMIT)) }] : []
  }))
}

function looseSources(files: readonly File[]): GodotSourceSet {
  if (files.length > MAX_GODOT_FILES) throw new Error(`一次最多选择 ${MAX_GODOT_FILES} 个文件`)
  if (files.some(isZip)) throw new Error('请只选择一个 Godot ZIP，或选择 manifest JSON 和图片文件')
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > GODOT_IMPORT_BUDGET) throw new Error('所选文件总大小超出上限')
  const seen = new Set<string>()
  return makeSet(files.flatMap(file => {
    const path = normalizeGodotPath(file.webkitRelativePath || file.name)
    if (!path || seen.has(path.toLowerCase())) return []
    seen.add(path.toLowerCase())
    return [{
      path,
      read: async (limit: number) => {
        if (file.size > Math.min(limit, GODOT_ENTRY_LIMIT)) throw new Error(`文件过大：${file.name}`)
        return file
      },
    }]
  }))
}

export async function godotSources(files: readonly File[]): Promise<GodotSourceSet> {
  if (!files.length) throw new Error('请选择 Godot ZIP，或 manifest JSON 与图片')
  if (files.length === 1 && isZip(files[0])) return zipSources(files[0])
  return looseSources(files)
}

/**
 * Find the file a manifest path refers to: relative to each base folder, then as a path suffix (a folder picked one
 * level higher or lower), then by file name when exactly one selected file has that name.
 */
export function resolveGodotFile(set: GodotSourceSet, raw: string, bases: readonly string[]): GodotSourceFile | null {
  const ref = normalizeGodotPath(raw)
  if (!ref) return null
  const candidates = [...new Set([...bases.map(base => joinPath(base, ref)), ref].map(path => path.toLowerCase()))]
  for (const candidate of candidates) {
    const hit = set.byPath.get(candidate)
    if (hit) return hit
  }
  const suffixed = set.files.filter(file => {
    const path = file.path.toLowerCase()
    return candidates.some(candidate => path.endsWith(`/${candidate}`) || candidate.endsWith(`/${path}`))
  })
  if (suffixed.length === 1) return suffixed[0]
  const name = ref.split('/').pop()!.toLowerCase()
  const named = set.files.filter(file => file.path.split('/').pop()!.toLowerCase() === name)
  return named.length === 1 ? named[0] : null
}

export async function readGodotJson(file: GodotSourceFile): Promise<unknown> {
  return JSON.parse(await (await file.read(GODOT_JSON_LIMIT)).text()) as unknown
}

function mimeFor(path: string): string {
  if (/\.jpe?g$/i.test(path)) return 'image/jpeg'
  if (/\.webp$/i.test(path)) return 'image/webp'
  return 'image/png'
}

/** Decodes each selected image once, against the archive budget, the per-image pixel limit and the import's pixel budget. */
export class GodotImageLoader {
  readonly loaded: LoadedImage[] = []
  private readonly cache = new Map<string, Promise<LoadedImage>>()
  private pixelsLeft: number

  constructor(pixelBudget = GODOT_IMPORT_PIXELS) {
    this.pixelsLeft = pixelBudget
  }

  load(file: GodotSourceFile, name?: string): Promise<LoadedImage> {
    const cached = this.cache.get(file.path)
    if (cached) return cached
    const task = (async () => {
      if (this.pixelsLeft <= 0) throw new Error('Godot 项目的图片总像素超出上限')
      const blob = await file.read(GODOT_ENTRY_LIMIT)
      // The header is checked against what is left of the budget before any pixels are decoded.
      const limit = Math.min(MAX_ARCHIVE_IMAGE_PIXELS, this.pixelsLeft)
      const image = await loadBoundedImageFile(new File([blob], name || file.path.split('/').pop() || 'tile.png', { type: mimeFor(file.path) }), limit)
      this.pixelsLeft -= image.width * image.height
      this.loaded.push(image)
      return image
    })()
    this.cache.set(file.path, task)
    return task
  }

  revokeAll(): void {
    this.loaded.forEach(image => URL.revokeObjectURL(image.url))
  }
}
