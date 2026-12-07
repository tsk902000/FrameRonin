import { CENTER_KEY, DEFAULT_FEATHER, isRecord, numberOr, type Feather, type LoadedImage, type Tile, type TileKey } from './mapStitchCore'
import { GODOT_MANIFEST_FORMAT, GODOT_MANIFEST_NAME } from './mapStitchGodot'
import {
  GodotImageLoader, GodotImagesMissingError, MAX_GODOT_TILES, directoryOf, godotSources, readGodotJson, resolveGodotFile,
  type GodotSourceFile, type GodotSourceSet, type RestoredGodotStitch,
} from './mapStitchGodotFiles'
import { isHostedGodotManifest, readHostedGodot } from './mapStitchGodotHosted'
import { validateStitchRegion, type StitchRegion } from './mapStitchRegions'
import { normalizeFeather, type StitchSnapshot } from './mapStitchState'
import { derivedLayers, type DerivedLayer } from './mapTileLayers'
import { readMapView } from './mapView'

export { GodotImagesMissingError, type RestoredGodotStitch } from './mapStitchGodotFiles'

const IMAGE_PATH = /^(?:images|regions)\/[\w.,-]+\.png$/
/** JSON files probed for a hosted manifest when the selection has no SpriteBook manifest. */
const MAX_JSON_PROBES = 32

interface LocalContext { set: GodotSourceSet; base: string; loader: GodotImageLoader; manifest: string }

function imageFile(ctx: LocalContext, path: unknown): GodotSourceFile {
  if (typeof path !== 'string' || !IMAGE_PATH.test(path)) throw new Error('Godot manifest 中的图片路径无效')
  const file = resolveGodotFile(ctx.set, path, [ctx.base])
  if (!file) throw new GodotImagesMissingError(ctx.manifest, [path])
  return file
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

/** Every image path a SpriteBook manifest needs, so missing files are reported together before decoding. */
function localImagePaths(tiles: readonly unknown[], modern: boolean): string[] {
  return tiles.flatMap(raw => {
    if (!isRecord(raw)) return []
    const overall = modern && typeof raw.raw === 'string' ? raw.raw : raw.image
    const layerRecord = modern && isRecord(raw.layers) ? raw.layers : {}
    return [overall, ...derivedLayers.map(layer => layerRecord[layer])].filter((path): path is string => typeof path === 'string')
  })
}

interface ParsedTile { key: TileKey; tile: Tile; overall: LoadedImage; layers: Partial<Record<DerivedLayer, LoadedImage>>; feather: Feather; regions: StitchRegion[]; order: number }

async function readTileEntry(raw: unknown, modern: boolean, ctx: LocalContext): Promise<ParsedTile> {
  if (!isRecord(raw) || typeof raw.key !== 'string') throw new Error('Godot manifest 中的地图块数据无效')
  const overall = await ctx.loader.load(imageFile(ctx, modern && typeof raw.raw === 'string' ? raw.raw : raw.image))
  const layers: Partial<Record<DerivedLayer, LoadedImage>> = {}
  if (modern && isRecord(raw.layers)) {
    for (const layer of derivedLayers) {
      if (raw.layers[layer] !== undefined) layers[layer] = await ctx.loader.load(imageFile(ctx, raw.layers[layer]))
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

async function readLocalGodot(set: GodotSourceSet, file: GodotSourceFile, manifest: Record<string, unknown>): Promise<RestoredGodotStitch> {
  if (manifest.version !== 1 || !Array.isArray(manifest.tiles) || !manifest.tiles.length || manifest.tiles.length > MAX_GODOT_TILES) throw new Error('Godot manifest 无效')
  const modern = manifest.format === GODOT_MANIFEST_FORMAT
  const ctx: LocalContext = { set, base: directoryOf(file.path), loader: new GodotImageLoader(), manifest: file.path }
  const missing = localImagePaths(manifest.tiles, modern).filter(path => IMAGE_PATH.test(path) && !resolveGodotFile(set, path, [ctx.base]))
  if (missing.length) throw new GodotImagesMissingError(file.path, [...new Set(missing)])
  try {
    const parsed: ParsedTile[] = []
    for (const raw of manifest.tiles as unknown[]) parsed.push(await readTileEntry(raw, modern, ctx))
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
    ctx.loader.revokeAll()
    throw error
  }
}

type FoundManifest = { kind: 'local' | 'hosted'; file: GodotSourceFile; manifest: Record<string, unknown> }

/** SpriteBook's map_stitch_godot.json first, then a hosted `<name>_godot.json`, then any other JSON in the selection. */
async function findManifest(set: GodotSourceSet): Promise<FoundManifest> {
  const byDepth = (a: GodotSourceFile, b: GodotSourceFile) => a.path.split('/').length - b.path.split('/').length
  const local = set.files.filter(file => file.path.split('/').pop()!.toLowerCase() === GODOT_MANIFEST_NAME).sort(byDepth)[0]
  if (local) {
    const manifest = await readGodotJson(local)
    if (!isRecord(manifest)) throw new Error('Godot manifest 无效')
    return { kind: 'local', file: local, manifest }
  }
  const json = set.files.filter(file => /\.json$/i.test(file.path))
  const ranked = [...json.filter(file => /_godot\.json$/i.test(file.path)), ...json.filter(file => !/_godot\.json$/i.test(file.path))]
  for (const file of ranked.slice(0, MAX_JSON_PROBES)) {
    let manifest: unknown
    try {
      manifest = await readGodotJson(file)
    } catch {
      continue
    }
    if (isHostedGodotManifest(manifest)) return { kind: 'hosted', file, manifest }
  }
  throw new Error(json.length ? 'Godot 项目中没有找到地图拼接 manifest' : '请同时选择 Godot manifest JSON（或选择导出的 Godot ZIP）')
}

/**
 * Rebuild an editable Map Stitch project from a Godot export: a SpriteBook ZIP or a hosted Map Stitch 2 ZIP, or the
 * manifest JSON with its images picked from an unzipped folder. Throws GodotImagesMissingError when images are missing.
 */
export async function readGodotStitch(files: readonly File[]): Promise<RestoredGodotStitch> {
  const set = await godotSources(files)
  const found = await findManifest(set)
  return found.kind === 'hosted' ? readHostedGodot(set, found.file, found.manifest) : readLocalGodot(set, found.file, found.manifest)
}
