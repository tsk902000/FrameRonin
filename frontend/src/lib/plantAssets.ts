// Plant asset slots (the vegetation Asset Dock): a user GLB mesh or a sprite PNG per plant kind that replaces the
// procedural stand-in in Godot exports. Files are validated on import, kept in Terrain Editor projects and in
// asset-pack files, and bundled under <folder>/vegetation/<kind>.glb|png in world and terrain exports.
import { PLANT_KINDS, type PlantKind } from './terrainPlants'
import { base64ToBytes, bytesToBase64 } from './base64'

export type PlantAssetType = 'mesh' | 'sprite'

export interface PlantAsset {
  kind: PlantKind
  type: PlantAssetType
  /** File name as imported (shown in the dock; exports use <kind>.glb or <kind>.png). */
  name: string
  /** GLB or PNG bytes. */
  data: Uint8Array
  /** Mesh: uniform scale of the GLB (modelled in metres). Sprite: billboard height in metres at plant size 1. */
  size: number
  /** Sprite pixel size; 0 for meshes. */
  width: number
  height: number
}

export type PlantAssets = Partial<Readonly<Record<PlantKind, PlantAsset>>>

export const PLANT_ASSET_FORMAT = 'frameronin-plant-assets-1'
export const MAX_MESH_BYTES = 16 * 1024 * 1024
export const MAX_SPRITE_BYTES = 4 * 1024 * 1024
/** All assets of one project or pack together (raw bytes, before base64). */
export const MAX_ASSET_TOTAL_BYTES = 24 * 1024 * 1024
export const MIN_SPRITE_SIDE = 4
export const MAX_SPRITE_SIDE = 2048
export const ASSET_SIZE_RANGE: Readonly<Record<PlantAssetType, readonly [number, number]>> = { mesh: [0.05, 20], sprite: [0.1, 50] }
/** Billboard height in metres a sprite starts with. */
export const DEFAULT_SPRITE_HEIGHT: Readonly<Record<PlantKind, number>> = { conifer: 6, broadleaf: 6, shrub: 1.3, rock: 1, flower: 0.5 }
const MAX_NAME_LENGTH = 64
const MAX_PACK_CHARS = Math.ceil(MAX_ASSET_TOTAL_BYTES * 4 / 3) + 100_000

const GLB_MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const fail = (what: string): never => { throw new Error('Invalid plant asset: ' + what) }

/** True when a glTF URI points inside the file (a data: URI) rather than at a file that would not be bundled. */
const embedded = (item: unknown): boolean => !isRecord(item) || item.uri === undefined || (typeof item.uri === 'string' && item.uri.startsWith('data:'))

function glbJson(bytes: Uint8Array, view: DataView): Record<string, unknown> {
  const jsonLength = view.getUint32(12, true)
  if (view.getUint32(16, true) !== JSON_CHUNK || jsonLength < 2 || 20 + jsonLength > bytes.length) fail('GLB JSON chunk')
  let json: unknown = null
  try { json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) } catch { fail('GLB JSON') }
  if (!isRecord(json) || !isRecord(json.asset) || !String(json.asset.version ?? '').startsWith('2')) fail('glTF version')
  return json as Record<string, unknown>
}

/** Checks a binary glTF 2.0 file: header, JSON chunk, at least one mesh and no external buffers or images. */
export function inspectGlb(bytes: Uint8Array): { meshes: number } {
  if (bytes.length < 28 || bytes.length > MAX_MESH_BYTES) fail('GLB size')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) fail('not a glTF 2.0 binary')
  const doc = glbJson(bytes, view)
  if (!Array.isArray(doc.meshes) || !doc.meshes.length) fail('the GLB has no mesh')
  if ([doc.buffers, doc.images].some(list => Array.isArray(list) && list.some(item => !embedded(item)))) fail('the GLB refers to external files')
  const next = 20 + view.getUint32(12, true)
  if (next + 8 <= bytes.length && view.getUint32(next + 4, true) !== BIN_CHUNK) fail('GLB binary chunk')
  return { meshes: (doc.meshes as unknown[]).length }
}

/** Checks a PNG header and returns its pixel size. */
export function inspectPng(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 33 || bytes.length > MAX_SPRITE_BYTES) fail('PNG size')
  if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b) || String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') fail('not a PNG')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16), height = view.getUint32(20)
  if (width < MIN_SPRITE_SIDE || height < MIN_SPRITE_SIDE || width > MAX_SPRITE_SIDE || height > MAX_SPRITE_SIDE) fail('sprite size')
  return { width, height }
}

/** A clean display name: no folders or control characters, at most 64 characters. */
export function assetName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f"]/g, '').trim()
  return (base || 'asset').slice(0, MAX_NAME_LENGTH)
}

function checkSize(type: PlantAssetType, size: number): number {
  const [low, high] = ASSET_SIZE_RANGE[type]
  if (!Number.isFinite(size) || size < low || size > high) fail('size')
  return size
}

