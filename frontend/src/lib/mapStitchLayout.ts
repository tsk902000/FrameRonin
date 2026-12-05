import { CENTER_KEY, tileKey, type ExpandSplit, type Side, type Tile, type TileKey } from './mapStitchCore'

/** Frame layout helpers for Map Stitch expansion. */

function splitSegments(start: number, size: number, count: number, overlapRatio: number): Array<{ start: number; size: number }> {
  if (count <= 1) return [{ start, size }]
  const clampedOverlap = Math.max(0, Math.min(0.95, overlapRatio))
  const segmentSize = size / (count - (count - 1) * clampedOverlap)
  const segmentStep = segmentSize * (1 - clampedOverlap)
  return Array.from({ length: count }, (_, i) => ({
    start: i === count - 1 ? start + size - segmentSize : start + i * segmentStep,
    size: segmentSize,
  }))
}

export function expansionTilesFrom(origin: Tile, split: ExpandSplit, horizontalOverlapRatio: number, verticalOverlapRatio: number): Tile[] {
  const count = split / 4
  const clampedHorizontal = Math.max(0, Math.min(0.95, horizontalOverlapRatio))
  const clampedVertical = Math.max(0, Math.min(0.95, verticalOverlapRatio))
  const out: Tile[] = []
  for (const segment of splitSegments(origin.x, origin.w, count, horizontalOverlapRatio)) {
    const size = segment.size
    out.push({ x: segment.start, y: origin.y - size * (1 - clampedVertical), w: size, h: size })
    out.push({ x: segment.start, y: origin.y + origin.h - size * clampedVertical, w: size, h: size })
  }
  for (const segment of splitSegments(origin.y, origin.h, count, verticalOverlapRatio)) {
    const size = segment.size
    out.push({ x: origin.x + origin.w - size * clampedHorizontal, y: segment.start, w: size, h: size })
    out.push({ x: origin.x - size * (1 - clampedHorizontal), y: segment.start, w: size, h: size })
  }
  return out
}

export function isOutwardExpansionTile(origin: Tile, target: Tile): boolean {
  if (tileKey(origin.x, origin.y) === CENTER_KEY) return true
  if (origin.x > 0 && target.x < origin.x) return false
  if (origin.x < 0 && target.x > origin.x) return false
  if (origin.y > 0 && target.y < origin.y) return false
  if (origin.y < 0 && target.y > origin.y) return false
  return true
}

export function tilesRecord(items: readonly Tile[]): Record<TileKey, Tile> {
  return Object.fromEntries(items.map((tile) => [tileKey(tile.x, tile.y), tile])) as Record<TileKey, Tile>
}

export function toneForTile(tile: Tile): Side {
  if (Math.abs(tile.x) >= Math.abs(tile.y) && tile.x !== 0) return tile.x > 0 ? 'right' : 'left'
  if (tile.y !== 0) return tile.y > 0 ? 'bottom' : 'top'
  return 'right'
}

export function labelForTile(tile: Tile): string {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.0001
  if (near(tile.x, 0) && tile.y < 0 && near(tile.w, 1) && near(tile.h, 1)) return '上方'
  if (tile.x > 0 && near(tile.y, 0) && near(tile.w, 1) && near(tile.h, 1)) return '右侧'
  if (near(tile.x, 0) && tile.y > 0 && near(tile.w, 1) && near(tile.h, 1)) return '下方'
  if (tile.x < 0 && near(tile.y, 0) && near(tile.w, 1) && near(tile.h, 1)) return '左侧'
  const format = (n: number) => (Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(2))
  const xText = tile.x === 0 ? '' : tile.x > 0 ? `右${format(tile.x)}` : `左${format(tile.x)}`
  const yText = tile.y === 0 ? '' : tile.y > 0 ? `下${format(tile.y)}` : `上${format(tile.y)}`
  return [xText, yText].filter(Boolean).join(' ')
}
