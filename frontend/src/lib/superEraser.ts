/**
 * Shared magic eraser: clears pixels whose RGB distance to the sampled pixel is within tolerance.
 * Contiguous mode floods 4-way from the sample; whole-image mode clears every matching pixel.
 * Fully transparent pixels never match and are never sampled.
 */
export interface SuperEraseOptions {
  /** RGB Euclidean distance limit (0–441). */
  tolerance: number
  /** Erase every matching pixel instead of only the connected region. */
  wholeImage: boolean
}

export interface SuperEraseResult {
  image: ImageData
  erased: number
}

function rgbMatcher(data: Uint8ClampedArray, seed: number, tolerance: number): (pixel: number) => boolean {
  const r0 = data[seed * 4]!
  const g0 = data[seed * 4 + 1]!
  const b0 = data[seed * 4 + 2]!
  const limit = Math.max(0, tolerance) ** 2
  return (pixel: number) => {
    const i = pixel * 4
    if (data[i + 3] === 0) return false
    const dr = data[i]! - r0
    const dg = data[i + 1]! - g0
    const db = data[i + 2]! - b0
    return dr * dr + dg * dg + db * db <= limit
  }
}

function eraseWhole(data: Uint8ClampedArray, count: number, matches: (pixel: number) => boolean): number {
  const hits: number[] = []
  for (let p = 0; p < count; p++) if (matches(p)) hits.push(p)
  for (const p of hits) data[p * 4 + 3] = 0
  return hits.length
}

function eraseConnected(data: Uint8ClampedArray, width: number, height: number, seed: number, matches: (pixel: number) => boolean): number {
  const visited = new Uint8Array(width * height)
  const stack = [seed]
  const hits: number[] = []
  visited[seed] = 1
  while (stack.length) {
    const p = stack.pop()!
    hits.push(p)
    const x = p % width
    const neighbours = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p + width < width * height ? p + width : -1]
    for (const n of neighbours) {
      if (n < 0 || visited[n]) continue
      visited[n] = 1
      if (matches(n)) stack.push(n)
    }
  }
  for (const p of hits) data[p * 4 + 3] = 0
  return hits.length
}

/** Returns a new image with matching pixels made transparent, or null when the sample is outside or transparent. */
export function superErase(source: ImageData, x: number, y: number, options: SuperEraseOptions): SuperEraseResult | null {
  const { width, height } = source
  const px = Math.floor(x)
  const py = Math.floor(y)
  if (px < 0 || py < 0 || px >= width || py >= height) return null
  const seed = py * width + px
  if (source.data[seed * 4 + 3] === 0) return null
  const data = new Uint8ClampedArray(source.data)
  const matches = rgbMatcher(source.data, seed, options.tolerance)
  const erased = options.wholeImage
    ? eraseWhole(data, width * height, matches)
    : eraseConnected(data, width, height, seed, matches)
  return { image: new ImageData(data, width, height), erased }
}
