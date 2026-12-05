/**
 * Outline cleanup for frames that already have transparency: drops faint residue near the transparent
 * edge, recolours key-screen spill and half-transparent fringe toward the interior colour, and removes
 * isolated 1–2 px specks. The silhouette is never grown or eroded beyond the faint-residue threshold.
 */
export interface EdgeCleanupOptions {
  /** 1–6 px band measured from the nearest fully transparent pixel. */
  radius: number
  /** 0–254: band pixels with alpha below this become transparent. */
  alphaThreshold: number
  /** Remove 8-connected visible islands of at most two pixels. */
  isolated: boolean
  /** 0–100: how far fringe colours move toward the interior colour. */
  strength: number
}

export const defaultEdgeCleanup: EdgeCleanupOptions = { radius: 2, alphaThreshold: 48, isolated: true, strength: 70 }

export const EDGE_LIMITS = {
  radius: { min: 1, max: 6 },
  alphaThreshold: { min: 0, max: 254 },
  strength: { min: 0, max: 100 },
} as const

type Rgb = [number, number, number]
type Spill = 'green' | 'blue' | 'magenta' | null

const SPILL_MARGIN = 24
const INTERIOR = 255
const NEIGHBOURS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const

/** Chebyshev distance (capped at `radius`, else INTERIOR) from each pixel to the nearest transparent pixel. */
function edgeDistance(data: Uint8ClampedArray, width: number, height: number, radius: number): Uint8Array {
  const dist = new Uint8Array(width * height).fill(INTERIOR)
  let frontier: number[] = []
  for (let p = 0; p < dist.length; p++) if (!data[p * 4 + 3]) { dist[p] = 0; frontier.push(p) }
  for (let step = 1; step <= radius && frontier.length; step++) {
    const next: number[] = []
    for (const p of frontier) {
      const x = p % width, y = (p - x) / width
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const q = ny * width + nx
        if (dist[q] !== INTERIOR) continue
        dist[q] = step
        next.push(q)
      }
    }
    frontier = next
  }
  return dist
}

function spillOf(r: number, g: number, b: number): Spill {
  if (g > Math.max(r, b) + SPILL_MARGIN) return 'green'
  if (b > Math.max(r, g) + SPILL_MARGIN) return 'blue'
  if (Math.min(r, b) > g + SPILL_MARGIN) return 'magenta'
  return null
}

function despill([r, g, b]: Rgb, spill: Exclude<Spill, null>): Rgb {
  if (spill === 'green') return [r, Math.max(r, b), b]
  if (spill === 'blue') return [r, g, Math.max(r, g)]
  const excess = Math.min(r, b) - g
  return [r - excess, g, b - excess]
}

/** Mean colour of more-interior opaque neighbours, preferring pixels beyond the band. */
function interiorColor(data: Uint8ClampedArray, dist: Uint8Array, width: number, height: number, p: number, reach: number): Rgb | null {
  const x0 = p % width, y0 = (p - x0) / width
  const deep: Rgb = [0, 0, 0]
  const near: Rgb = [0, 0, 0]
  let deepCount = 0, nearCount = 0
  for (let y = Math.max(0, y0 - reach); y <= Math.min(height - 1, y0 + reach); y++) {
    for (let x = Math.max(0, x0 - reach); x <= Math.min(width - 1, x0 + reach); x++) {
      const q = y * width + x
      if (dist[q]! <= dist[p]! || data[q * 4 + 3]! < 200) continue
      const target = dist[q] === INTERIOR ? deep : near
      for (let k = 0; k < 3; k++) target[k] += data[q * 4 + k]!
      if (dist[q] === INTERIOR) deepCount++
      else nearCount++
    }
  }
  const [sum, count] = deepCount ? [deep, deepCount] : [near, nearCount]
  return count ? [sum[0] / count, sum[1] / count, sum[2] / count] : null
}

function recolor(data: Uint8ClampedArray, i: number, ref: Rgb | null, amount: number): void {
  const color: Rgb = [data[i]!, data[i + 1]!, data[i + 2]!]
  const spill = spillOf(...color)
  const refSpill = ref ? spillOf(...ref) : null
  let target: Rgb | null = null
  if (spill && spill !== refSpill) {
    const clean = despill(color, spill)
    target = ref ? [0, 1, 2].map(k => clean[k]! + (ref[k]! - clean[k]!) * amount * 0.5) as Rgb : clean
  } else if (ref && data[i + 3]! < 255) {
    target = [0, 1, 2].map(k => color[k]! + (ref[k]! - color[k]!) * amount) as Rgb
  }
  if (!target) return
  for (let k = 0; k < 3; k++) data[i + k] = Math.round(target[k]!)
}

/** Clears 8-connected visible components of at most `maxSize` pixels. */
export function removeSpecks(data: Uint8ClampedArray, width: number, height: number, maxSize: number): void {
  const seen = new Uint8Array(width * height)
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !data[start * 4 + 3]) continue
    const component = [start]
    seen[start] = 1
    for (let j = 0; j < component.length; j++) {
      const p = component[j]!, x = p % width, y = (p - x) / width
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx, ny = y + dy
        const q = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[q] || !data[q * 4 + 3]) continue
        seen[q] = 1
        component.push(q)
      }
    }
    if (component.length <= maxSize) for (const p of component) data[p * 4 + 3] = 0
  }
}

export function cleanEdges(image: ImageData, options: EdgeCleanupOptions): ImageData {
  const { width, height } = image
  const radius = Math.round(Math.min(EDGE_LIMITS.radius.max, Math.max(EDGE_LIMITS.radius.min, options.radius)))
  const amount = Math.min(100, Math.max(0, options.strength)) / 100
  const data = new Uint8ClampedArray(image.data)
  const dist = edgeDistance(image.data, width, height, radius)
  for (let p = 0; p < dist.length; p++) {
    if (dist[p] === 0 || dist[p] === INTERIOR) continue
    const i = p * 4
    if (data[i + 3]! < options.alphaThreshold) { data[i + 3] = 0; continue }
    if (amount > 0) recolor(data, i, interiorColor(image.data, dist, width, height, p, radius + 1), amount)
  }
  if (options.isolated) removeSpecks(data, width, height, 2)
  return new ImageData(data, width, height)
}
