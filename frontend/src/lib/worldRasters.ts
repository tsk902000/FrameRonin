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

/** zlib stream made of stored (uncompressed) deflate blocks; the surrounding ZIP compresses it. */
function zlibStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / 65535))
  const out = new Uint8Array(2 + blocks * 5 + data.length + 4)
  out[0] = 0x78; out[1] = 0x01
  let offset = 2
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535, length = Math.min(65535, data.length - start)
    out[offset] = b === blocks - 1 ? 1 : 0
    out[offset + 1] = length & 0xff; out[offset + 2] = length >>> 8
    out[offset + 3] = ~length & 0xff; out[offset + 4] = (~length >>> 8) & 0xff
    out.set(data.subarray(start, start + length), offset + 5)
    offset += 5 + length
  }
  let a = 1, s = 0
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; s = (s + a) % 65521 }
  new DataView(out.buffer).setUint32(offset, ((s << 16) | a) >>> 0)
  return out
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** Encodes raw samples (big-endian for 16-bit) as a PNG with filter type 0 on every row. */
export function encodePng(width: number, height: number, colorType: 0 | 6, bitDepth: 8 | 16, samples: Uint8Array): Uint8Array {
  const rowBytes = width * (colorType === 6 ? 4 : 1) * bitDepth / 8
  if (samples.length !== rowBytes * height) throw new Error('PNG sample count mismatch')
  const raw = new Uint8Array((rowBytes + 1) * height)
  for (let y = 0; y < height; y++) raw.set(samples.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1)
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width); view.setUint32(4, height)
  header[8] = bitDepth; header[9] = colorType
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlibStored(raw)), chunk('IEND', new Uint8Array(0))]
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let offset = 0
  for (const p of parts) { out.set(p, offset); offset += p.length }
  return out
}

/** Bilinear resample of a square grid to size × size, values in [0, 1]. */
export function resampleHeights(heights: Float32Array, side: number, size: number): Float32Array {
  if (size === side) return heights.slice()
  const out = new Float32Array(size * size)
  const scale = (side - 1) / (size - 1)
  for (let z = 0; z < size; z++) {
    const gz = z * scale, iz = Math.min(side - 2, Math.floor(gz)), fz = gz - iz
    for (let x = 0; x < size; x++) {
      const gx = x * scale, ix = Math.min(side - 2, Math.floor(gx)), fx = gx - ix, i = iz * side + ix
      const top = heights[i] * (1 - fx) + heights[i + 1] * fx
      const bottom = heights[i + side] * (1 - fx) + heights[i + side + 1] * fx
      out[z * size + x] = top * (1 - fz) + bottom * fz
    }
  }
  return out
}

export interface Heightmap16 { size: number; values: Uint16Array; r16: Uint8Array; png: Uint8Array }

export function heightmap16(heights: Float32Array, side: number, requested: number): Heightmap16 {
  const size = requested || side
  const values = Uint16Array.from(resampleHeights(heights, side, size), h => Math.round(clamp01(h) * 65535))
  const r16 = new Uint8Array(values.length * 2)
  const big = new Uint8Array(values.length * 2)
  const little = new DataView(r16.buffer), network = new DataView(big.buffer)
  values.forEach((v, i) => { little.setUint16(i * 2, v, true); network.setUint16(i * 2, v, false) })
  return { size, values, r16, png: encodePng(size, size, 0, 16, big) }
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

export function controlPng(world: GeneratedWorld): Uint8Array {
  return encodePng(world.terrain.side, world.terrain.side, 6, 8, controlMap(world))
}

export function biomePng(world: GeneratedWorld): Uint8Array {
  return encodePng(world.terrain.side, world.terrain.side, 0, 8, world.biomes)
}
