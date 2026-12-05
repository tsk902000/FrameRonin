import JSZip from 'jszip'
import { MapArchiveReader } from './mapRegionArchive'
import { CENTER_KEY, DEFAULT_FEATHER, isRecord, loadBoundedImageFile, numberOr, type ExpandSplit, type Feather, type LoadedImage, type Tile, type TileKey } from './mapStitchCore'
import { GODOT_MANIFEST_FORMAT, GODOT_MANIFEST_NAME } from './mapStitchGodot'
import { validateStitchRegion, type StitchRegion } from './mapStitchRegions'
import { normalizeFeather, type StitchSnapshot } from './mapStitchState'
import { derivedLayers, type DerivedLayer } from './mapTileLayers'
import { readMapView } from './mapView'

const ARCHIVE_BUDGET = 768 * 1024 * 1024
const ENTRY_LIMIT = 96 * 1024 * 1024
const MAX_TILES = 512
const IMAGE_PATH = /^(?:images|regions)\/[\w.,-]+\.png$/

export interface RestoredGodotStitch {
  snapshot: StitchSnapshot
  overlap: { horizontal: number; vertical: number }
  expandSplit: ExpandSplit
}

interface ArchiveContext { zip: JSZip; prefix: string; reader: MapArchiveReader; loaded: LoadedImage[] }

async function readImage(ctx: ArchiveContext, path: unknown): Promise<LoadedImage> {
  if (typeof path !== 'string' || !IMAGE_PATH.test(path)) throw new Error('Godot manifest 中的图片路径无效')
  const entry = ctx.zip.file(ctx.prefix + path)
  if (!entry) throw new Error(`Godot manifest 引用的图片不存在：${path}`)
  const blob = await ctx.reader.read(entry, ENTRY_LIMIT)
  const image = await loadBoundedImageFile(new File([blob], path.split('/').pop() ?? 'tile.png', { type: 'image/png' }))
  ctx.loaded.push(image)
  return image
}

function readTile(raw: unknown): Tile {
  if (!isRecord(raw)) throw new Error('Godot manifest 中的地图块数据无效')
  const tile = { x: numberOr(raw.x, Number.NaN), y: numberOr(raw.y, Number.NaN), w: numberOr(raw.w, Number.NaN), h: numberOr(raw.h, Number.NaN) }
  if (![tile.x, tile.y].every(Number.isFinite) || !(tile.w > 0) || !(tile.h > 0)) throw new Error('Godot manifest 中的地图块数据无效')
  return tile
}

function readRegions(raw: unknown, width: number, height: number): StitchRegion[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 64).flatMap(item => {
    try {
      return [validateStitchRegion(item, width, height)]
    } catch {
      return []
    }
  })
}

async function locateManifest(file: File): Promise<{ ctx: Omit<ArchiveContext, 'loaded'>; manifest: Record<string, unknown> }> {
  if (/\.json$/i.test(file.name) || file.type === 'application/json') {
    throw new Error('单独的 Godot manifest 不含图片，请选择导出的 Godot ZIP')
  }
  if (file.size > ARCHIVE_BUDGET) throw new Error('Godot ZIP 过大')
  const zip = await JSZip.loadAsync(file)
  const entry = zip.file(/(^|\/)map_stitch_godot\.json$/)[0]
  if (!entry) throw new Error('Godot 项目中没有找到地图拼接 manifest')
  const reader = new MapArchiveReader(ARCHIVE_BUDGET)
  const manifest: unknown = JSON.parse(await (await reader.read(entry, 4 * 1024 * 1024)).text())
  if (!isRecord(manifest) || manifest.version !== 1 || !Array.isArray(manifest.tiles) || !manifest.tiles.length || manifest.tiles.length > MAX_TILES) {
    throw new Error('Godot manifest 无效')
  }
  return { ctx: { zip, reader, prefix: entry.name.slice(0, entry.name.length - GODOT_MANIFEST_NAME.length) }, manifest }
}

