import JSZip from 'jszip'
import { MapArchiveReader } from '../../lib/mapRegionArchive'
import { mapProjectZip, splitStitchedRegions, type RegionMap } from '../../lib/mapRegionLayers'
import { CENTER_KEY, formatBytes, getBaseName, safeFilename, type LoadedImage, type TileKey } from '../../lib/mapStitchCore'
import { completedTiles, createStitchedCanvas, exportBounds, godotTiles, type StitchModel } from '../../lib/mapStitchExport'
import { buildGodotProject, type GodotCharacter, type GodotExportResult } from '../../lib/mapStitchGodot'
import { jpegVersion } from '../../lib/mapStitchSettings'
import { buildUnityMapPackage } from '../../lib/mapStitchUnity'
import { STATE_ARCHIVE_BUDGET, STATE_MANIFEST_NAME, archiveSnapshot, type StitchSnapshot } from '../../lib/mapStitchState'
import { derivedLayers, opaqueLayers, type DerivedLayer, type StitchLayer } from '../../lib/mapTileLayers'
import type { MapView } from '../../lib/mapView'

const LOCAL_CHARACTERS = [
  { id: 'ember-fox', name: 'Ember Fox' },
  { id: 'moon-owl', name: 'Moon Owl' },
] as const
const CHARACTER_FRAMES = 6
const MAX_LAYER_EDITOR_SIDE = 16384
const MAX_LAYER_EDITOR_PIXELS = 32_000_000
/** A state JSON (and an inline-image v1 state) must fit comfortably in one JavaScript string. */
const STATE_JSON_LIMIT = 256 * 1024 * 1024

async function fetchAsset(path: string): Promise<Blob> {
  const response = await fetch(`${import.meta.env.BASE_URL}${path}`)
  if (!response.ok) throw new Error(`角色素材下载失败（${response.status}），请重试导出`)
  return response.blob()
}

/** Original FrameRonin characters bundled with the app (frontend/public/characters). */
export async function fetchLocalCharacters(which: 'all' | 'one'): Promise<{ characters: GodotCharacter[]; license: string }> {
  const chosen = which === 'one' ? LOCAL_CHARACTERS.slice(0, 1) : LOCAL_CHARACTERS
  const characters = await Promise.all(chosen.map(async ({ id, name }) => ({
    id, name, frames: CHARACTER_FRAMES,
    idle: await fetchAsset(`characters/${id}-idle.png`),
    walk: await fetchAsset(`characters/${id}-walk.png`),
  })))
  const license = await (await fetchAsset('characters/LICENSE.txt')).text()
  return { characters, license }
}

export interface GodotPackageOptions {
  view: MapView
  scale: number
  pixelCrisp: boolean
  characters: 'all' | 'one'
  overlap: { horizontal: number; vertical: number }
  expandSplit: number
  /** Recovery mode: no raw copies, only the object and mask layers. */
  lean?: boolean
  /** Stream tile textures at runtime with editor previews; on unless explicitly false. */
  streaming?: boolean
}

export async function exportGodotPackage(model: StitchModel, options: GodotPackageOptions): Promise<GodotExportResult & { filename: string }> {
  const tiles = await godotTiles(model, options.scale, options.lean)
  const spawnTile = tiles.find(tile => tile.key === CENTER_KEY)?.pixel
  if (!spawnTile) throw new Error('没有可导出的图层')
  const { characters, license } = await fetchLocalCharacters(options.characters)
  const name = safeFilename(getBaseName(model.source.file))
  const result = await buildGodotProject({
    name, view: options.view, scale: options.scale, pixelCrisp: options.pixelCrisp,
    source: { file: model.source.file.name, width: model.source.width, height: model.source.height },
    overlap: { horizontal_percent: options.overlap.horizontal, vertical_percent: options.overlap.vertical },
    expandSplit: options.expandSplit, spawnTile, tiles, characters, license, lean: options.lean, streaming: options.streaming,
  })
  return { ...result, filename: `${name}_godot_package.zip` }
}

