// Original pixel art for the NPC tile-world sample, drawn in code: an 8-tile ground
// strip (grass, dark grass, flowers, path, sand, shallow water, deep water, stone)
// and a prop sheet with a tree, a bush and a rock.
import { encodePng } from './worldRasters'

export const WORLD_TILE = 32
export const WORLD_TILES = ['grass', 'grass_dark', 'flowers', 'path', 'sand', 'shallow', 'deep', 'stone'] as const
/** Prop regions in props.png as [x, y, w, h]. */
export const WORLD_PROPS = { tree: [0, 0, 64, 96], bush: [64, 64, 32, 32], rock: [96, 64, 32, 32] } as const

type Rgb = readonly [number, number, number]

class Pixels {
  readonly data: Uint8Array
  readonly width: number
  readonly height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.data = new Uint8Array(width * height * 4)
  }
  set(x: number, y: number, c: Rgb, alpha = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    this.data.set([c[0], c[1], c[2], alpha], (y * this.width + x) * 4)
  }
}

/** Small deterministic hash in 0..1 for per-pixel texture. */
function noise(x: number, y: number, salt: number): number {
  const h = Math.imul((Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 2147483647)) ^ 0x9e3779b9, 1274126177) >>> 0
  return ((h ^ (h >>> 16)) & 0xffff) / 0xffff
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(a[i] + (b[i] - a[i]) * t)))) as unknown as Rgb

const BASES: Record<typeof WORLD_TILES[number], [Rgb, Rgb]> = {
  grass: [[96, 156, 74], [112, 172, 84]], grass_dark: [[78, 134, 64], [92, 150, 72]], flowers: [[96, 156, 74], [112, 172, 84]],
  path: [[176, 142, 96], [190, 158, 110]], sand: [[222, 202, 146], [234, 216, 164]], shallow: [[86, 166, 196], [104, 182, 210]],
  deep: [[48, 104, 160], [58, 118, 176]], stone: [[136, 136, 128], [152, 150, 142]],
}

function tileColor(kind: typeof WORLD_TILES[number], x: number, y: number, n: number): Rgb {
  const [a, b] = BASES[kind]
  const color = mix(a, b, n)
  if ((kind === 'grass' || kind === 'grass_dark') && n > 0.93) return mix(color, [44, 92, 40], 0.6)
  if (kind === 'shallow' && (y + Math.round(4 * Math.sin(x / 5))) % 11 === 0) return mix(color, [214, 236, 244], 0.6)
  if (kind === 'deep' && (y + Math.round(3 * Math.sin(x / 6 + 1))) % 13 === 0) return mix(color, [120, 170, 214], 0.5)
  if (kind === 'stone' && (x % 16 === 0 || y % 16 === 0)) return mix(color, [92, 92, 88], 0.7)
  if (kind === 'path' && n < 0.06) return [146, 116, 80]
  return color
}

function drawTile(p: Pixels, index: number): void {
  const kind = WORLD_TILES[index], ox = index * WORLD_TILE
  for (let y = 0; y < WORLD_TILE; y++) for (let x = 0; x < WORLD_TILE; x++) p.set(ox + x, y, tileColor(kind, x, y, noise(x, y, index + 11)))
  if (kind !== 'flowers') return
  for (let k = 0; k < 6; k++) {
    const fx = ox + 3 + Math.floor(noise(k, 1, 3) * 26), fy = 3 + Math.floor(noise(k, 2, 3) * 26)
    const petal: Rgb = k % 2 ? [236, 214, 92] : [232, 128, 164]
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) p.set(fx + dx, fy + dy, petal)
    p.set(fx, fy, [250, 244, 220])
  }
}

function blob(p: Pixels, cx: number, cy: number, rx: number, ry: number, colors: [Rgb, Rgb], salt: number): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    if (d > 1) continue
    const light = (x - cx) / rx * 0.4 - (y - cy) / ry * 0.5 + noise(x, y, salt) * 0.35
    p.set(x, y, d > 0.86 ? [34, 58, 34] : mix(colors[0], colors[1], Math.max(0, Math.min(1, 0.45 + light))))
  }
}

function drawProps(p: Pixels): void {
  for (let y = 60; y < 94; y++) for (let x = 27; x < 37; x++) p.set(x, y, mix([86, 58, 38], [120, 84, 54], (x - 27) / 10))
  blob(p, 32, 38, 28, 30, [[46, 104, 52], [104, 170, 84]], 5)
  blob(p, 22, 28, 12, 11, [[64, 128, 62], [126, 190, 98]], 6)
  blob(p, 80, 82, 14, 11, [[52, 112, 56], [110, 178, 88]], 7)
  for (let y = 70; y < 94; y++) for (let x = 98; x < 126; x++) {
    const d = ((x - 112) / 14) ** 2 + ((y - 84) / 11) ** 2
    if (d <= 1) p.set(x, y, d > 0.8 ? [70, 70, 68] : mix([120, 120, 114], [176, 174, 166], 0.5 - (y - 84) / 22 + noise(x, y, 8) * 0.2))
  }
}

export interface WorldArt { tiles: Uint8Array; props: Uint8Array }

/** tiles.png (8 tiles in one row) and props.png (128 × 96). */
export function worldArt(): WorldArt {
  const tiles = new Pixels(WORLD_TILE * WORLD_TILES.length, WORLD_TILE)
  WORLD_TILES.forEach((_, i) => drawTile(tiles, i))
  const props = new Pixels(128, 96)
  drawProps(props)
  return { tiles: encodePng(tiles.width, tiles.height, 6, 8, tiles.data), props: encodePng(props.width, props.height, 6, 8, props.data) }
}
