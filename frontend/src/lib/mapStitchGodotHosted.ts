import { validatePolygonPoints, type PixelPoint } from './mapRegionPolygons'
import { CENTER_KEY, CENTER_TILE, DEFAULT_FEATHER, isRecord, numberOr, tileKey, type Feather, type LoadedImage, type Tile, type TileKey } from './mapStitchCore'
import {
  GodotImageLoader, GodotImagesMissingError, MAX_GODOT_TILES, directoryOf, normalizeGodotPath, resolveGodotFile,
  type GodotSourceFile, type GodotSourceSet, type RestoredGodotStitch,
} from './mapStitchGodotFiles'
import { MAX_REGIONS_PER_TILE, clampPoint, freehandPolygon, isStitchRegionKind, rectPoints, type StitchRegion, type TileRegions } from './mapStitchRegions'
import { normalizeFeather, tilePixelBox } from './mapStitchState'
import { isDerivedLayer, isStitchLayer, type DerivedLayer, type StitchLayer, type TileLayerImages } from './mapTileLayers'
import { readMapView } from './mapView'

/**
 * Reader for Godot exports of the hosted Map Stitch 2 module (`<name>_godot.json`, version 3, format "godot").
 * Hosted layers map onto the local stack by id (overall, surface, object, mask, black, white; the hosted "mask" is a
 * legacy mask image and stays read-only), annotation shapes become tile regions and the stack order becomes ranks.
 */

const MAX_SHAPE_POINTS = 4096
const MAX_POLYGON_POINTS = 64
const MAX_LAYER_ENTRIES = MAX_GODOT_TILES * 6

export function isHostedGodotManifest(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && (value.format === 'godot' || (typeof value.resource_root === 'string' && (Array.isArray(value.layers) || Array.isArray(value.tiles))))
}

interface HostedTile { key: TileKey; rawKey: string; layer: StitchLayer; tile: Tile; image: string; feather: unknown }

function readHostedTile(raw: unknown, layer: StitchLayer): HostedTile | null {
  if (!isRecord(raw) || !isRecord(raw.tile) || typeof raw.image !== 'string') return null
  const tile = { x: numberOr(raw.tile.x, Number.NaN), y: numberOr(raw.tile.y, Number.NaN), w: numberOr(raw.tile.w, Number.NaN), h: numberOr(raw.tile.h, Number.NaN) }
  if (![tile.x, tile.y].every(Number.isFinite) || !(tile.w > 0) || !(tile.h > 0)) return null
  const key = tileKey(tile.x, tile.y)
  return { key, rawKey: typeof raw.key === 'string' ? raw.key : key, layer, tile, image: raw.image, feather: raw.feather }
}

/** Every (layer, tile) image in the manifest: from layers[].tiles[], or the flat tiles[] list with a layer field. */
export function hostedTileEntries(manifest: Record<string, unknown>): HostedTile[] {
  const out: HostedTile[] = []
  const push = (raw: unknown, layer: unknown) => {
    const entry = isStitchLayer(layer) ? readHostedTile(raw, layer) : null
    if (entry) out.push(entry)
    if (out.length > MAX_LAYER_ENTRIES) throw new Error(`Godot manifest 超过 ${MAX_GODOT_TILES} 块上限`)
  }
  for (const group of Array.isArray(manifest.layers) ? manifest.layers : []) {
    if (isRecord(group) && Array.isArray(group.tiles)) group.tiles.forEach(raw => push(raw, group.id))
  }
  if (!out.length && Array.isArray(manifest.tiles)) manifest.tiles.forEach(raw => push(raw, isRecord(raw) ? raw.layer : null))
  if (new Set(out.map(entry => entry.key)).size > MAX_GODOT_TILES) throw new Error(`Godot manifest 超过 ${MAX_GODOT_TILES} 块上限`)
  return out
}

function resolveEntries(set: GodotSourceSet, entries: readonly HostedTile[], bases: readonly string[], manifestPath: string): Map<HostedTile, GodotSourceFile> {
  const files = new Map<HostedTile, GodotSourceFile>()
  const missing: string[] = []
  for (const entry of entries) {
    if (!normalizeGodotPath(entry.image)) throw new Error(`Godot manifest 中的图片路径无效：${entry.image}`)
    const file = resolveGodotFile(set, entry.image, bases)
    if (file) files.set(entry, file)
    else missing.push(entry.image)
  }
  if (missing.length) throw new GodotImagesMissingError(manifestPath, [...new Set(missing)])
  return files
}

