/** Column/row detection for evenly laid-out sprite sheets with transparent or flat-colour gutters. */

export interface DetectedGrid {
  cols: number
  rows: number
}

/** Common generated-sheet layouts (columns × rows). */
export const SHEET_GRID_PRESETS: readonly DetectedGrid[] = [9, 15, 4, 6, 32].map(rows => ({ cols: 6, rows }))

const MAX_CELLS_PER_AXIS = 64
const COLOR_TOLERANCE = 28

function backgroundMatcher(image: ImageData): (offset: number) => boolean {
  const { data, width, height } = image
  const corners = [
    0,
    (width - 1) * 4,
    ((height - 1) * width) * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ]
  const opaque = corners.filter(o => data[o + 3]! >= 16)
  if (opaque.length < 3) {
    return offset => data[offset + 3]! < 16
  }
  const ref = opaque[0]!
  const [r, g, b] = [data[ref]!, data[ref + 1]!, data[ref + 2]!]
  return offset =>
    data[offset + 3]! < 16 ||
    Math.abs(data[offset]! - r) + Math.abs(data[offset + 1]! - g) + Math.abs(data[offset + 2]! - b) <= COLOR_TOLERANCE
}

/** True for every column (or row) that contains only background pixels. */
export function emptyProjections(image: ImageData): { cols: boolean[]; rows: boolean[] } {
  const { width, height } = image
  const isBackground = backgroundMatcher(image)
  const cols = new Array<boolean>(width).fill(true)
  const rows = new Array<boolean>(height).fill(true)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isBackground((y * width + x) * 4)) continue
      cols[x] = false
      rows[y] = false
    }
  }
  return { cols, rows }
}

function boundaryIsEmpty(empty: boolean[], position: number, radius = 1): boolean {
  const lo = Math.max(0, position - radius)
  const hi = Math.min(empty.length - 1, position + radius)
  for (let p = lo; p <= hi; p++) if (empty[p]) return true
  return false
}

function bandHasContent(empty: boolean[], start: number, end: number): boolean {
  for (let p = start; p < end; p++) if (!empty[p]) return true
  return false
}

/** Count distinct content clusters separated by gutters of at least `minGap` empty lines. */
function countContentClusters(empty: boolean[], minGap: number): number {
  let clusters = 0
  let inContent = false
  let emptyRun = 0
  for (let i = 0; i < empty.length; i++) {
    if (!empty[i]) {
      if (!inContent) {
        clusters++
        inContent = true
      }
      emptyRun = 0
    } else if (inContent) {
      emptyRun++
      if (emptyRun >= minGap) inContent = false
    }
  }
  return clusters
}

/** Check whether `n` evenly spaced divisions over [spanStart, spanEnd) align cleanly with empty gutters. */
function validDivision(empty: boolean[], spanStart: number, spanEnd: number, n: number, radius: number): boolean {
  const span = spanEnd - spanStart
  if (n < 2 || span < n * 2) return false
  for (let k = 0; k < n; k++) {
    const start = spanStart + Math.round((k * span) / n)
    const end = spanStart + Math.round(((k + 1) * span) / n)
    if (k > 0 && !boundaryIsEmpty(empty, start, radius)) return false
    if (!bandHasContent(empty, start, end)) return false
  }
  return true
}

/**
 * Detects the best column/row count for an axis:
 * 1. First checks direct full-span uniform divisions (matching clean grid sheets).
 * 2. Also checks content-trimmed spans (handling AI sheets with outer borders/margins).
 * 3. Uses content-cluster count to avoid over-splitting sprites through tiny internal gaps.
 */
export function detectAxisCount(empty: boolean[]): number {
  const size = empty.length
  if (size < 4) return 1

  const clusters2 = countContentClusters(empty, 2)
  const clusters1 = countContentClusters(empty, 1)
  const naturalMax = Math.max(clusters2, clusters1)

  // First try exact full-span uniform divisions, preferring counts <= naturalMax to prevent splitting sprites in half.
  let bestFull = 1
  for (let n = 2; n <= Math.min(MAX_CELLS_PER_AXIS, size); n++) {
    if (!validDivision(empty, 0, size, n, 1)) continue
    if (naturalMax >= 2 && n > naturalMax) continue
    bestFull = n
  }
  if (bestFull > 1) return bestFull

  // Fallback for sheets with outer margins: trim leading/trailing empty lines and test uniform divisions.
  let first = 0
  while (first < size && empty[first]) first++
  let last = size - 1
  while (last > first && empty[last]) last--
  if (first > 0 || last < size - 1) {
    const trimmedStart = Math.max(0, first - 1)
    const trimmedEnd = Math.min(size, last + 2)
    let bestTrimmed = 1
    for (let n = 2; n <= Math.min(MAX_CELLS_PER_AXIS, naturalMax || MAX_CELLS_PER_AXIS); n++) {
      if (validDivision(empty, trimmedStart, trimmedEnd, n, 2)) bestTrimmed = n
    }
    if (bestTrimmed > 1) return bestTrimmed
  }

  // Final fallback: trust clear content clusters separated by >= 2px gutters.
  if (clusters2 >= 2 && clusters2 <= MAX_CELLS_PER_AXIS) return clusters2
  return 1
}

export function detectSheetGrid(image: ImageData): DetectedGrid | null {
  const { cols, rows } = emptyProjections(image)
  if (cols.every(Boolean)) return null
  const grid = { cols: detectAxisCount(cols), rows: detectAxisCount(rows) }
  return grid.cols * grid.rows > 1 ? grid : null
}

export async function detectSheetGridFromUrl(url: string): Promise<DetectedGrid | null> {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(bitmap, 0, 0)
    return detectSheetGrid(ctx.getImageData(0, 0, bitmap.width, bitmap.height))
  } finally {
    bitmap.close()
  }
}
