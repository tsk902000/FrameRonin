import type JSZip from 'jszip'
import { MapArchiveReader } from './mapRegionArchive'
import {
  CENTER_KEY,
  CENTER_TILE,
  MAX_FEATHER,
  isRecord,
  loadBoundedImageFile,
  numberOr,
  safeFilename,
  tileKey,
  type Feather,
  type LoadedImage,
  type Tile,
  type TileKey,
} from './mapStitchCore'
import { adoptHostedStateKeys } from './mapStitchHostedState'
import { normalizeTileRegions, scaleRegions, type TileRegions } from './mapStitchRegions'
import { derivedLayers, type DerivedLayer, type TileLayerImages } from './mapTileLayers'
import { readMapView, type MapView } from './mapView'

export const STATE_ARCHIVE_VERSION = 3
export const STATE_MANIFEST_NAME = 'map_stitch_state.json'
/** Expanded bytes read from one state archive, and from any single image in it. */
export const STATE_ARCHIVE_BUDGET = 1024 * 1024 * 1024
const STATE_ENTRY_LIMIT = 128 * 1024 * 1024
/** Tiles (and so uploads or layer sets) accepted from one saved state. */
export const MAX_STATE_TILES = 512

export interface SavedImageState {
  fileName?: string
  type?: string
  size?: number
  width?: number
  height?: number
  path?: string
  dataUrl?: string
}

/** Tile content of a Map Stitch project: images, layers, regions and per-tile display settings. */
export interface StitchSnapshot {
  view: MapView
  source: LoadedImage
  tiles: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  layers: TileLayerImages
  feathers: Partial<Record<TileKey, Feather>>
  regions: TileRegions
  order: Partial<Record<TileKey, number>>
  hidden: Partial<Record<TileKey, boolean>>
  replacePixel: Partial<Record<TileKey, boolean>>
}

export type StitchContent = Omit<StitchSnapshot, 'view' | 'source'>

function dataUrlToFile(dataUrl: string, fileName: string, fallbackType = 'image/png'): File {
  const [meta = '', payload = ''] = dataUrl.split(',', 2)
  if (!payload) throw new Error('拼接状态中的图片数据不完整')
  const mime = meta.match(/^data:([^;,]+)/)?.[1] || fallbackType
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new File([bytes], fileName, { type: mime })
}

function fileExtensionFor(file: File): string {
  const fromName = file.name.match(/\.[a-z0-9]+$/i)?.[0]?.toLowerCase()
  if (fromName && ['.png', '.jpg', '.jpeg', '.webp'].includes(fromName)) return fromName
  if (file.type === 'image/jpeg') return '.jpg'
  if (file.type === 'image/webp') return '.webp'
  return '.png'
}

function uniqueArchiveImagePath(used: Set<string>, baseName: string, file: File): string {
  const ext = fileExtensionFor(file)
  const safeBase = safeFilename(baseName.replace(/\.[^.]+$/, ''))
  let index = 0
  let name = `${safeBase}${ext}`
  while (used.has(`images/${name}`)) {
    index += 1
    name = `${safeBase}_${index}${ext}`
  }
  const path = `images/${name}`
  used.add(path)
  return path
}

interface ImageArchive { zip?: JSZip; reader: MapArchiveReader }

async function savedImageStateToFile(image: unknown, fallbackName: string, archive: ImageArchive): Promise<File> {
  const { zip } = archive
  if (!isRecord(image)) throw new Error('拼接状态缺少图片数据')
  const fileName = typeof image.fileName === 'string' ? image.fileName : fallbackName
  const type = typeof image.type === 'string' ? image.type : ''
  if (typeof image.dataUrl === 'string') return dataUrlToFile(image.dataUrl, fileName, type || 'image/png')
  if (typeof image.path !== 'string' || !zip) throw new Error('拼接状态中的图片引用无效')
  const entry = zip.file(image.path)
  if (!entry) throw new Error(`拼接状态缺少图片文件：${image.path}`)
  const blob = await archive.reader.read(entry, STATE_ENTRY_LIMIT)
  return new File([blob], fileName || image.path.split('/').pop() || fallbackName, { type: type || blob.type || 'image/png' })
}

