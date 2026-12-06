import { canvasToBlob } from './mapStitchCore'
import { DEFAULT_STREAMER_SETTINGS, type TileStreamerSettings } from './mapStitchGodotRuntime'

/** Runtime tile streaming for the Map Stitch Godot export: low-res previews and the tile index the streamer reads. */

export const TILE_INDEX_FILE = 'map_tiles.json'
export const TILE_STREAMER_PATH = 'scripts/map_tile_streamer.gd'
/** Editor previews are a quarter of the tile size, never larger than this on their longest side. */
export const PREVIEW_SCALE = 0.25
export const PREVIEW_MAX_DIMENSION = 512

export interface StreamTileInput {
  key: string
  pixel: { x: number; y: number; width: number; height: number }
  image: string
  object?: string
}

export interface StreamTileEntry {
  key: string
  rect: [number, number, number, number]
  image: string
  object?: string
  preview?: string
  object_preview?: string
}

/** Size of a preview for a tile of the given size: 25 %, longest side capped, at least 1 px. */
export function previewSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(PREVIEW_SCALE, PREVIEW_MAX_DIMENSION / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Downscale a PNG blob to its editor preview. */
export async function previewBlob(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  try {
    const size = previewSize(bitmap.width, bitmap.height)
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    return await canvasToBlob(canvas)
  } finally {
    bitmap.close()
    canvas.width = 0
    canvas.height = 0
  }
}

export function previewPath(fullPath: string): string {
  return fullPath.replace(/^images\//, 'previews/')
}

export function streamEntry(tile: StreamTileInput, previews: ReadonlySet<string>): StreamTileEntry {
  const res = (path: string) => `res://${path}`
  const entry: StreamTileEntry = {
    key: tile.key,
    rect: [tile.pixel.x, tile.pixel.y, tile.pixel.width, tile.pixel.height],
    image: res(tile.image),
  }
  if (previews.has(previewPath(tile.image))) entry.preview = res(previewPath(tile.image))
  if (tile.object) {
    entry.object = res(tile.object)
    if (previews.has(previewPath(tile.object))) entry.object_preview = res(previewPath(tile.object))
  }
  return entry
}

/** The streamer's tile index: the unit (main tile size) sets the window radius in tiles. */
export function tileIndexJson(entries: readonly StreamTileEntry[], unit: { width: number; height: number }): string {
  return JSON.stringify({ version: 1, unit: [unit.width, unit.height], tiles: entries }, null, 2)
}

/** Property lines of the streamer node in Map.tscn. */
export function streamerNodeProperties(scriptId: string, settings: TileStreamerSettings = DEFAULT_STREAMER_SETTINGS): string[] {
  return [
    `script = ExtResource("${scriptId}")`,
    `index_path = "res://${TILE_INDEX_FILE}"`,
    `tile_window_radius = ${settings.radius}`,
    `max_tile_window_keys = ${settings.maxKeys}`,
    `max_async_loads_per_tick = ${settings.maxLoadsPerTick}`,
  ]
}

/** Streaming settings recorded in map_stitch_godot.json. */
export function streamingManifest(settings: TileStreamerSettings = DEFAULT_STREAMER_SETTINGS): Record<string, unknown> {
  return {
    enabled: true,
    index_file: TILE_INDEX_FILE,
    script: TILE_STREAMER_PATH,
    tile_window_radius: settings.radius,
    max_tile_window_keys: settings.maxKeys,
    max_async_loads_per_tick: settings.maxLoadsPerTick,
    editor_preview: { scale: PREVIEW_SCALE, max_dimension: PREVIEW_MAX_DIMENSION, folder: 'previews' },
  }
}
