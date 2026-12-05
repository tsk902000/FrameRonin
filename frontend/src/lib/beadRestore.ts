/**
 * Restore a photo of square fused beads to flat pixel art, one bead per pixel.
 * The bead pitch is found from the periodic edge energy of the photo, every cell is
 * sampled by the per-channel median of its centre, and colours snap to a generic palette.
 */

/** Generic 32-colour bead palette (sRGB targets, not tied to any manufacturer). */
export const GENERIC_BEAD_PALETTE: readonly string[] = [
  '#FFFFFF', '#F2EEE3', '#C9C9C9', '#8C8C8C', '#4A4A4A', '#141414', '#F7D2D8', '#F08AA6',
  '#E0315A', '#A3182F', '#5E1220', '#FBD9B0', '#F4A55A', '#EA6B1E', '#9C4A1A', '#5A2E14',
  '#FFF2A1', '#F7D53B', '#C79A12', '#D9F0A3', '#8CCB4E', '#3E8E3A', '#1F4F2A', '#B8ECE6',
  '#46B9C4', '#1E7C9A', '#BFD7F5', '#5A8FDB', '#2547A3', '#141F5C', '#C9A7E8', '#7246A8',
]

export interface BeadGrid { cols: number; rows: number }
export interface BeadRestoreOptions {
  /** Fixed grid; detected from the photo when omitted. */
  grid?: BeadGrid
  /** Fraction of each cell edge ignored before sampling (0–0.45). */
  edgeIgnore: number
  /** Most palette colours kept in the result (2–32). */
  maxColors: number
  /** Make near-white cells connected to the border transparent. */
  removeWhiteBackground: boolean
}
export interface BeadColorCount { hex: string; count: number }
export interface BeadRestoreResult {
  cols: number
  rows: number
  /** RGBA, one pixel per bead. */
  pixels: ImageData
  counts: BeadColorCount[]
  detected: boolean
}

const MIN_BEADS = 2
const MAX_BEADS = 256
const WHITE_LEVEL = 225
const WHITE_SPREAD = 24

function luminance(data: Uint8ClampedArray, i: number): number {
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
}

/** Edge energy along one axis: sum of absolute luminance steps across the other axis. */
function edgeProfile(image: ImageData, axis: 'x' | 'y'): Float64Array {
  const { width, height, data } = image
  const length = axis === 'x' ? width : height
  const profile = new Float64Array(length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (axis === 'x' && x + 1 < width) profile[x] += Math.abs(luminance(data, i + 4) - luminance(data, i))
      if (axis === 'y' && y + 1 < height) profile[y] += Math.abs(luminance(data, i + width * 4) - luminance(data, i))
    }
  }
  return profile
}

/** Strongest repeat distance of the profile, preferring the shortest lag among near-equal peaks. */
export function dominantPeriod(profile: Float64Array, minLag: number, maxLag: number): number | undefined {
  const n = profile.length
  const mean = profile.reduce((sum, v) => sum + v, 0) / n
  const centred = Array.from(profile, v => v - mean)
  const energy = centred.reduce((sum, v) => sum + v * v, 0)
  if (energy <= 1e-9) return undefined
  const scores: number[] = []
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i + lag < n; i++) sum += centred[i] * centred[i + lag]
    scores.push(sum / energy)
  }
  const peaks: number[] = []
  for (let lag = Math.max(2, minLag); lag < maxLag; lag++) {
    if (scores[lag] > 0.1 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) peaks.push(lag)
  }
  if (!peaks.length) return undefined
  const best = Math.max(...peaks.map(lag => scores[lag]))
  const lag = peaks.find(candidate => scores[candidate] >= best * 0.85)!
  // Refine with a parabolic fit around the integer peak.
  const a = scores[lag - 1], b = scores[lag], c = scores[lag + 1]
  const denominator = a - 2 * b + c
  return denominator < 0 ? lag + 0.5 * (a - c) / denominator : lag
}

export function detectBeadGrid(image: ImageData): BeadGrid | undefined {
  const count = (axis: 'x' | 'y', size: number) => {
    const period = dominantPeriod(edgeProfile(image, axis), Math.max(2, Math.floor(size / MAX_BEADS)), Math.floor(size / MIN_BEADS))
    return period ? Math.round(size / period) : undefined
  }
  const cols = count('x', image.width), rows = count('y', image.height)
  if (!cols || !rows || cols < MIN_BEADS || rows < MIN_BEADS || cols > MAX_BEADS || rows > MAX_BEADS) return undefined
  return { cols, rows }
}

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  return values[Math.floor(values.length / 2)]
}

