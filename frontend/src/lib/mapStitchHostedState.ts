import type { PixelPoint } from './mapRegionPolygons'
import { CENTER_KEY, isRecord, type TileKey } from './mapStitchCore'
import { MAX_REGIONS_PER_TILE, clampPoint, freehandPolygon, isStitchRegionKind, rectPoints, type StitchRegionKind } from './mapStitchRegions'
import { derivedLayers } from './mapTileLayers'

/**
 * Reads the extra keys of Map Stitch 2 state files saved by frameronin.com into this editor's own state keys:
 * tileLayerUploads ({layer: {tile: image}}, plus the legacy tileTerrainUploads for the surface layer), drawShapes
 * (regions in tile-local pixels) and tileStackOrder (bottom-to-top tile keys). The layer names already match:
 * the hosted object layer is the cut-out object layer and its legacy mask layer is kept as the mask layer.
 * Keys written by this editor win over the hosted ones for the same tile.
 */

/** Same per-state tile cap as a local state (MAX_STATE_TILES plus the main image). */
const MAX_ENTRIES = 513
const MAX_SHAPES = MAX_ENTRIES * MAX_REGIONS_PER_TILE
const MAX_POLYGON_POINTS = 64
/** Points read per hosted shape; longer freehand strokes are cut before simplification. */
const MAX_SHAPE_POINTS = 4096

type TileBox = (key: TileKey) => { width: number; height: number } | null
interface SavedRegion { kind: StitchRegionKind; points: PixelPoint[] }

/** State keys in this editor's format, ready for the regular loaders and validators. */
export interface AdoptedStateKeys {
  tileLayers: Record<TileKey, unknown>
  tileRegions: Record<TileKey, unknown>
  tileOrder: Record<TileKey, unknown>
}

function boundedRecord(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) return {}
  if (Object.keys(value).length > MAX_ENTRIES) throw new Error(`拼接状态中的${what}超过 ${MAX_ENTRIES - 1} 块上限`)
  return value
}

/** {layer: {tile: image}} turned into {tile: {layer: image}}. */
function hostedLayers(state: Record<string, unknown>): Record<TileKey, Record<string, unknown>> {
  const uploads = isRecord(state.tileLayerUploads) ? state.tileLayerUploads : {}
  const terrain = boundedRecord(state.tileTerrainUploads, '地表图层')
  let out: Record<TileKey, Record<string, unknown>> = {}
  for (const layer of derivedLayers) {
    const own = boundedRecord(uploads[layer], `${layer} 图层`)
    const record = layer === 'surface' ? { ...terrain, ...own } : own
    for (const [key, saved] of Object.entries(record)) {
      if (saved) out = { ...out, [key]: { ...out[key], [layer]: saved } }
    }
  }
  return out
}

function mergeLayers(hosted: Record<TileKey, Record<string, unknown>>, local: unknown): Record<TileKey, unknown> {
  if (!isRecord(local)) return hosted
  const merged: Record<TileKey, unknown> = { ...hosted }
  for (const [key, layers] of Object.entries(local)) {
    if (isRecord(layers)) merged[key] = { ...hosted[key], ...layers }
  }
  return merged
}

function samplePoints(value: unknown): Array<[number, number]> {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_SHAPE_POINTS).flatMap(point => (isRecord(point) && typeof point.x === 'number' && typeof point.y === 'number'
    && Number.isFinite(point.x) && Number.isFinite(point.y) ? [[point.x, point.y] as [number, number]] : []))
}

function polygonPoints(samples: ReadonlyArray<[number, number]>, width: number, height: number): PixelPoint[] {
  if (samples.length > MAX_POLYGON_POINTS) return freehandPolygon(samples, width, height)
  const seen = new Set<string>()
  return samples.map(point => clampPoint(point, width, height)).filter(point => {
    const id = point.join(',')
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/** One hosted shape as a region of its tile, clamped to the tile; null when it cannot become one. */
function hostedShape(raw: unknown, box: TileBox): { key: TileKey; region: SavedRegion } | null {
  if (!isRecord(raw) || !isStitchRegionKind(raw.layer)) return null
  const key = typeof raw.tileKey === 'string' ? raw.tileKey : CENTER_KEY
  const size = box(key)
  if (!size) return null
  const samples = samplePoints(raw.points)
  let points: PixelPoint[] | null = null
  if (raw.mode === 'rectangle' && samples.length >= 2) points = rectPoints(samples[0], samples[1], size.width, size.height)
  else if (raw.mode === 'polygon' && samples.length >= 3) points = polygonPoints(samples, size.width, size.height)
  else if (raw.mode === 'free' && samples.length >= 3) points = freehandPolygon(samples, size.width, size.height)
  return points ? { key, region: { kind: raw.layer, points } } : null
}

/** drawShapes grouped by tile, at most MAX_REGIONS_PER_TILE each. Invalid polygons are dropped later by validation. */
function hostedRegions(value: unknown, box: TileBox): Record<TileKey, SavedRegion[]> {
  if (!Array.isArray(value)) return {}
  let out: Record<TileKey, SavedRegion[]> = {}
  for (const raw of value.slice(0, MAX_SHAPES)) {
    const shape = hostedShape(raw, box)
    const list = shape ? out[shape.key] ?? [] : []
    if (shape && list.length < MAX_REGIONS_PER_TILE) out = { ...out, [shape.key]: [...list, shape.region] }
  }
  return out
}

/**
 * Bottom-to-top keys turned into stacking ranks. Listed tiles get negative ranks so tiles missing from the list
 * (rank 0) stay on top, as the hosted editor appends them.
 */
function hostedOrder(value: unknown): Record<TileKey, number> {
  if (!Array.isArray(value)) return {}
  const keys = [...new Set(value.filter((key): key is string => typeof key === 'string'))].slice(0, MAX_ENTRIES)
  return Object.fromEntries(keys.map((key, index) => [key, index - keys.length]))
}

function mergeKeyed(hosted: Record<TileKey, unknown>, local: unknown): Record<TileKey, unknown> {
  return isRecord(local) ? { ...hosted, ...local } : hosted
}

/** Layers, regions and stacking order of a saved state, including the hosted Map Stitch 2 keys. */
export function adoptHostedStateKeys(state: Record<string, unknown>, box: TileBox): AdoptedStateKeys {
  return {
    tileLayers: mergeLayers(hostedLayers(state), state.tileLayers),
    tileRegions: mergeKeyed(hostedRegions(state.drawShapes ?? state.drawingShapes, box), state.tileRegions),
    tileOrder: mergeKeyed(hostedOrder(state.tileStackOrder), state.tileOrder),
  }
}