export function booleanRecord(value: unknown): Partial<Record<TileKey, boolean>> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([, item]) => typeof item === 'boolean')) as Partial<Record<TileKey, boolean>>
}

function numberRecord(value: unknown, min: number, max: number): Partial<Record<TileKey, number>> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) =>
    typeof item === 'number' && Number.isInteger(item) && item >= min && item <= max ? [[key, item] as const] : []))
}

export function normalizeTilesState(value: unknown): Record<TileKey, Tile> {
  if (!isRecord(value)) throw new Error('拼接状态缺少地图块数据')
  const entries = Object.entries(value).flatMap(([key, raw]) => {
    if (!isRecord(raw)) return []
    const tile = { x: numberOr(raw.x, Number.NaN), y: numberOr(raw.y, Number.NaN), w: numberOr(raw.w, Number.NaN), h: numberOr(raw.h, Number.NaN) }
    return Number.isFinite(tile.x) && Number.isFinite(tile.y) && tile.w > 0 && tile.h > 0 ? [[key, tile] as const] : []
  })
  if (entries.length === 0 && Object.keys(value).length > 0) throw new Error('拼接状态中的地图块数据无效')
  return Object.fromEntries(entries) as Record<TileKey, Tile>
}

export function normalizeFeather(raw: unknown): Feather {
  const value = isRecord(raw) ? raw : {}
  const clamp = (n: unknown) => Math.max(0, Math.min(MAX_FEATHER, numberOr(n, 0)))
  return { top: clamp(value.top), right: clamp(value.right), bottom: clamp(value.bottom), left: clamp(value.left) }
}

export function normalizeFeathersState(value: unknown): Partial<Record<TileKey, Feather>> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([key, raw]) => (isRecord(raw) ? [[key, normalizeFeather(raw)] as const] : [])))
}

export function tilePixelBox(tile: Tile, source: { width: number; height: number }): { width: number; height: number } {
  return { width: Math.max(1, Math.round(tile.w * source.width)), height: Math.max(1, Math.round(tile.h * source.height)) }
}

export function regionBoxResolver(tiles: Record<TileKey, Tile>, source: { width: number; height: number }) {
  return (key: TileKey): { width: number; height: number } | null => {
    const tile = key === CENTER_KEY ? CENTER_TILE : tiles[key]
    return tile ? tilePixelBox(tile, source) : null
  }
}

/** Revoke every object URL held by a snapshot's images. */
export function revokeSnapshotImages(snapshot: Pick<StitchSnapshot, 'uploads' | 'layers'> & { source?: LoadedImage | null }): void {
  const urls = new Set<string>()
  if (snapshot.source) urls.add(snapshot.source.url)
  Object.values(snapshot.uploads).forEach(item => item && urls.add(item.url))
  Object.values(snapshot.layers).forEach(layers => Object.values(layers ?? {}).forEach(item => item && urls.add(item.url)))
  urls.forEach(url => URL.revokeObjectURL(url))
}

function boundedEntries(record: Record<string, unknown>, what: string): Array<[string, unknown]> {
  const entries = Object.entries(record)
  if (entries.length > MAX_STATE_TILES + 1) throw new Error(`拼接状态中的${what}超过 ${MAX_STATE_TILES} 块上限`)
  return entries
}

async function loadSavedImages(record: unknown, prefix: string, archive: ImageArchive, loaded: LoadedImage[]): Promise<Partial<Record<TileKey, LoadedImage>>> {
  if (!isRecord(record)) return {}
  const out: Partial<Record<TileKey, LoadedImage>> = {}
  for (const [key, saved] of boundedEntries(record, '图片')) {
    const image = await loadBoundedImageFile(await savedImageStateToFile(saved, `${prefix}_${key.replace(',', '_')}.png`, archive))
    loaded.push(image)
    out[key] = image
  }
  return out
}

async function loadSavedLayers(record: unknown, archive: ImageArchive, loaded: LoadedImage[]): Promise<TileLayerImages> {
  if (!isRecord(record)) return {}
  const out: TileLayerImages = {}
  for (const [key, layers] of boundedEntries(record, '图层')) {
    if (!isRecord(layers)) continue
    const tileLayers: Partial<Record<DerivedLayer, LoadedImage>> = {}
    for (const layer of derivedLayers) {
      if (layers[layer] === undefined) continue
      const image = await loadBoundedImageFile(await savedImageStateToFile(layers[layer], `${layer}_${key.replace(',', '_')}.png`, archive))
      loaded.push(image)
      tileLayers[layer] = image
    }
    out[key] = tileLayers
  }
  return out
}

