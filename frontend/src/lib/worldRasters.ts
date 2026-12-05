// Raster exports: 16-bit heightmaps (R16 and PNG), splat control map and biome index map.
import { slopeAt } from './worldClimate'
import { clamp01 } from './worldNoise'
import { BIOMES, type GeneratedWorld, type WorldField } from './worldTypes'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunkHeader(view: DataView, offset: number, type: string, length: number): void {
  view.setUint32(offset, length)
  for (let i = 0; i < 4; i++) view.setUint8(offset + 4 + i, type.charCodeAt(i))
}

function closeChunk(out: Uint8Array, view: DataView, offset: number, length: number): void {
  view.setUint32(offset + 8 + length, crc32(out.subarray(offset + 4, offset + 8 + length)))
}

const STORED_BLOCK = 65535
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]
/** Bytes that can be summed before the Adler-32 sums must be reduced (zlib's NMAX). */
const ADLER_RUN = 5552

function adler32(): { update: (bytes: Uint8Array) => void; value: () => number } {
  let a = 1, b = 0
  return {
    update(bytes) {
      for (let i = 0; i < bytes.length;) {
        const end = Math.min(bytes.length, i + ADLER_RUN)
        for (; i < end; i++) { a += bytes[i]; b += a }
        a %= 65521
        b %= 65521
      }
    },
    value: () => ((b << 16) | a) >>> 0,
  }
}

/**
 * Encodes a PNG (filter type 0 on every row) straight into one buffer, asking `fillRow` for each row's
 * samples (big-endian for 16-bit). The image data is a zlib stream of stored deflate blocks, so no
 * full-size intermediate copy is made; the surrounding ZIP compresses it.
 */
export function encodePngRows(width: number, height: number, colorType: 0 | 6, bitDepth: 8 | 16, fillRow: (y: number, row: Uint8Array) => void): Uint8Array {
  const rowBytes = width * (colorType === 6 ? 4 : 1) * bitDepth / 8
  const rawLength = (rowBytes + 1) * height
  const zlibLength = 2 + Math.max(1, Math.ceil(rawLength / STORED_BLOCK)) * 5 + rawLength + 4
  const idat = 33, iend = idat + 12 + zlibLength
  const out = new Uint8Array(iend + 12)
  const view = new DataView(out.buffer)
  out.set(PNG_SIGNATURE)
  chunkHeader(view, 8, 'IHDR', 13)
  view.setUint32(16, width); view.setUint32(20, height)
  out[24] = bitDepth; out[25] = colorType
  closeChunk(out, view, 8, 13)
  chunkHeader(view, idat, 'IDAT', zlibLength)
  let cursor = idat + 8, written = 0, blockLeft = 0
  out[cursor++] = 0x78; out[cursor++] = 0x01
  const adler = adler32()
  const row = new Uint8Array(rowBytes + 1)
  for (let y = 0; y < height; y++) {
    fillRow(y, row.subarray(1))
    adler.update(row)
    for (let k = 0; k < row.length;) {
      if (!blockLeft) {
        blockLeft = Math.min(STORED_BLOCK, rawLength - written)
        out.set([written + blockLeft === rawLength ? 1 : 0, blockLeft & 0xff, blockLeft >>> 8, ~blockLeft & 0xff, (~blockLeft >>> 8) & 0xff], cursor)
        cursor += 5
      }
      const n = Math.min(blockLeft, row.length - k)
      out.set(row.subarray(k, k + n), cursor)
      cursor += n; k += n; written += n; blockLeft -= n
    }
  }
  view.setUint32(cursor, adler.value())
  closeChunk(out, view, idat, zlibLength)
  chunkHeader(view, iend, 'IEND', 0)
  closeChunk(out, view, iend, 0)
  return out
}

/** Encodes raw samples (big-endian for 16-bit) as a PNG with filter type 0 on every row. */
export function encodePng(width: number, height: number, colorType: 0 | 6, bitDepth: 8 | 16, samples: Uint8Array): Uint8Array {
  const rowBytes = width * (colorType === 6 ? 4 : 1) * bitDepth / 8
  if (samples.length !== rowBytes * height) throw new Error('PNG sample count mismatch')
  return encodePngRows(width, height, colorType, bitDepth, (y, row) => row.set(samples.subarray(y * rowBytes, (y + 1) * rowBytes)))
}

