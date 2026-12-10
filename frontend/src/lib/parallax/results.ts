import { slugOf } from '../assetStudio/catalog'
import { MAX_RESULT_NAME, cleanName } from '../customActions/result'
import { encodePng, readImageFile } from '../imageFileInput'
import { createRecordStore, type RecordStore } from '../localRecordStore'
import type { JoinedStrip } from '../textureSeams'
import { applyWrap, autoWrap } from './process'
import { LAYER_KINDS, MAX_DRIFT, MAX_IMPORTED_LAYERS, MAX_LABEL, MAX_SPEED, WRAP_MODES, type LayerKind, type ViewSize, type WrapMode } from './types'

/** One layer of a finished background. */
export interface ParallaxLayer {
  id: string
  /** Export name, unique within the background. */
  slug: string
  label: string
  kind: LayerKind
  speed: number
  drift: number
  wrap: WrapMode
  /** The layer cut out and scaled to the view, before its ends are joined; the way it repeats can then be changed later. */
  base: File
}

/** A finished background: its layers back to front, made for one view size. */
export interface ParallaxResult {
  id: string
  createdAt: number
  name: string
  view: ViewSize
  layers: ParallaxLayer[]
}

/** What a new layer is made from. */
export interface LayerSource {
  label: string
  /** Wanted export name; the label is used when it is empty. */
  slug: string
  kind: LayerKind
  speed: number
  drift: number
  image: ImageData
}

export const MAX_RECENT = 12
const MAX_BYTES = 80 * 1024 * 1024
const MAX_BASE_MB = 40
const MIN_VIEW = 16
const MAX_VIEW = 8192
const MAX_SLUG = 32
const SLUG = /^[a-z0-9_]{1,40}$/

/** Export names made from the wanted ones: ASCII, never empty and never the same twice. */
export function uniqueSlugs(wanted: readonly string[]): string[] {
  const used = new Set<string>()
  return wanted.map((text, index) => {
    const base = slugOf(text).slice(0, MAX_SLUG).replace(/_+$/, '') || `layer_${index + 1}`
    let slug = base
    for (let count = 2; used.has(slug); count++) slug = `${base}_${count}`
    used.add(slug)
    return slug
  })
}

/** Speeds for layers whose depth is known only from their order: from nearly fixed at the back to three quarters of the world's speed in front. */
export function spreadSpeeds(count: number): number[] {
  return Array.from({ length: count }, (_, index) => count === 1 ? 0.5 : Math.round((0.05 + 0.7 * index / (count - 1)) * 100) / 100)
}

/** A background from its layers, each set to repeat the way that suits it (see autoWrap). */
export async function buildResult(name: string, view: ViewSize, sources: readonly LayerSource[]): Promise<ParallaxResult> {
  const slugs = uniqueSlugs(sources.map(source => source.slug || source.label))
  const layers = await Promise.all(sources.map(async (source, index): Promise<ParallaxLayer> => {
    const slug = slugs[index]!
    return {
      id: `${index + 1}-${slug}`, slug, label: cleanName(source.label, MAX_LABEL) || slug, kind: source.kind, speed: source.speed, drift: source.drift,
      wrap: autoWrap(source.image), base: new File([await encodePng(source.image)], `${slug}.png`, { type: 'image/png' }),
    }
  }))
  return { id: crypto.randomUUID(), createdAt: Date.now(), name: cleanName(name, MAX_RESULT_NAME), view, layers }
}

function within(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function readLayer(value: unknown): ParallaxLayer | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const kind = LAYER_KINDS.find(candidate => candidate === item.kind)
  const wrap = WRAP_MODES.find(candidate => candidate === item.wrap)
  if (typeof item.id !== 'string' || typeof item.slug !== 'string' || !SLUG.test(item.slug) || typeof item.label !== 'string' || !kind || !wrap
    || !within(item.speed, 0, MAX_SPEED) || !within(item.drift, -MAX_DRIFT, MAX_DRIFT) || !(item.base instanceof Blob)) return null
  return {
    id: item.id, slug: item.slug, label: cleanName(item.label, MAX_LABEL) || item.slug, kind, speed: item.speed, drift: item.drift, wrap,
    base: item.base instanceof File ? item.base : new File([item.base], `${item.slug}.png`, { type: 'image/png' }),
  }
}

/** Validates a stored background; null when it is not one. */
export function readResult(value: unknown): ParallaxResult | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const view = Array.isArray(item.view) && item.view.length === 2 ? item.view as unknown[] : []
  const [width, height] = view
  if (typeof item.id !== 'string' || typeof item.createdAt !== 'number' || typeof item.name !== 'string'
    || !within(width, MIN_VIEW, MAX_VIEW) || !within(height, MIN_VIEW, MAX_VIEW) || !Number.isInteger(width) || !Number.isInteger(height)
    || !Array.isArray(item.layers) || !item.layers.length || item.layers.length > MAX_IMPORTED_LAYERS) return null
  const layers = item.layers.map(readLayer)
  // Export names double as file and node names, so they must be unique.
  if (layers.includes(null) || new Set(layers.map(layer => layer?.slug)).size !== layers.length) return null
  return { id: item.id, createdAt: item.createdAt, name: cleanName(item.name, MAX_RESULT_NAME), view: [width, height], layers: layers as ParallaxLayer[] }
}

let store: RecordStore<ParallaxResult> | undefined

function recentStore(): RecordStore<ParallaxResult> {
  store ??= createRecordStore<ParallaxResult>('spritebook-background-studio', {
    // Stored records are not validated yet when the store sizes them, so a broken one counts as empty.
    maxItems: MAX_RECENT, maxBytes: MAX_BYTES,
    sizeOf: result => Array.isArray(result.layers) ? result.layers.reduce((sum, layer) => sum + (layer?.base instanceof Blob ? layer.base.size : 0), 0) : 0,
  })
  return store
}

export async function listRecent(): Promise<ParallaxResult[]> {
  const stored: unknown[] = await recentStore().list()
  return stored.map(readResult).filter((result): result is ParallaxResult => !!result)
}

export function saveRecent(result: ParallaxResult): Promise<void> {
  return recentStore().put(result)
}

export function removeRecent(id: string): Promise<void> {
  return recentStore().remove(id)
}

/** Pixels of every layer as stored, before its ends are joined. */
export function basePixels(result: ParallaxResult): Promise<ImageData[]> {
  return Promise.all(result.layers.map(layer => readImageFile(layer.base, MAX_BASE_MB)))
}

/** Every layer as it repeats in its chosen way, with how its join compares with the edges inside it. */
export function joinedLayers(result: ParallaxResult, bases: readonly ImageData[]): JoinedStrip[] {
  return result.layers.map((layer, index) => applyWrap(bases[index]!, layer.wrap))
}
