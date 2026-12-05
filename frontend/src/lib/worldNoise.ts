// Deterministic hashing, random numbers and value noise for the world generator.

export function hashSeed(text: string): number {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return hash >>> 0
}

/** Mulberry32 generator returning floats in [0, 1). */
export function makeRng(seed: string): () => number {
  let state = hashSeed(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Noise2 = (x: number, z: number) => number

/** Smooth value noise in [0, 1] on an integer lattice. */
export function valueNoise(seed: string): Noise2 {
  const hash = hashSeed(seed)
  const lattice = (x: number, z: number) => {
    let n = hash ^ Math.imul(x, 374761393) ^ Math.imul(z, 668265263)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295
  }
  return (u, v) => {
    const i = Math.floor(u), j = Math.floor(v)
    const dx = u - i, dz = v - j
    const a = dx * dx * (3 - 2 * dx), b = dz * dz * (3 - 2 * dz)
    const top = lattice(i, j) * (1 - a) + lattice(i + 1, j) * a
    const bottom = lattice(i, j + 1) * (1 - a) + lattice(i + 1, j + 1) * a
    return top * (1 - b) + bottom * b
  }
}

/** Fractal sum of value noise, normalised back to [0, 1]. */
export function fbm(noise: Noise2, u: number, v: number, octaves: number): number {
  let sum = 0, weight = 1, total = 0, freq = 1
  for (let o = 0; o < octaves; o++) {
    sum += noise(u * freq + o * 17.3, v * freq - o * 9.1) * weight
    total += weight
    weight *= 0.5
    freq *= 2
  }
  return sum / total
}

/** Ridged multifractal: sharp crests where the underlying noise crosses its midpoint. */
export function ridged(noise: Noise2, u: number, v: number, octaves: number): number {
  let sum = 0, weight = 1, total = 0, freq = 1, previous = 1
  for (let o = 0; o < octaves; o++) {
    const crest = 1 - Math.abs(noise(u * freq + o * 31.7, v * freq + o * 5.3) * 2 - 1)
    const value = crest * crest * (0.5 + previous * 0.5)
    sum += value * weight
    total += weight
    previous = value
    weight *= 0.5
    freq *= 2.1
  }
  return sum / total
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/** Binary min-heap keyed by a float priority; stores integer payloads. */
export class MinHeap {
  private items: number[] = []
  private keys: number[] = []
  get size(): number { return this.items.length }

  push(item: number, key: number): void {
    const { items, keys } = this
    let i = items.length
    items.push(item); keys.push(key)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (keys[parent] <= key) break
      items[i] = items[parent]; keys[i] = keys[parent]
      i = parent
    }
    items[i] = item; keys[i] = key
  }

  pop(): number {
    const { items, keys } = this
    const top = items[0]
    const lastItem = items.pop()!, lastKey = keys.pop()!
    if (items.length === 0) return top
    let i = 0
    for (;;) {
      const left = i * 2 + 1, right = left + 1
      let smallest = i, smallestKey = lastKey
      if (left < items.length && keys[left] < smallestKey) { smallest = left; smallestKey = keys[left] }
      if (right < items.length && keys[right] < smallestKey) { smallest = right; smallestKey = keys[right] }
      if (smallest === i) break
      items[i] = items[smallest]; keys[i] = keys[smallest]
      i = smallest
    }
    items[i] = lastItem; keys[i] = lastKey
    return top
  }
}

/** Offsets of the 8 neighbours as [dx, dz, distance in cells]. */
export const NEIGHBOURS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2],
]
