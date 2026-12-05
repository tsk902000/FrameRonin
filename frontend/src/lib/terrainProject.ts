// Versioned Terrain Editor project files. Version 2 adds the paint layers (base64, one byte per sample)
// to the version 1 height grid; version 3 adds painted plants; version 5 adds the flower plant kind and plant assets
// (GLB meshes and sprites of the Asset Dock). Version 1 files still load without paint, version 2 files load with no
// plants, and a file is only written as version 5 when it uses what version 5 adds. frameronin-terrain-4 is the
// large-terrain format (17 to 32 material slots), so the two never share a format name.
import { BASE64, base64ToBytes, bytesToBase64 } from './base64'
import type { Terrain } from './terrain'
import { assetsJson, hasAssets } from './plantAssets'
import { PLANT_KINDS, plantsJson, readPlants } from './terrainPlants'
import {
  MAX_NAME_LENGTH, MAX_REGIONS, MAX_SLOTS, MAX_TILE_METRES, MIN_TILE_METRES,
  type MaterialSlot, type Rgb, type TerrainPaint, type TerrainRegion,
} from './terrainPaint'

export const TERRAIN_FORMAT = 'frameronin-terrain-3'
/** Flower plants or plant assets (Asset Dock), which version 3 readers do not know. */
export const ASSET_TERRAIN_FORMAT = 'frameronin-terrain-5'
/** Paint layers without plants. */
export const PAINT_TERRAIN_FORMAT = 'frameronin-terrain-2'
export const LEGACY_TERRAIN_FORMAT = 'frameronin-terrain-1'
/** Formats whose files may carry a paint block. */
export const PAINTED_FORMATS: readonly string[] = [PAINT_TERRAIN_FORMAT, TERRAIN_FORMAT, ASSET_TERRAIN_FORMAT]
/** Plant kinds a version 3 file can hold (kind indices below this). */
const VERSION_3_PLANT_KINDS = 4
/**
 * Upper bound for a project file: a 257 × 257 grid with its layers and plants (about 3 MB), up to 16 embedded slot
 * textures (48 MB) and the plant assets as base64 (up to 33.6 MB), with room to spare.
 */
export const MAX_PROJECT_BYTES = 100_000_000
export const MAX_TEXTURE_CHARS = 3_000_000
export const MAX_TEXTURE_SIDE = 1024
export const PNG_DATA_URL = 'data:image/png;base64,'
const REGION_ID = /^r\d{1,6}$/

export { base64ToBytes, bytesToBase64 } from './base64'

/** PNG bytes of a texture data URL. */
export function textureBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  return base64ToBytes(dataUrl.slice(PNG_DATA_URL.length))
}

/** True for a PNG data URL within the size limits (the header is checked, not every pixel). */
export function isTextureDataUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(PNG_DATA_URL) || value.length > MAX_TEXTURE_CHARS) return false
  const body = value.slice(PNG_DATA_URL.length)
  if (body.length % 4 || !BASE64.test(body)) return false
  const head = base64ToBytes(body.slice(0, 32))
  if (head.length < 24) return false
  const view = new DataView(head.buffer)
  const signature = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => head[i] === b)
  if (!signature || String.fromCharCode(...head.subarray(12, 16)) !== 'IHDR') return false
  const width = view.getUint32(16), height = view.getUint32(20)
  return width > 0 && height > 0 && width <= MAX_TEXTURE_SIDE && height <= MAX_TEXTURE_SIDE
}

/** The paint block of a project file (also embedded in Wuxia Dream projects). */
export function paintJson(paint: TerrainPaint) {
  return {
    slots: paint.slots.map(s => ({ name: s.name, color: s.color, tile: s.tile, ...(s.texture ? { texture: s.texture } : {}) })),
    material: bytesToBase64(paint.material), tint: bytesToBase64(paint.tint),
    wetness: bytesToBase64(paint.wetness), holes: bytesToBase64(paint.holes),
    regions: paint.regions.map(({ id, name, x0, z0, x1, z1 }) => ({ id, name, x0, z0, x1, z1 })),
    plants: plantsJson(paint.plants),
  }
}