/**
 * Validate a saved state and decode its images. Images are read through a shared byte budget and checked against
 * the pixel limit before decoding. Throws (after releasing any decoded image) when the state is invalid.
 */
export async function loadStitchSnapshot(state: unknown, zip?: JSZip): Promise<StitchSnapshot> {
  if (!isRecord(state) || ![1, 2, STATE_ARCHIVE_VERSION].includes(Number(state.version)) || !state.source) {
    throw new Error('不是有效的拼接状态文件')
  }
  const archive: ImageArchive = { zip, reader: new MapArchiveReader(STATE_ARCHIVE_BUDGET) }
  const loaded: LoadedImage[] = []
  try {
    if (isRecord(state.tiles) && Object.keys(state.tiles).length > MAX_STATE_TILES) throw new Error(`拼接状态超过 ${MAX_STATE_TILES} 块上限`)
    const source = await loadBoundedImageFile(await savedImageStateToFile(state.source, 'map_tile.png', archive))
    loaded.push(source)
    const tiles = normalizeTilesState(state.tiles)
    // Hosted Map Stitch 2 states keep layers, regions and stacking order under their own keys.
    const adopted = adoptHostedStateKeys(state, regionBoxResolver(tiles, source))
    const uploads = await loadSavedImages(state.tileUploads, 'tile', archive, loaded)
    const layers = await loadSavedLayers(adopted.tileLayers, archive, loaded)
    return {
      view: readMapView(state.view),
      source,
      tiles,
      uploads,
      layers,
      feathers: normalizeFeathersState(state.tileFeathers),
      regions: normalizeTileRegions(adopted.tileRegions, regionBoxResolver(tiles, source)),
      order: numberRecord(adopted.tileOrder, -999, 999),
      hidden: booleanRecord(state.hiddenPreviewTiles),
      replacePixel: booleanRecord(state.replacePixelTiles),
    }
  } catch (error) {
    loaded.forEach(image => URL.revokeObjectURL(image.url))
    throw error
  }
}