function sampleCell(image: ImageData, x0: number, y0: number, x1: number, y1: number, inset: number): [number, number, number, number] {
  const ix = Math.floor((x1 - x0) * inset), iy = Math.floor((y1 - y0) * inset)
  const ax = Math.min(x0 + ix, x1 - 1), bx = Math.max(ax + 1, x1 - ix)
  const ay = Math.min(y0 + iy, y1 - 1), by = Math.max(ay + 1, y1 - iy)
  const r: number[] = [], g: number[] = [], b: number[] = [], a: number[] = []
  for (let y = ay; y < by; y++) {
    for (let x = ax; x < bx; x++) {
      const i = (y * image.width + x) * 4
      r.push(image.data[i]); g.push(image.data[i + 1]); b.push(image.data[i + 2]); a.push(image.data[i + 3])
    }
  }
  return [median(r), median(g), median(b), median(a)]
}

function hexRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}

function nearest(rgb: readonly number[], palette: readonly string[]): number {
  let best = 0, distance = Infinity
  palette.forEach((hex, index) => {
    const [r, g, b] = hexRgb(hex)
    const score = 0.3 * (rgb[0] - r) ** 2 + 0.59 * (rgb[1] - g) ** 2 + 0.11 * (rgb[2] - b) ** 2
    if (score < distance) { best = index; distance = score }
  })
  return best
}

function isNearWhite([r, g, b]: readonly number[]): boolean {
  return Math.min(r, g, b) >= WHITE_LEVEL && Math.max(r, g, b) - Math.min(r, g, b) <= WHITE_SPREAD
}

/** Cells flagged by `test` that connect to the grid border through other flagged cells. */
function borderConnected(cols: number, rows: number, test: (index: number) => boolean): Set<number> {
  const found = new Set<number>()
  const queue: number[] = []
  const visit = (index: number) => { if (!found.has(index) && test(index)) { found.add(index); queue.push(index) } }
  for (let c = 0; c < cols; c++) { visit(c); visit((rows - 1) * cols + c) }
  for (let r = 0; r < rows; r++) { visit(r * cols); visit(r * cols + cols - 1) }
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head], c = index % cols
    if (c > 0) visit(index - 1)
    if (c < cols - 1) visit(index + 1)
    if (index >= cols) visit(index - cols)
    if (index < cols * (rows - 1)) visit(index + cols)
  }
  return found
}

function validGrid(grid: BeadGrid): boolean {
  const ok = (n: number) => Number.isInteger(n) && n >= MIN_BEADS && n <= MAX_BEADS
  return ok(grid.cols) && ok(grid.rows)
}

export function restoreBeads(image: ImageData, options: BeadRestoreOptions): BeadRestoreResult {
  const grid = options.grid ?? detectBeadGrid(image)
  if (!grid || !validGrid(grid)) throw new Error('grid')
  if (grid.cols > image.width || grid.rows > image.height) throw new Error('grid')
  const inset = Math.max(0, Math.min(0.45, options.edgeIgnore))
  const { cols, rows } = grid
  const samples: [number, number, number, number][] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      samples.push(sampleCell(image, Math.floor(c * image.width / cols), Math.floor(r * image.height / rows),
        Math.floor((c + 1) * image.width / cols), Math.floor((r + 1) * image.height / rows), inset))
    }
  }
  const background = options.removeWhiteBackground
    ? borderConnected(cols, rows, index => isNearWhite(samples[index]) || samples[index][3] < 128) : new Set<number>()
  const visible = samples.map((sample, index) => !background.has(index) && sample[3] >= 128)
  const firstPass = samples.map(sample => nearest(sample, GENERIC_BEAD_PALETTE))
  const frequency = new Map<number, number>()
  firstPass.forEach((colour, index) => { if (visible[index]) frequency.set(colour, (frequency.get(colour) ?? 0) + 1) })
  const keep = [...frequency.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.max(2, Math.min(32, options.maxColors))).map(([colour]) => GENERIC_BEAD_PALETTE[colour])
  const pixels = new ImageData(cols, rows)
  const counts = new Map<string, number>()
  samples.forEach((sample, index) => {
    if (!visible[index] || !keep.length) return
    const hex = keep[nearest(sample, keep)]
    const [r, g, b] = hexRgb(hex)
    pixels.data.set([r, g, b, 255], index * 4)
    counts.set(hex, (counts.get(hex) ?? 0) + 1)
  })
  const list = [...counts.entries()].map(([hex, count]) => ({ hex, count })).sort((a, b) => b.count - a.count || a.hex.localeCompare(b.hex))
  return { cols, rows, pixels, counts: list, detected: !options.grid }
}

/** Plain-text usage list: one line per colour with its palette number and bead count. */
export function beadUsageText(result: BeadRestoreResult, labels: { title: string; size: string; total: string; color: string }): string {
  const total = result.counts.reduce((sum, item) => sum + item.count, 0)
  const lines = result.counts.map(item => `${labels.color} ${String(GENERIC_BEAD_PALETTE.indexOf(item.hex) + 1).padStart(2, '0')}\t${item.hex}\t${item.count}`)
  return [labels.title, `${labels.size}: ${result.cols} × ${result.rows}`, `${labels.total}: ${total}`, '', ...lines, ''].join('\r\n')
}
