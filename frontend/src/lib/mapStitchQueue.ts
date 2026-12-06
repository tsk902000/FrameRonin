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
const MAX_STYLE_SIDE = 2048

/** Combine up to three style images (finished tiles or outside pictures) side by side, at 60% size, into one JPEG style reference. */
export async function styleReferenceSheet(images: readonly LoadedImage[]): Promise<File | null> {
  const chosen = images.slice(0, 3)
  if (!chosen.length) return null
  // Outside pictures can be far larger than a tile, so each one is also capped at MAX_STYLE_SIDE.
  const sizes = chosen.map(image => {
    const scale = Math.min(STYLE_SCALE, MAX_STYLE_SIDE / Math.max(1, image.width, image.height))
    return { w: Math.max(1, Math.round(image.width * scale)), h: Math.max(1, Math.round(image.height * scale)) }
  })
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
  /** Free-text style description written or inferred by the user. */
  styleText?: string
  /** Explanation of the tile's layout guide, when it has one. */
  guide?: string
  key: TileKey
  referenceKey: TileKey
  camera: string
  width: number
  height: number
  overlap: boolean
  styleSheet: boolean
  /** The style sheet holds pictures from outside the map. */
  styleSheetOutside?: boolean
}

export function tileGenerationPrompt(options: TilePromptOptions): string {
  const instruction = `Generate one complete map tile at (${options.key}), matching the first reference tile at (${options.referenceKey}). Coordinates increase rightward and downward. Use a ${options.camera} camera. Match the lighting, terrain and scale. Target size ${options.width} × ${options.height} pixels.`
  return [
    options.base.trim(),
    options.style,
    styleDescriptionLine(options.styleText),
    instruction,
    options.overlap ? 'The second reference is the target canvas. Preserve its painted overlap pixels and extend the terrain into its transparent area.' : '',
    options.guide ?? '',
    options.styleSheet ? styleSheetLine(Boolean(options.styleSheetOutside)) : '',
    options.extra.trim(),
  ].filter(Boolean).join('\n')
}

function styleSheetLine(outside: boolean): string {
  return outside
    ? 'The last reference is a style sheet that includes pictures from outside this map; follow its palette, rendering and level of detail only, never its content or layout.'
    : 'The last reference is a sheet of finished tiles from this map; follow its palette, rendering and level of detail only.'
}

/** Prompt line for a free-text style description; empty when there is none. */
export function styleDescriptionLine(styleText: string | undefined): string {
  const text = styleText?.trim()
  return text ? `Style description to follow: ${text}` : ''
}

/** Full-auto frontier: lattice of unit tiles spaced by one tile minus the overlap. */
export interface RingState {
  layout: Record<TileKey, Tile>
  completed: ReadonlySet<TileKey>
  skipped: ReadonlySet<TileKey>
}

export interface RingFrontier {
  /** Empty frames to fill next, nearest to the main image first. */
  frames: Tile[]
  /** Frames that were not in the layout yet. */
  added: Tile[]
  /** True when the tile limit kept new frames from being added. */
  capped: boolean
}

const LATTICE_EPSILON = 1e-3
const RING_STEPS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function latticeCell(tile: Tile, step: { x: number; y: number }): [number, number] | null {
  if (Math.abs(tile.w - 1) > LATTICE_EPSILON || Math.abs(tile.h - 1) > LATTICE_EPSILON) return null
  const i = tile.x / step.x, j = tile.y / step.y
  return Math.abs(i - Math.round(i)) < LATTICE_EPSILON && Math.abs(j - Math.round(j)) < LATTICE_EPSILON ? [Math.round(i), Math.round(j)] : null
}

function ringRank([i, j]: readonly [number, number]): [number, number, number] {
  return [Math.max(Math.abs(i), Math.abs(j)), Math.abs(i) + Math.abs(j), Math.atan2(j, i)]
}

function compareCells(a: readonly [number, number], b: readonly [number, number]): number {
  const [ra, rb] = [ringRank(a), ringRank(b)]
  return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2]
}

/** Lattice cells next to a finished unit tile that are neither finished, skipped nor blocked by a differently sized tile. */
function frontierCells(state: RingState, step: { x: number; y: number }): Array<[number, number]> {
  const finished = [CENTER_TILE, ...Object.entries(state.layout).filter(([key]) => state.completed.has(key)).map(([, tile]) => tile)]
  const seen = new Set<TileKey>()
  const cells: Array<[number, number]> = []
  for (const tile of finished) {
    const cell = latticeCell(tile, step)
    if (!cell) continue
    for (const [di, dj] of RING_STEPS) {
      const next: [number, number] = [cell[0] + di, cell[1] + dj]
      const key = tileKey(next[0] * step.x, next[1] * step.y)
      const existing = state.layout[key]
      if (seen.has(key) || state.completed.has(key) || state.skipped.has(key) || (existing && !latticeCell(existing, step))) continue
      seen.add(key)
      cells.push(next)
    }
  }
  return cells.sort(compareCells)
}

/**
 * Empty frames around every finished tile, in all four directions, nearest to the main image first. New frames are
 * only added while the layout holds fewer than `limit` tiles; frames already in the layout are always kept.
 */
export function ringFrontier(state: RingState, overlap: { horizontal: number; vertical: number }, limit: number): RingFrontier {
  const step = { x: 1 - Math.max(0, Math.min(0.95, overlap.horizontal)), y: 1 - Math.max(0, Math.min(0.95, overlap.vertical)) }
  let count = Object.keys(state.layout).length + 1
  let capped = false
  const frames: Tile[] = []
  const added: Tile[] = []
  for (const [i, j] of frontierCells(state, step)) {
    const tile = { x: i * step.x, y: j * step.y, w: 1, h: 1 }
    if (state.layout[tileKey(tile.x, tile.y)]) {
      frames.push(state.layout[tileKey(tile.x, tile.y)])
      continue
    }
    if (count >= limit) {
      capped = true
      continue
    }
    count++
    frames.push(tile)
    added.push(tile)
  }
  return { frames, added, capped }
}
