import {
  MAX_FRAME_PIXELS, MAX_FRAME_SIDE, MAX_LAYERS, MAX_SOURCE_FRAMES, MAX_TOTAL_PIXELS, type ComposerFrame, type ComposerLayer,
  type ComposerSettings, type LayerEnding, type LayerSourceKind,
} from './model'

/** Saves the GIF composition (frames as PNG blobs) to IndexedDB and restores it on the next visit. */

const DB_NAME = 'spritebook-gif-composer'
const STORE = 'state'
const KEY = 'current'
const VERSION = 1
export const DATABASE_DEADLINE_MS = 10_000

export interface ImportOptions {
  kind: LayerSourceKind
  fps: number
  cols: number
  rows: number
  count: number
}

export interface SavedComposition {
  layers: ComposerLayer[]
  selectedId: string
  settings: ComposerSettings
  options: ImportOptions
}

interface StoredFrame {
  image: Blob
  width: number
  height: number
  delay: number
  name: string
}

type StoredLayer = Omit<ComposerLayer, 'frames'> & { frames: StoredFrame[] }

/** Rejects when IndexedDB does not answer in time (blocked upgrades, stalled private windows). */
export function withDeadline<T>(promise: Promise<T>, ms = DATABASE_DEADLINE_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('DATABASE_TIMEOUT')), ms)
    promise.then(
      value => { window.clearTimeout(timer); resolve(value) },
      error => { window.clearTimeout(timer); reject(error) },
    )
  })
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => reject(request.error ?? new Error('DATABASE_OPEN'))
    request.onblocked = () => reject(new Error('DATABASE_BLOCKED'))
    request.onsuccess = () => resolve(request.result)
  })
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG'))), 'image/png'))
}

async function storedLayers(layers: readonly ComposerLayer[]): Promise<StoredLayer[]> {
  const out: StoredLayer[] = []
  for (const layer of layers) {
    const frames: StoredFrame[] = []
    for (const frame of layer.frames) {
      frames.push({ image: await canvasBlob(frame.canvas), width: frame.canvas.width, height: frame.canvas.height, delay: frame.delay, name: frame.name })
    }
    out.push({ ...layer, frames })
  }
  return out
}

async function put(value: unknown): Promise<void> {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('DATABASE_ABORT'))
      transaction.objectStore(STORE).put(value, KEY)
    })
  } finally {
    db.close()
  }
}

async function get(): Promise<unknown> {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('DATABASE_READ'))
    })
  } finally {
    db.close()
  }
}

export async function saveComposition(state: SavedComposition): Promise<void> {
  const layers = await storedLayers(state.layers)
  await withDeadline(put({ version: VERSION, layers, selectedId: state.selectedId, settings: state.settings, options: state.options }))
}

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

async function restoreFrame(value: unknown, budget: { left: number }): Promise<ComposerFrame> {
  const frame = obj(value)
  const width = num(frame?.width, 0, 0, MAX_FRAME_SIDE)
  const height = num(frame?.height, 0, 0, MAX_FRAME_SIDE)
  budget.left -= width * height
  if (!frame || !(frame.image instanceof Blob) || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > MAX_FRAME_PIXELS || budget.left < 0) {
    throw new Error('INVALID_SAVED_FRAME')
  }
  const bitmap = await createImageBitmap(frame.image)
  try {
    if (bitmap.width !== width || bitmap.height !== height) throw new Error('INVALID_SAVED_FRAME')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    return { canvas, delay: num(frame.delay, 100, 10, 60_000), name: typeof frame.name === 'string' ? frame.name.slice(0, 200) : '' }
  } finally {
    bitmap.close()
  }
}

const KINDS: LayerSourceKind[] = ['gif', 'sequence', 'sheet']
const ENDINGS: LayerEnding[] = ['loop', 'hold', 'hide']