/** Bilinear sampler of a square grid at an output resolution of size × size, values in [0, 1]. */
function gridSampler(heights: Float32Array, side: number, size: number): (x: number, z: number) => number {
  if (size === side) return (x, z) => heights[z * side + x]
  const scale = (side - 1) / (size - 1)
  return (x, z) => {
    const gz = z * scale, iz = Math.min(side - 2, Math.floor(gz)), fz = gz - iz
    const gx = x * scale, ix = Math.min(side - 2, Math.floor(gx)), fx = gx - ix, i = iz * side + ix
    const top = heights[i] * (1 - fx) + heights[i + 1] * fx
    const bottom = heights[i + side] * (1 - fx) + heights[i + side + 1] * fx
    return top * (1 - fz) + bottom * fz
  }
}

/** Bilinear resample of a square grid to size × size, values in [0, 1]. */
export function resampleHeights(heights: Float32Array, side: number, size: number): Float32Array {
  const sample = gridSampler(heights, side, size)
  const out = new Float32Array(size * size)
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) out[z * size + x] = sample(x, z)
  return out
}

export interface Heightmap16 { size: number; r16: Uint8Array; png: Uint8Array }

/** Heightmap sizes at or above this one get a memory warning before export. */
export const LARGE_HEIGHTMAP = 4096

/** Megabytes of R16 plus 16-bit PNG data a heightmap of this size adds to an export. */
export const heightmapMegabytes = (size: number): number => Math.round(size * size * 4 / 1048576)

/** Little-endian R16 and a 16-bit greyscale PNG, written row by row without full-size float copies. */
export function heightmap16(heights: Float32Array, side: number, requested: number): Heightmap16 {
  const size = requested || side
  const sample = gridSampler(heights, side, size)
  const r16 = new Uint8Array(size * size * 2)
  const little = new DataView(r16.buffer)
  const png = encodePngRows(size, size, 0, 16, (z, row) => {
    for (let x = 0; x < size; x++) {
      const v = Math.round(clamp01(sample(x, z)) * 65535)
      little.setUint16((z * size + x) * 2, v, true)
      row[x * 2] = v >>> 8
      row[x * 2 + 1] = v & 0xff
    }
  })
  return { size, r16, png }
}

const SPLAT: Readonly<Record<typeof BIOMES[number], readonly [number, number, number, number]>> = {
  sea: [0, 0, 0, 1], coast: [0.15, 0, 0, 0.85], grassland: [1, 0, 0, 0], forest: [1, 0, 0, 0],
  plateau: [0.45, 0.55, 0, 0], desert: [0, 0.1, 0, 0.9], snowfield: [0, 0.1, 0.9, 0], volcano: [0, 1, 0, 0],
}

/** RGBA splat weights (grass, rock, snow, sand) per sample, summing to 255. */
export function controlMap(world: GeneratedWorld): Uint8Array {
  const { terrain, biomes, seaLevel, step } = world
  const field: WorldField = { side: terrain.side, span: terrain.span, relief: terrain.relief, step, sea: seaLevel / terrain.relief, heights: terrain.heights }
  const out = new Uint8Array(biomes.length * 4)
  for (let i = 0; i < biomes.length; i++) {
    const base = SPLAT[BIOMES[biomes[i]]]
    const rock = clamp01((slopeAt(field, i) - 0.55) * 1.8)
    const weights = base.map((w, c) => w * (1 - rock) + (c === 1 ? rock : 0))
    const total = weights.reduce((sum, w) => sum + w, 0) || 1
    const bytes = weights.map(w => Math.round(w / total * 255))
    const largest = bytes.indexOf(Math.max(...bytes))
    bytes[largest] += 255 - bytes.reduce((sum, b) => sum + b, 0)
    out.set(bytes, i * 4)
  }
  return out
}

export function biomePng(world: GeneratedWorld): Uint8Array {
  return encodePng(world.terrain.side, world.terrain.side, 0, 8, world.biomes)
}
