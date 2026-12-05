import { CENTER_TILE, canvasToBlob, tileKey, type LoadedImage, type Tile, type TileKey } from './mapStitchCore'
import { intersectionArea, tilesIntersect } from './mapStitchExport'
import { isNothingRanError } from '../agentImage/bridgeConcurrency'

/** Scheduling helpers for Map Stitch auto expansion. */

export interface QueueState {
  layout: Record<TileKey, Tile>
  completed: ReadonlySet<TileKey>
  inFlight: ReadonlyMap<TileKey, Tile>
}

function hasCompletedNeighbour(tile: Tile, key: TileKey, state: QueueState): boolean {
  return [CENTER_TILE, ...Object.values(state.layout)].some(other => {
    const otherKey = tileKey(other.x, other.y)
    return otherKey !== key && state.completed.has(otherKey) && tilesIntersect(tile, other)
  })
}

/**
 * Pick up to `slots` pending tiles, in queue order, that can be generated now: each one overlaps at least one
 * finished tile and none overlaps a tile that is still generating (or another tile picked in this round).
 */
export function pickDispatchable(pending: readonly Tile[], state: QueueState, slots: number): Tile[] {
  const picked: Tile[] = []
  for (const tile of pending) {
    if (picked.length >= slots) break
    const key = tileKey(tile.x, tile.y)
    if (state.completed.has(key) || state.inFlight.has(key)) continue
    const blocked = [...state.inFlight.values(), ...picked].some(other => tilesIntersect(tile, other))
    if (!blocked && hasCompletedNeighbour(tile, key, state)) picked.push(tile)
  }
  return picked
}

/** The finished tile that shares the largest overlap with the target, used as the first reference image. */
export function bestReference(tile: Tile, layout: Record<TileKey, Tile>, imageFor: (key: TileKey) => LoadedImage | null): { key: TileKey; image: LoadedImage } | null {
  let best: { key: TileKey; image: LoadedImage; area: number } | null = null
  for (const other of [CENTER_TILE, ...Object.values(layout)]) {
    const key = tileKey(other.x, other.y)
    const image = imageFor(key)
    const area = intersectionArea(tile, other)
    if (!image || key === tileKey(tile.x, tile.y) || area <= 0) continue
    if (!best || area > best.area) best = { key, image, area }
  }
  return best
}

/** The bridge answered that nothing ran (all generation slots busy); judged by status, not by the message wording. */
export function isBusyAgentError(error: unknown): boolean {
  return isNothingRanError(error)
}

const STYLE_SCALE = 0.6

/** Combine up to three finished tiles side by side, at 60% size, into one JPEG style reference. */
export async function styleReferenceSheet(images: readonly LoadedImage[]): Promise<File | null> {
  const chosen = images.slice(0, 3)
  if (!chosen.length) return null
  const sizes = chosen.map(image => ({ w: Math.max(1, Math.round(image.width * STYLE_SCALE)), h: Math.max(1, Math.round(image.height * STYLE_SCALE)) }))
  const canvas = document.createElement('canvas')
  canvas.width = sizes.reduce((sum, size) => sum + size.w, 0)
  canvas.height = Math.max(...sizes.map(size => size.h))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法压缩风格参考图')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  let x = 0
  chosen.forEach((image, index) => {
    ctx.drawImage(image.image, x, 0, sizes[index].w, sizes[index].h)
    x += sizes[index].w
  })
  return new File([await canvasToBlob(canvas, 'image/jpeg', 0.85)], 'style_reference.jpg', { type: 'image/jpeg' })
}

export interface TilePromptOptions {
  base: string
  extra: string
  style: string
  key: TileKey
  referenceKey: TileKey
  camera: string
  width: number
  height: number
  overlap: boolean
  styleSheet: boolean
}

export function tileGenerationPrompt(options: TilePromptOptions): string {
  const instruction = `Generate one complete map tile at (${options.key}), matching the first reference tile at (${options.referenceKey}). Coordinates increase rightward and downward. Use a ${options.camera} camera. Match the lighting, terrain and scale. Target size ${options.width} × ${options.height} pixels.`
  return [
    options.base.trim(),
    options.style,
    instruction,
    options.overlap ? 'The second reference is the target canvas. Preserve its painted overlap pixels and extend the terrain into its transparent area.' : '',
    options.styleSheet ? 'The last reference is a sheet of finished tiles from this map; follow its palette, rendering and level of detail only.' : '',
    options.extra.trim(),
  ].filter(Boolean).join('\n')
}