/** Ranks from the hosted stack order: listed keys first in their order, then the rest in tile order. */
export function stackOrderRanks(raw: unknown, keys: readonly TileKey[], keyFor: (raw: string) => TileKey | null): Partial<Record<TileKey, number>> {
  const known = new Set(keys)
  const ordered: TileKey[] = []
  for (const item of Array.isArray(raw) ? raw : []) {
    const key = typeof item === 'string' ? keyFor(item) : null
    if (key && known.has(key) && !ordered.includes(key)) ordered.push(key)
  }
  for (const key of keys) if (!ordered.includes(key)) ordered.push(key)
  return Object.fromEntries(ordered.map((key, index) => [key, Math.min(999, index)]))
}

function coordinate(point: unknown, axis: 0 | 1): number {
  if (isRecord(point)) return numberOr(axis === 0 ? point.x : point.y, Number.NaN)
  return Array.isArray(point) ? numberOr(point[axis], Number.NaN) : Number.NaN
}

function shapePoints(raw: unknown): Array<[number, number]> {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MAX_SHAPE_POINTS).flatMap(point => {
    const x = coordinate(point, 0), y = coordinate(point, 1)
    return Number.isFinite(x) && Number.isFinite(y) ? [[x, y] as [number, number]] : []
  })
}

function rectangleCorners(shape: Record<string, unknown>, points: ReadonlyArray<[number, number]>): [[number, number], [number, number]] | null {
  const bounds = isRecord(shape.local_bounds) ? shape.local_bounds : isRecord(shape.localBounds) ? shape.localBounds : null
  if (bounds) {
    const x = numberOr(bounds.x, Number.NaN), y = numberOr(bounds.y, Number.NaN), w = numberOr(bounds.width, Number.NaN), h = numberOr(bounds.height, Number.NaN)
    if ([x, y, w, h].every(Number.isFinite)) return [[x, y], [x + w, y + h]]
  }
  if (points.length < 2) return null
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
}

