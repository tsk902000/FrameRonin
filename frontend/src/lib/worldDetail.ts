// High-resolution heights for 2048 and 4096 heightmap exports. The world pipeline (rivers, pads, roads, collision,
// mesh) stays on its grid of at most 257 samples; this pass samples a 513 or 1025 grid and adds the fractal noise
// octaves that the coarse grid cannot hold, kept off water, roads and town pads, so the exported R16 carries real
// generated detail instead of a bilinear upsample. Around plants and hotspot markers the detail fades out, so a
// heightmap terrain built from the R16 meets them at the heights the scene gives them.
import { clamp01, smoothstep, valueNoise } from './worldNoise'
import type { DetailGrid, WorldField } from './worldTypes'

/** Detail grid side for an export heightmap size: 513 for 2048, 1025 for 4096, 0 (none) below. */
export function detailSide(heightmapSize: number): number {
  return heightmapSize >= 4096 ? 1025 : heightmapSize >= 2048 ? 513 : 0
}

/** Lattice cycles across the map of the first octave the coarse terrain lacks (the landform's sixth octave). */
const FIRST_FREQUENCY = 96
/** Amplitude of that octave as a share of the height range (the landform's octave series continued). */
const FIRST_AMPLITUDE = 1 / 32 / 1.9375

export interface DetailInput {
  field: WorldField
  seed: string
  /** Cells (coarse grid) where no detail is added: water, roads and town pads. */
  keepFlat: (index: number) => boolean
  /** Points (metres, centred on the map) whose ground keeps the generator heights: vegetation and hotspot markers. */
  anchors: readonly { x: number; z: number }[]
}

/** Detail samples within this many detail cells of an anchor add nothing (covers every sample an R16 lookup there blends). */
const ANCHOR_CLEAR = 2
/** The detail then returns over this many more detail cells. */
const ANCHOR_FADE = 2

/** 1 away from anchors, 0 next to them; one value per detail sample. */
function anchorMask(side: number, span: number, anchors: DetailInput['anchors']): Float32Array {
  const mask = new Float32Array(side * side).fill(1)
  const reach = ANCHOR_CLEAR + ANCHOR_FADE
  for (const { x, z } of anchors) {
    const ax = (x / span + 0.5) * (side - 1), az = (z / span + 0.5) * (side - 1)
    const x0 = Math.max(0, Math.ceil(ax - reach)), x1 = Math.min(side - 1, Math.floor(ax + reach))
    for (let gz = Math.max(0, Math.ceil(az - reach)); gz <= Math.min(side - 1, Math.floor(az + reach)); gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const i = gz * side + gx
        mask[i] = Math.min(mask[i], smoothstep(ANCHOR_CLEAR, reach, Math.hypot(gx - ax, gz - az)))
      }
    }
  }
  return mask
}

/** 1 away from flat cells, 0 on them, fading over one coarse cell; bilinear lookup at grid coordinates. */
function flatMask(side: number, keepFlat: (index: number) => boolean): (gx: number, gz: number) => number {
  const mask = new Float32Array(side * side)
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    let flat = false
    for (let dz = -1; dz <= 1 && !flat; dz++) for (let dx = -1; dx <= 1 && !flat; dx++) {
      const nx = x + dx, nz = z + dz
      flat = nx >= 0 && nz >= 0 && nx < side && nz < side && keepFlat(nz * side + nx)
    }
    mask[z * side + x] = flat ? 0 : 1
  }
  return (gx, gz) => bilinear(mask, side, gx, gz)
}

function bilinear(grid: Float32Array, side: number, gx: number, gz: number): number {
  const ix = Math.min(side - 2, Math.floor(gx)), iz = Math.min(side - 2, Math.floor(gz))
  const fx = gx - ix, fz = gz - iz, i = iz * side + ix
  const top = grid[i] * (1 - fx) + grid[i + 1] * fx
  const bottom = grid[i + side] * (1 - fx) + grid[i + side + 1] * fx
  return top * (1 - fz) + bottom * fz
}

/**
 * The world heights on a side × side grid: bilinear terrain plus the missing noise octaves (two for 513, three for
 * 1025), faded out near the sea line, on flat cells and around anchors. Deterministic for a seed.
 */
export function buildDetail(input: DetailInput, side: number): DetailGrid {
  const { field, seed } = input
  const coarse = field.side, scale = (coarse - 1) / (side - 1)
  const octaves = Math.max(1, Math.round(Math.log2((side - 1) / 256)) + 1)
  const noise = valueNoise(seed + ':detail')
  const mask = flatMask(coarse, input.keepFlat)
  const anchored = anchorMask(side, field.span, input.anchors)
  const heights = new Float32Array(side * side)
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    const gx = x * scale, gz = z * scale, u = x / (side - 1), v = z / (side - 1)
    const base = bilinear(field.heights, coarse, gx, gz)
    let detail = 0, frequency = FIRST_FREQUENCY, amplitude = FIRST_AMPLITUDE
    for (let o = 0; o < octaves; o++) {
      detail += (noise(u * frequency + o * 13.7, v * frequency - o * 7.9) - 0.5) * 2 * amplitude
      frequency *= 2
      amplitude *= 0.5
    }
    const shore = smoothstep(field.sea, field.sea + 0.04, base)
    heights[z * side + x] = clamp01(base + detail * mask(gx, gz) * anchored[z * side + x] * shore)
  }
  return { side, heights }
}