/** Store a snapshot's images in the archive and return its serialisable content. */
export function archiveSnapshot(imageFolder: JSZip, snapshot: StitchSnapshot): Record<string, unknown> {
  const used = new Set<string>()
  const add = (image: LoadedImage, baseName: string): SavedImageState => {
    const path = uniqueArchiveImagePath(used, baseName, image.file)
    imageFolder.file(path.replace(/^images\//, ''), image.file)
    return { fileName: image.file.name, type: image.file.type, size: image.file.size, width: image.width, height: image.height, path }
  }
  const uploads = Object.entries(snapshot.uploads).flatMap(([key, upload]) =>
    upload ? [[key, add(upload, `tile_${key.replace(',', '_')}_${upload.file.name}`)] as const] : [])
  const layers = Object.entries(snapshot.layers).map(([key, tileLayers]) => [key, Object.fromEntries(
    derivedLayers.flatMap(layer => {
      const image = tileLayers?.[layer]
      return image ? [[layer, add(image, `${layer}_${key.replace(',', '_')}`)] as const] : []
    }),
  )] as const)
  return {
    version: STATE_ARCHIVE_VERSION,
    view: snapshot.view,
    format: 'pixelwork-map-stitch-state',
    source: add(snapshot.source, `source_${snapshot.source.file.name}`),
    tiles: snapshot.tiles,
    tileUploads: Object.fromEntries(uploads),
    tileLayers: Object.fromEntries(layers),
    tileFeathers: snapshot.feathers,
    tileRegions: snapshot.regions,
    tileOrder: snapshot.order,
    hiddenPreviewTiles: snapshot.hidden,
    replacePixelTiles: snapshot.replacePixel,
  }
}

function completedKeys(uploads: Partial<Record<TileKey, LoadedImage>>): Set<TileKey> {
  return new Set([CENTER_KEY, ...Object.keys(uploads).filter(key => uploads[key])])
}

/** Top-left completed tile of an incoming snapshot: smallest y, then smallest x. */
export function topLeftTile(snapshot: Pick<StitchSnapshot, 'tiles' | 'uploads'>): Tile {
  const filled = [CENTER_TILE, ...Object.entries(snapshot.tiles).filter(([key]) => snapshot.uploads[key]).map(([, tile]) => tile)]
  return filled.reduce((best, tile) => (tile.y < best.y - 1e-6 || (Math.abs(tile.y - best.y) <= 1e-6 && tile.x < best.x) ? tile : best))
}

interface MovedTile { from: TileKey; to: TileKey; tile: Tile }

function movedTiles(incoming: StitchSnapshot, dx: number, dy: number): MovedTile[] {
  const entries: Array<[TileKey, Tile]> = [[CENTER_KEY, CENTER_TILE], ...Object.entries(incoming.tiles)]
  return entries.map(([from, tile]) => {
    const moved = { ...tile, x: tile.x + dx, y: tile.y + dy }
    return { from, to: tileKey(moved.x, moved.y), tile: moved }
  })
}

function mergeKeyed<T>(base: Partial<Record<TileKey, T>>, incoming: Partial<Record<TileKey, T>>, moves: readonly MovedTile[]): Partial<Record<TileKey, T>> {
  const out = { ...base }
  for (const move of moves) {
    if (incoming[move.from] !== undefined) out[move.to] = incoming[move.from]
    else delete out[move.to]
  }
  return out
}

function scaledIncomingRegions(incoming: StitchSnapshot, target: { width: number; height: number }): TileRegions {
  const ratio = target.width / incoming.source.width
  if (Math.abs(ratio - 1) < 1e-6) return incoming.regions
  return Object.fromEntries(Object.entries(incoming.regions).map(([key, regions]) => {
    const tile = key === CENTER_KEY ? CENTER_TILE : incoming.tiles[key]
    if (!tile) return [key, []]
    const box = tilePixelBox(tile, target)
    return [key, scaleRegions(regions ?? [], ratio, box.width, box.height)]
  }))
}

/**
 * Merge an incoming snapshot so its top-left completed tile lands on the anchor tile.
 * The incoming main image becomes an ordinary tile. Throws when a filled tile would be overwritten.
 */
export function appendSnapshot(current: StitchContent, currentSource: { width: number; height: number }, incoming: StitchSnapshot, anchor: Tile): StitchContent & { added: number } {
  const origin = topLeftTile(incoming)
  const moves = movedTiles(incoming, anchor.x - origin.x, anchor.y - origin.y)
  const filled = completedKeys(current.uploads)
  const incomingFilled = completedKeys(incoming.uploads)
  const filledMoves = moves.filter(move => incomingFilled.has(move.from))
  for (const move of moves) {
    const existing = move.to === CENTER_KEY ? CENTER_TILE : current.tiles[move.to]
    const sizeClash = existing && (Math.abs(existing.w - move.tile.w) > 1e-4 || Math.abs(existing.h - move.tile.h) > 1e-4)
    if ((incomingFilled.has(move.from) && filled.has(move.to)) || sizeClash) throw new Error(`附加位置 ${move.to} 已有图片或尺寸不同的图块`)
  }
  const tiles = { ...current.tiles }
  for (const move of moves) {
    if (move.to !== CENTER_KEY && (!tiles[move.to] || incomingFilled.has(move.from))) tiles[move.to] = move.tile
  }
  const uploadsIn: Partial<Record<TileKey, LoadedImage>> = { ...incoming.uploads, [CENTER_KEY]: incoming.source }
  return {
    tiles,
    uploads: mergeKeyed(current.uploads, uploadsIn, filledMoves),
    layers: mergeKeyed(current.layers, incoming.layers, filledMoves),
    feathers: mergeKeyed(current.feathers, incoming.feathers, filledMoves),
    regions: mergeKeyed(current.regions, scaledIncomingRegions(incoming, currentSource), filledMoves),
    order: mergeKeyed(current.order, incoming.order, filledMoves),
    hidden: mergeKeyed(current.hidden, incoming.hidden, filledMoves),
    replacePixel: mergeKeyed(current.replacePixel, incoming.replacePixel, filledMoves),
    added: filledMoves.length,
  }
}