/** The format a terrain is saved as: version 5 only when it has flowers or plant assets. */
export function terrainFormat(t: Pick<Terrain, 'paint' | 'plantAssets'>): string {
  const newer = hasAssets(t.plantAssets) || !!t.paint?.plants.some(p => PLANT_KINDS.indexOf(p.kind) >= VERSION_3_PLANT_KINDS)
  return newer ? ASSET_TERRAIN_FORMAT : TERRAIN_FORMAT
}

/** The project file the editor saves and the World Generator exports (format frameronin-terrain-3, or -5). */
export function terrainProjectJson(t: Terrain): string {
  const { surface, side, seed, span, relief, heights, paint, plantAssets } = t
  return JSON.stringify({ format: terrainFormat(t), surface, side, seed, span, relief, heights: Array.from(heights),
    ...(paint ? { paint: paintJson(paint) } : {}), ...(hasAssets(plantAssets) ? { plantAssets: assetsJson(plantAssets) } : {}) })
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isInt = (v: unknown, low: number, high: number): v is number => Number.isInteger(v) && (v as number) >= low && (v as number) <= high

function fail(what: string): never {
  throw new Error('Invalid terrain paint: ' + what)
}

function readName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_NAME_LENGTH) fail('name')
  return value
}

function readSlot(value: unknown): MaterialSlot {
  if (!isRecord(value)) fail('slot')
  const { color, tile, texture } = value
  if (!Array.isArray(color) || color.length !== 3 || !color.every(c => isInt(c, 0, 255))) fail('slot colour')
  if (typeof tile !== 'number' || !Number.isFinite(tile) || tile < MIN_TILE_METRES || tile > MAX_TILE_METRES) fail('slot tile')
  if (texture !== undefined && !isTextureDataUrl(texture)) fail('slot texture')
  return { name: readName(value.name), color: [color[0], color[1], color[2]] as Rgb, tile, ...(texture ? { texture } : {}) }
}

function readRegion(value: unknown, side: number): TerrainRegion {
  if (!isRecord(value) || typeof value.id !== 'string' || !REGION_ID.test(value.id)) fail('region')
  const { x0, z0, x1, z1 } = value
  if (!isInt(x0, 0, side - 1) || !isInt(z0, 0, side - 1) || !isInt(x1, x0, side - 1) || !isInt(z1, z0, side - 1)) fail('region bounds')
  return { id: value.id, name: readName(value.name), x0, z0, x1, z1 }
}

function readLayer(value: unknown, length: number, max: number): Uint8Array {
  if (typeof value !== 'string') fail('layer')
  const bytes = base64ToBytes(value)
  if (bytes.length !== length || bytes.some(b => b > max)) fail('layer size or value')
  return bytes
}

/** Validates the paint block of a version 2 or 3 project for a side × side grid (version 2 has no plants). */
export function readPaint(value: unknown, side: number): TerrainPaint {
  if (!isRecord(value) || !Array.isArray(value.slots) || !Array.isArray(value.regions)) fail('layers')
  if (value.slots.length < 1 || value.slots.length > MAX_SLOTS || value.regions.length > MAX_REGIONS) fail('slot or region count')
  const slots = value.slots.map(readSlot)
  const regions = value.regions.map(r => readRegion(r, side))
  if (new Set(regions.map(r => r.id)).size !== regions.length) fail('duplicate region id')
  const cells = side * side
  return {
    slots, regions,
    material: readLayer(value.material, cells, slots.length - 1), tint: readLayer(value.tint, cells * 4, 255),
    wetness: readLayer(value.wetness, cells, 255), holes: readLayer(value.holes, cells, 1),
    plants: value.plants === undefined ? [] : readPlants(value.plants),
  }
}