function dedupe(points: readonly PixelPoint[]): PixelPoint[] {
  const seen = new Set<string>()
  return points.filter(point => {
    const key = point.join(',')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** One hosted annotation shape as a local region, clamped to the tile box; null when it is not a usable polygon. */
export function hostedShapeRegion(shape: Record<string, unknown>, groupId: unknown, box: { width: number; height: number }): StitchRegion | null {
  const kind = shape.layer ?? groupId
  const mode = shape.mode
  if (!isStitchRegionKind(kind) || (mode !== 'rectangle' && mode !== 'polygon' && mode !== 'free')) return null
  const raw = shapePoints(shape.local_points ?? shape.localPoints)
  let points: PixelPoint[]
  if (mode === 'rectangle') {
    const corners = rectangleCorners(shape, raw)
    if (!corners) return null
    points = rectPoints(corners[0], corners[1], box.width, box.height)
  } else if (mode === 'free' || raw.length > MAX_POLYGON_POINTS) {
    points = freehandPolygon(raw, box.width, box.height)
  } else {
    points = dedupe(raw.map(point => clampPoint(point, box.width, box.height)))
  }
  try {
    return { kind, points: validatePolygonPoints(points, box.width, box.height) }
  } catch {
    return null
  }
}

function keyResolver(entries: readonly HostedTile[]): (raw: string) => TileKey | null {
  const byRaw = new Map(entries.map(entry => [entry.rawKey, entry.key]))
  return raw => {
    const known = byRaw.get(raw)
    if (known) return known
    const parts = raw.split(',').map(Number)
    return parts.length === 2 && parts.every(Number.isFinite) ? tileKey(parts[0], parts[1]) : null
  }
}

type BoxOf = (key: TileKey) => { width: number; height: number } | null

function hostedRegions(manifest: Record<string, unknown>, keyFor: (raw: string) => TileKey | null, boxOf: BoxOf): TileRegions {
  const out: TileRegions = {}
  const annotations = isRecord(manifest.annotations) ? manifest.annotations : null
  for (const group of Array.isArray(annotations?.layers) ? annotations.layers : []) {
    if (!isRecord(group) || !Array.isArray(group.shapes)) continue
    for (const shape of group.shapes) {
      if (!isRecord(shape)) continue
      const rawKey = typeof shape.tile_key === 'string' ? shape.tile_key : typeof shape.tileKey === 'string' ? shape.tileKey : CENTER_KEY
      const key = keyFor(rawKey)
      const box = key ? boxOf(key) : null
      if (!key || !box || (out[key]?.length ?? 0) >= MAX_REGIONS_PER_TILE) continue
      const region = hostedShapeRegion(shape, group.id, box)
      if (region) out[key] = [...(out[key] ?? []), region]
    }
  }
  return out
}

interface HostedContent {
  source: LoadedImage
  tiles: Record<TileKey, Tile>
  uploads: Partial<Record<TileKey, LoadedImage>>
  layers: TileLayerImages
  feathers: Partial<Record<TileKey, Feather>>
}

function assemble(entries: readonly HostedTile[], images: ReadonlyMap<HostedTile, LoadedImage>, baked: boolean): HostedContent {
  const centre = entries.find(entry => entry.key === CENTER_KEY && entry.layer === 'overall') ?? entries.find(entry => entry.key === CENTER_KEY)
  if (!centre) throw new Error('Godot manifest 中没有找到主图块，无法还原地图拼接')
  const content: HostedContent = { source: images.get(centre)!, tiles: {}, uploads: {}, layers: {}, feathers: {} }
  for (const entry of entries) {
    const image = images.get(entry)!
    if (entry.key !== CENTER_KEY && !content.tiles[entry.key]) content.tiles[entry.key] = entry.tile
    if (entry.layer === 'overall') {
      if (entry.key !== CENTER_KEY) content.uploads[entry.key] = image
      content.feathers[entry.key] = baked ? DEFAULT_FEATHER : normalizeFeather(entry.feather)
    } else if (isDerivedLayer(entry.layer)) {
      const layer: DerivedLayer = entry.layer
      content.layers[entry.key] = { ...content.layers[entry.key], [layer]: image }
    }
  }
  return content
}

async function loadImages(files: ReadonlyMap<HostedTile, GodotSourceFile>, loader: GodotImageLoader): Promise<Map<HostedTile, LoadedImage>> {
  const images = new Map<HostedTile, LoadedImage>()
  for (const [entry, file] of files) images.set(entry, await loader.load(file))
  return images
}

/** Rebuild an editable project from a hosted Map Stitch 2 Godot export (ZIP or manifest plus images). */
export async function readHostedGodot(set: GodotSourceSet, manifestFile: GodotSourceFile, manifest: Record<string, unknown>): Promise<RestoredGodotStitch> {
  const entries = hostedTileEntries(manifest)
  if (!entries.length) throw new Error('Godot manifest 中没有可读取的地图图层')
  const root = typeof manifest.resource_root === 'string' ? normalizeGodotPath(manifest.resource_root) : null
  const files = resolveEntries(set, entries, [...new Set([directoryOf(manifestFile.path), root ?? ''])], manifestFile.path)
  const loader = new GodotImageLoader()
  try {
    const content = assemble(entries, await loadImages(files, loader), manifest.image_effects_baked === true)
    const keys = [CENTER_KEY, ...Object.keys(content.tiles)]
    const keyFor = keyResolver(entries)
    const boxOf: BoxOf = key => {
      const tile = key === CENTER_KEY ? CENTER_TILE : content.tiles[key]
      return tile ? tilePixelBox(tile, content.source) : null
    }
    const overlap = isRecord(manifest.overlap) ? manifest.overlap : {}
    const percent = (value: unknown) => Math.max(0, Math.min(50, numberOr(value, 15)))
    return {
      snapshot: {
        view: readMapView(manifest.view), ...content,
        regions: hostedRegions(manifest, keyFor, boxOf),
        order: stackOrderRanks(manifest.tile_stack_order, keys, keyFor),
        hidden: {}, replacePixel: {},
      },
      overlap: { horizontal: percent(overlap.horizontal_percent), vertical: percent(overlap.vertical_percent) },
      expandSplit: 4,
    }
  } catch (error) {
    loader.revokeAll()
    throw error
  }
}