interface ParsedTile { key: TileKey; tile: Tile; overall: LoadedImage; layers: Partial<Record<DerivedLayer, LoadedImage>>; feather: Feather; regions: StitchRegion[]; order: number }

async function readTileEntry(raw: unknown, modern: boolean, ctx: ArchiveContext): Promise<ParsedTile> {
  if (!isRecord(raw) || typeof raw.key !== 'string') throw new Error('Godot manifest 中的地图块数据无效')
  const overall = await readImage(ctx, modern && typeof raw.raw === 'string' ? raw.raw : raw.image)
  const layers: Partial<Record<DerivedLayer, LoadedImage>> = {}
  if (modern && isRecord(raw.layers)) {
    for (const layer of derivedLayers) {
      if (raw.layers[layer] !== undefined) layers[layer] = await readImage(ctx, raw.layers[layer])
    }
  }
  return {
    key: raw.key,
    tile: raw.key === CENTER_KEY ? { x: 0, y: 0, w: 1, h: 1 } : readTile(raw.tile),
    overall,
    layers,
    // Earlier and lean exports baked feathering into the image, so it must not be applied twice.
    feather: modern && raw.baked !== true ? normalizeFeather(raw.feather) : DEFAULT_FEATHER,
    regions: modern ? readRegions(raw.regions, overall.width, overall.height) : [],
    order: typeof raw.order === 'number' && Number.isInteger(raw.order) ? Math.max(-999, Math.min(999, raw.order)) : 0,
  }
}

function keyedValues<T>(parsed: readonly ParsedTile[], pick: (tile: ParsedTile) => T | undefined): Partial<Record<TileKey, T>> {
  return Object.fromEntries(parsed.flatMap(tile => {
    const value = pick(tile)
    return value === undefined ? [] : [[tile.key, value] as const]
  }))
}

function toSnapshot(manifest: Record<string, unknown>, parsed: readonly ParsedTile[]): StitchSnapshot {
  const center = parsed.find(tile => tile.key === CENTER_KEY)
  if (!center) throw new Error('Godot manifest 中没有找到主图块，无法还原地图拼接')
  const others = parsed.filter(tile => tile !== center)
  return {
    view: readMapView(manifest.view),
    source: center.overall,
    tiles: Object.fromEntries(others.map(tile => [tile.key, tile.tile])),
    uploads: Object.fromEntries(others.map(tile => [tile.key, tile.overall])),
    layers: keyedValues(parsed, tile => (Object.keys(tile.layers).length ? tile.layers : undefined)),
    feathers: keyedValues(parsed, tile => tile.feather),
    regions: keyedValues(parsed, tile => (tile.regions.length ? tile.regions : undefined)),
    order: keyedValues(parsed, tile => (tile.order ? tile.order : undefined)),
    hidden: {},
    replacePixel: {},
  }
}

/** Rebuild an editable Map Stitch project from a FrameRonin Godot ZIP. */
export async function readGodotStitch(file: File): Promise<RestoredGodotStitch> {
  const { ctx, manifest } = await locateManifest(file)
  const modern = manifest.format === GODOT_MANIFEST_FORMAT
  const loaded: LoadedImage[] = []
  try {
    const parsed: ParsedTile[] = []
    for (const raw of manifest.tiles as unknown[]) parsed.push(await readTileEntry(raw, modern, { ...ctx, loaded }))
    const overlap = isRecord(manifest.overlap) ? manifest.overlap : {}
    const split = manifest.expand_split
    return {
      snapshot: toSnapshot(manifest, parsed),
      overlap: {
        horizontal: Math.max(0, Math.min(50, numberOr(overlap.horizontal_percent, 15))),
        vertical: Math.max(0, Math.min(50, numberOr(overlap.vertical_percent, 15))),
      },
      expandSplit: split === 8 || split === 12 ? split : 4,
    }
  } catch (error) {
    loaded.forEach(image => URL.revokeObjectURL(image.url))
    throw error
  }
}