/** A validated asset for one plant kind from file bytes; `size` defaults to 1 (mesh) or the kind's sprite height. */
export function makePlantAsset(kind: PlantKind, type: PlantAssetType, name: string, data: Uint8Array, size?: number): PlantAsset {
  if (!PLANT_KINDS.includes(kind)) fail('kind')
  if (type === 'mesh') inspectGlb(data)
  const dims = type === 'sprite' ? inspectPng(data) : { width: 0, height: 0 }
  const chosen = size ?? (type === 'sprite' ? DEFAULT_SPRITE_HEIGHT[kind] : 1)
  return { kind, type, name: assetName(name), data, size: checkSize(type, chosen), ...dims }
}

/** Assets in kind order. */
export const assetList = (assets?: PlantAssets): PlantAsset[] =>
  PLANT_KINDS.flatMap(kind => assets?.[kind] ? [assets[kind] as PlantAsset] : [])

export const hasAssets = (assets?: PlantAssets): boolean => assetList(assets).length > 0

/** Raw bytes of every asset together. */
export const assetBytes = (assets?: PlantAssets): number => assetList(assets).reduce((sum, a) => sum + a.data.length, 0)

/** The slots with one asset set (replacing that kind's); throws when the total would pass the limit. */
export function withAsset(assets: PlantAssets, asset: PlantAsset): PlantAssets {
  const next: PlantAssets = { ...assets, [asset.kind]: asset }
  if (assetBytes(next) > MAX_ASSET_TOTAL_BYTES) fail('assets larger than 24 MB together')
  return next
}

/** The slots without the asset of `kind` (that kind uses its procedural shape again). */
export function withoutAsset(assets: PlantAssets, kind: PlantKind): PlantAssets {
  return Object.fromEntries(Object.entries(assets).filter(([k]) => k !== kind)) as PlantAssets
}

/** The slots with a new size (mesh scale or sprite height) for one kind; throws when it is out of range. */
export function withAssetSize(assets: PlantAssets, kind: PlantKind, size: number): PlantAssets {
  const asset = assets[kind]
  return asset ? { ...assets, [kind]: { ...asset, size: checkSize(asset.type, size) } } : assets
}

/** File name inside an export's vegetation folder. */
export const assetFileName = (asset: Pick<PlantAsset, 'kind' | 'type'>): string => `${asset.kind}.${asset.type === 'mesh' ? 'glb' : 'png'}`

export interface PlantAssetJson { kind: PlantKind; type: PlantAssetType; name: string; size: number; data: string }

/** Saved form (terrain projects and asset packs): one entry per kind with the file as base64. */
export function assetsJson(assets?: PlantAssets): PlantAssetJson[] {
  return assetList(assets).map(a => ({ kind: a.kind, type: a.type, name: a.name, size: a.size, data: bytesToBase64(a.data) }))
}

function readEntry(entry: unknown): PlantAsset {
  if (!isRecord(entry) || typeof entry.data !== 'string' || typeof entry.name !== 'string' || typeof entry.size !== 'number') fail('entry')
  const record = entry as Record<string, unknown>
  const kind = PLANT_KINDS.find(k => k === record.kind)
  const type = record.type === 'mesh' || record.type === 'sprite' ? record.type : undefined
  if (!kind || !type) return fail('entry kind')
  return makePlantAsset(kind, type, String(record.name), base64ToBytes(String(record.data)), Number(record.size))
}

/** Validates the saved form; throws on anything malformed or over the limits. */
export function readAssetsJson(value: unknown): PlantAssets {
  if (!Array.isArray(value) || value.length > PLANT_KINDS.length) fail('list')
  let assets: PlantAssets = {}
  for (const entry of value as unknown[]) {
    const asset = readEntry(entry)
    if (assets[asset.kind]) fail('duplicate kind')
    assets = withAsset(assets, asset)
  }
  return assets
}

/** An asset-pack file: the dock's assets, to load into another World Generator or Terrain Editor session. */
export function assetPackJson(assets: PlantAssets): string {
  return JSON.stringify({ format: PLANT_ASSET_FORMAT, assets: assetsJson(assets) })
}

/** Reads an asset-pack file; throws when it is not one or anything in it is invalid. */
export function readAssetPack(text: string): PlantAssets {
  if (text.length > MAX_PACK_CHARS) fail('pack too large')
  let parsed: unknown = null
  try { parsed = JSON.parse(text) } catch { fail('pack JSON') }
  if (!isRecord(parsed) || parsed.format !== PLANT_ASSET_FORMAT) fail('not a plant asset pack')
  return readAssetsJson((parsed as Record<string, unknown>).assets)
}

/** Largest asset-pack file the dock reads. */
export const MAX_PACK_BYTES = MAX_PACK_CHARS