async function restoreLayer(value: unknown, budget: { left: number }): Promise<ComposerLayer> {
  const layer = obj(value)
  const rawFrames = Array.isArray(layer?.frames) ? layer.frames : []
  if (!layer || !rawFrames.length || rawFrames.length > MAX_SOURCE_FRAMES) throw new Error('INVALID_SAVED_LAYER')
  const frames: ComposerFrame[] = []
  for (const frame of rawFrames) frames.push(await restoreFrame(frame, budget))
  return {
    id: typeof layer.id === 'string' ? layer.id.slice(0, 64) : crypto.randomUUID(),
    name: typeof layer.name === 'string' ? layer.name.slice(0, 200) : 'layer',
    kind: KINDS.includes(layer.kind as LayerSourceKind) ? (layer.kind as LayerSourceKind) : 'sequence',
    width: Math.max(1, ...frames.map(frame => frame.canvas.width)),
    height: Math.max(1, ...frames.map(frame => frame.canvas.height)),
    frames,
    x: num(layer.x, 0, -8192, 8192),
    y: num(layer.y, 0, -8192, 8192),
    scale: num(layer.scale, 1, 0.01, 10),
    rotation: num(layer.rotation, 0, -360, 360),
    opacity: num(layer.opacity, 1, 0, 1),
    speed: num(layer.speed, 100, 1, 1000),
    start: num(layer.start, 0, 0, 60_000),
    ending: ENDINGS.includes(layer.ending as LayerEnding) ? (layer.ending as LayerEnding) : 'loop',
    visible: layer.visible !== false,
  }
}

function restoreSettings(value: unknown, fallback: ComposerSettings): ComposerSettings {
  const s = obj(value)
  return {
    width: Math.round(num(s?.width, fallback.width, 1, MAX_FRAME_SIDE)),
    height: Math.round(num(s?.height, fallback.height, 1, MAX_FRAME_SIDE)),
    fps: Math.round(num(s?.fps, fallback.fps, 1, 50)),
    duration: num(s?.duration, fallback.duration, 20, 60_000),
    followLongest: typeof s?.followLongest === 'boolean' ? s.followLongest : fallback.followLongest,
    transparent: typeof s?.transparent === 'boolean' ? s.transparent : fallback.transparent,
    background: typeof s?.background === 'string' && /^#[0-9a-f]{6}$/i.test(s.background) ? s.background : fallback.background,
    loop: typeof s?.loop === 'boolean' ? s.loop : fallback.loop,
  }
}

function restoreOptions(value: unknown, fallback: ImportOptions): ImportOptions {
  const o = obj(value)
  return {
    kind: KINDS.includes(o?.kind as LayerSourceKind) ? (o?.kind as LayerSourceKind) : fallback.kind,
    fps: Math.round(num(o?.fps, fallback.fps, 1, 50)),
    cols: Math.round(num(o?.cols, fallback.cols, 1, 600)),
    rows: Math.round(num(o?.rows, fallback.rows, 1, 600)),
    count: Math.round(num(o?.count, fallback.count, 1, MAX_SOURCE_FRAMES)),
  }
}

/** The saved composition, or null when nothing was saved. Throws on unreadable or invalid data. */
export async function loadComposition(defaults: { settings: ComposerSettings; options: ImportOptions }): Promise<SavedComposition | null> {
  const saved = obj(await withDeadline(get()))
  if (!saved) return null
  if (saved.version !== VERSION || !Array.isArray(saved.layers) || saved.layers.length > MAX_LAYERS) throw new Error('UNSUPPORTED_SAVED_STATE')
  const budget = { left: MAX_TOTAL_PIXELS }
  const layers: ComposerLayer[] = []
  for (const layer of saved.layers) layers.push(await restoreLayer(layer, budget))
  return {
    layers,
    selectedId: typeof saved.selectedId === 'string' ? saved.selectedId : layers[0]?.id ?? '',
    settings: restoreSettings(saved.settings, defaults.settings),
    options: restoreOptions(saved.options, defaults.options),
  }
}