export async function stitchedRegionMap(model: StitchModel, view: MapView): Promise<RegionMap> {
  const bounds = exportBounds(model.source, completedTiles(model))
  if (!bounds || bounds.width > MAX_LAYER_EDITOR_SIDE || bounds.height > MAX_LAYER_EDITOR_SIDE || bounds.width * bounds.height > MAX_LAYER_EDITOR_PIXELS) {
    throw new Error('Maximum canvas: 16384 px / 32 MP')
  }
  const canvas = await createStitchedCanvas(model)
  if (!canvas) throw new Error('Cannot render map')
  return splitStitchedRegions(canvas, model.source.width, model.source.height, view)
}

/** Unity package with 1 px/unit sprites, the object layer, region cut-outs, runtime regions script and annotations JSON. */
export async function exportUnityPackage(model: StitchModel, view: MapView): Promise<Blob> {
  const tiles = await godotTiles(model, 1, true)
  if (!tiles.length) throw new Error('没有可导出的图层')
  return buildUnityMapPackage({ name: safeFilename(getBaseName(model.source.file)), view, tiles })
}

export async function saveStateArchive(snapshot: StitchSnapshot, extras: Record<string, unknown>, layerCopy: RegionMap | null): Promise<Blob> {
  const zip = new JSZip()
  const imageFolder = zip.folder('images')
  if (!imageFolder) throw new Error('拼接状态图片目录创建失败')
  const state = { ...archiveSnapshot(imageFolder, snapshot), savedAt: new Date().toISOString(), ...extras }
  if (layerCopy) zip.file('region-project.zip', await (await mapProjectZip(layerCopy)).generateAsync({ type: 'uint8array' }))
  zip.file(STATE_MANIFEST_NAME, JSON.stringify(state, null, 2))
  return zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

export async function readStateFile(file: File): Promise<{ state: unknown; zip?: JSZip }> {
  if (file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
    if (file.size > STATE_ARCHIVE_BUDGET) throw new Error(`拼接状态 ZIP 超过 ${formatBytes(STATE_ARCHIVE_BUDGET)} 上限`)
    const zip = await JSZip.loadAsync(file)
    const manifest = zip.file(STATE_MANIFEST_NAME)
    if (!manifest) throw new Error('拼接状态 ZIP 缺少 map_stitch_state.json')
    const text = await (await new MapArchiveReader(STATE_JSON_LIMIT).read(manifest, STATE_JSON_LIMIT)).text()
    return { state: JSON.parse(text) as unknown, zip }
  }
  // Older states embed their images as data URLs, so the JSON itself carries the image bytes.
  if (file.size > STATE_JSON_LIMIT) throw new Error(`拼接状态 JSON 超过 ${formatBytes(STATE_JSON_LIMIT)} 上限`)
  return { state: JSON.parse(await file.text()) as unknown }
}

export interface JpgReplacements {
  source?: LoadedImage
  uploads: Partial<Record<TileKey, LoadedImage>>
  layers: Partial<Record<TileKey, Partial<Record<DerivedLayer, LoadedImage>>>>
  count: number
  saved: number
}

/** Re-encode the chosen opaque layers of every tile as JPEG; the caller swaps them in and revokes the old images. */
export async function jpgReplacements(model: StitchModel, layers: readonly StitchLayer[], quality: number): Promise<JpgReplacements> {
  const out: JpgReplacements = { uploads: {}, layers: {}, count: 0, saved: 0 }
  const chosen = layers.filter(layer => opaqueLayers.includes(layer))
  const convert = async (image: LoadedImage | null | undefined) => {
    if (!image) return null
    const next = await jpegVersion(image, quality)
    if (next) {
      out.count++
      out.saved += image.file.size - next.file.size
    }
    return next
  }
  if (chosen.includes('overall')) {
    out.source = (await convert(model.source)) ?? undefined
    for (const [key, image] of Object.entries(model.uploads)) {
      const next = await convert(image)
      if (next) out.uploads[key] = next
    }
  }
  for (const [key, tileLayers] of Object.entries(model.layers)) {
    for (const layer of derivedLayers.filter(item => chosen.includes(item))) {
      const next = await convert(tileLayers?.[layer])
      if (next) out.layers[key] = { ...out.layers[key], [layer]: next }
    }
  }
  return out
}
