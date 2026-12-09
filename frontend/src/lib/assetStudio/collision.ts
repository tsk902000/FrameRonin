/**
 * How a map object meets the characters around it, and the shape that does it.
 *
 * In a top-down RPG only the part of an object that stands on the ground stops a character: a tree blocks at its
 * trunk while its crown is drawn over anyone walking behind it. So a map object carries two settings: what its shape
 * does (`collision`) and where it is drawn relative to characters (`layer`). The shape itself is taken from the
 * sprite's own pixels, so it fits whatever was drawn, and every engine export builds its collision from it.
 */

/** solid: the whole outline blocks. base: only the foot blocks, so characters can walk behind the top. trigger: reports overlaps without blocking. */
export const COLLISIONS = ['solid', 'base', 'trigger', 'none'] as const
export type Collision = typeof COLLISIONS[number]
/** behind: always under characters (a rug). sorted: by its base, like a character (a tree). front: always over them (a chandelier). */
export const LAYERS = ['behind', 'sorted', 'front'] as const
export type Layer = typeof LAYERS[number]

export interface Blocking { collision: Collision; layer: Layer }
export type Point = readonly [x: number, y: number]

/** What a map object needs to say how it blocks: its catalogue id and category, and its size in tiles. */
export interface MapItem { id: string; category: string; tiles?: readonly [width: number, height: number] }

/** A pixel at least this opaque is part of the drawing. */
const SOLID_ALPHA = 128
/** Depth of a base footprint, as a share of a tile. */
const BASE_DEPTH = 0.5
/** Rows at the very bottom of a drawing that count as standing on the ground. */
const GROUND_ROWS = 2
/** A separate piece smaller than this share of the drawing (a spark, a falling leaf) is not part of the body. */
const SPECK = 0.03
const MIN_PIECE = 4
const MAX_POINTS = 12
/** A tile is blocked when the footprint covers this share of it, or this share of the whole footprint lies in it. */
const TILE_COVER = 0.1
const FOOTPRINT_SHARE = 0.25
/** A tile holding at least this share of drawn pixels shows part of the object. */
const DRAWN_TILE = 0.01

/** Draw order among characters: under them, sorted with them by the base, or over them. */
export const LAYER_ORDER: Readonly<Record<Layer, number>> = { behind: -1, sorted: 0, front: 1 }

/** RPG Maker MZ passage flags of tilesets B to E. */
export const PASSABLE = 0x00
export const BLOCKED = 0x0f
export const ABOVE = 0x10

const COLLISION_BY_CATEGORY: Readonly<Record<string, Collision>> = {
  furniture: 'solid', container: 'solid', light: 'base', plant: 'none', tree: 'base', rock: 'solid', decor: 'base', structure: 'solid',
  dungeon: 'trigger',
}

function lookup<T extends string>(lists: Readonly<Record<T, string>>): ReadonlyMap<string, T> {
  return new Map(Object.entries<string>(lists).flatMap(([value, ids]) => ids.split(' ').map(id => [id, value as T] as const)))
}

/** Catalogue objects that differ from their category: bushes block, wall decorations and bridges do not, and so on. */
export const COLLISION_BY_ID = lookup<Collision>({
  solid: 'o0801 o0802 o0806 o0819 o0905 o0906 o0907 o0908 o0920 o1017 o1018 o1115 o1204 o1212 o1213 o1215 o1219 o1409 o1414 o1416 o1417',
  base: 'o0104 o0112 o0113 o0116 o0120 o0206 o0212 o0919 o1110 o1111 o1116 o1302 o1303 o1307 o1313 o1314 o1315 o1316 o1317 o1319 o1320 o1410 o1420',
  trigger: 'o1301 o1306 o1415',
  none: 'o0117 o0803 o0807 o0809 o0810 o0811 o0813 o0814 o1102 o1112 o1206 o1207 o1209 o1210 o1211 o1220 o1309 o1310 o1311 o1312 o1318 o1411 o1412 o1413 o1418 o1419',
})
/** Flat things on the floor or on a wall are drawn under characters; things hanging from above are drawn over them. */
export const LAYER_BY_ID = lookup<Exclude<Layer, 'sorted'>>({
  behind: 'o0117 o0803 o0810 o0916 o0918 o1102 o1207 o1209 o1210 o1309 o1310 o1311 o1312 o1318 o1402 o1403 o1406 o1408 o1411 o1412 o1418 o1419',
  front: 'o0811 o0813 o0814 o1112 o1206 o1413',
})

/**
 * Default collision of a map object. An object of the user's own blocks whole, or at its base when it is at least
 * twice as tall as it is wide. Seen from the side (a platformer), objects that block only at their base become scenery.
 */
export function defaultBlocking(item: MapItem, view: string): Blocking {
  const [width, height] = item.tiles ?? [1, 1]
  const collision = COLLISION_BY_ID.get(item.id) ?? COLLISION_BY_CATEGORY[item.category] ?? (height >= width * 2 ? 'base' : 'solid')
  return { collision: view === 'side' && collision === 'base' ? 'none' : collision, layer: LAYER_BY_ID.get(item.id) ?? 'sorted' }
}

export function readBlocking(value: unknown, item: MapItem): Blocking {
  const stored = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const fallback = defaultBlocking(item, 'topdown')
  return {
    collision: COLLISIONS.find(option => option === stored.collision) ?? fallback.collision,
    layer: LAYERS.find(option => option === stored.layer) ?? fallback.layer,
  }
}

function solidMask(frame: ImageData, alpha = SOLID_ALPHA): Uint8Array {
  const mask = new Uint8Array(frame.width * frame.height)
  for (let p = 0; p < mask.length; p++) mask[p] = frame.data[p * 4 + 3]! >= alpha ? 1 : 0
  return mask
}

/** Marks every pixel of `mask` 8-connected to `seeds`, staying within rows `top` to `bottom`. */
function flood(mask: Uint8Array, width: number, seeds: readonly number[], top: number, bottom: number, seen = new Uint8Array(mask.length)): number[] {
  const kept: number[] = []
  const stack = seeds.filter(p => mask[p] && !seen[p])
  for (const p of stack) seen[p] = 1
  while (stack.length) {
    const p = stack.pop()!
    kept.push(p)
    const x = p % width, y = (p - x) / width
    for (let qy = Math.max(top, y - 1); qy <= Math.min(bottom, y + 1); qy++) {
      for (let qx = Math.max(0, x - 1); qx <= Math.min(width - 1, x + 1); qx++) {
        const q = qy * width + qx
        if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q) }
      }
    }
  }
  return kept
}

/** The drawing's body: every connected piece except specks far smaller than the whole. */
function bodyPixels(mask: Uint8Array, width: number, height: number, total: number): number[] {
  const seen = new Uint8Array(mask.length)
  const pieces: number[][] = []
  for (let p = 0; p < mask.length; p++) if (mask[p] && !seen[p]) pieces.push(flood(mask, width, [p], 0, height - 1, seen))
  const kept = pieces.filter(piece => piece.length >= Math.max(MIN_PIECE, total * SPECK))
  return (kept.length ? kept : pieces).flat()
}

function cross(o: Point, a: Point, b: Point): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
}

/** Convex hull of points (Andrew's monotone chain), clockwise on screen (y down). */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: Point[]) => {
    const out: Point[] = []
    for (const point of list) {
      while (out.length >= 2 && cross(out.at(-2)!, out.at(-1)!, point) <= 0) out.pop()
      out.push(point)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

/** Drops the corners that matter least until the polygon has at most MAX_POINTS corners. */
function simplify(points: Point[]): Point[] {
  const out = [...points]
  while (out.length > MAX_POINTS) {
    let weakest = 0, least = Infinity
    out.forEach((point, index) => {
      const area = Math.abs(cross(out[(index + out.length - 1) % out.length]!, point, out[(index + 1) % out.length]!))
      if (area < least) { least = area; weakest = index }
    })
    out.splice(weakest, 1)
  }
  return out
}

function polygonArea(points: readonly Point[]): number {
  return Math.abs(points.reduce((sum, point, index) => sum + cross([0, 0], point, points[(index + 1) % points.length]!), 0)) / 2
}

/** Convex outline, on pixel edges, of a set of pixels (indices) of a frame `width` wide. */
export function outlineOf(pixels: readonly number[], width: number): Point[] {
  // Each row's outermost pixels are enough for a convex outline; their corners keep it on pixel edges.
  const ends = new Map<number, [number, number]>()
  for (const p of pixels) {
    const x = p % width, y = (p - x) / width
    const span = ends.get(y)
    if (!span) ends.set(y, [x, x])
    else { span[0] = Math.min(span[0], x); span[1] = Math.max(span[1], x) }
  }
  const corners = [...ends].flatMap(([y, [left, right]]): Point[] => [[left, y], [right + 1, y], [left, y + 1], [right + 1, y + 1]])
  const shape = simplify(hull(corners))
  if (shape.length >= 3 && polygonArea(shape) >= 1) return shape
  const xs = corners.map(point => point[0]), ys = corners.map(point => point[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
}

/**
 * Convex outline of the body of a frame: its pixels at least `alpha` opaque, without specks. `pixels` counts them.
 * Null when no pixel is that opaque.
 */
export function bodyOutline(frame: ImageData, alpha: number): { shape: Point[]; pixels: number } | null {
  const pixels = bodyOf(frame, alpha)
  return pixels.length ? { shape: outlineOf(pixels, frame.width), pixels: pixels.length } : null
}

/** The body of a frame as pixel indices: its pixels at least `alpha` opaque, without specks. Empty when there are none. */
export function bodyOf(frame: ImageData, alpha = SOLID_ALPHA): number[] {
  const mask = solidMask(frame, alpha)
  let total = 0
  for (let p = 0; p < mask.length; p++) total += mask[p]!
  return total ? bodyPixels(mask, frame.width, frame.height, total) : []
}

/**
 * The collision shape of one frame (a map object's sprite box), in its pixels with y down: a convex polygon around
 * the whole body, or around the part standing on the ground for `base`. Null when the object has no collision or
 * nothing is drawn.
 */
export function footprint(frame: ImageData, tiles: readonly [number, number], collision: Collision): Point[] | null {
  if (collision === 'none') return null
  if (collision !== 'base') return bodyOutline(frame, SOLID_ALPHA)?.shape ?? null
  const { width, height } = frame
  const mask = solidMask(frame)
  let total = 0
  for (let p = 0; p < mask.length; p++) total += mask[p]!
  if (!total) return null

  // Specks (a spark, a leaf lying below a trunk) are left out before anything else, so they never become the base.
  const pixels = bodyPixels(mask, width, height, total)
  // The foot: what stands on the ground, followed upward through one band. Branches hanging down beside a trunk
  // touch the band but not the ground, so they stay out.
  const body = new Uint8Array(mask.length)
  let bottom = 0
  for (const p of pixels) { body[p] = 1; bottom = Math.max(bottom, Math.floor(p / width)) }
  const depth = Math.max(GROUND_ROWS + 1, Math.round(height / tiles[1] * BASE_DEPTH))
  const top = Math.max(0, bottom + 1 - depth)
  const seeds: number[] = []
  for (let y = Math.max(top, bottom + 1 - GROUND_ROWS); y <= bottom; y++) for (let x = 0; x < width; x++) seeds.push(y * width + x)
  return outlineOf(flood(body, width, seeds, top, bottom), width)
}

function inside(points: readonly Point[], x: number, y: number): boolean {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!, [xj, yj] = points[j]!
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/**
 * RPG Maker MZ passage flag of every tile the object covers, rows from the top: blocked (×) where the footprint
 * stands, drawn above characters (☆) for the parts a character can walk behind or under, passable (○) elsewhere.
 * Triggers stay passable; in RPG Maker an event on that spot does their work.
 */
export function tileFlags(frame: ImageData, tiles: readonly [number, number], blocking: Blocking, shape: readonly Point[] | null): number[][] {
  const [columns, lines] = tiles
  const tileW = frame.width / columns, tileH = frame.height / lines
  const covered = Array.from({ length: lines }, () => new Array<number>(columns).fill(0))
  const drawn = Array.from({ length: lines }, () => new Array<number>(columns).fill(0))
  // Only pixels inside the shape's bounds can be inside the shape.
  const xs = shape?.map(point => point[0]) ?? [], ys = shape?.map(point => point[1]) ?? []
  const [left, right, upper, lower] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let area = 0, bottom = -1
  for (let y = 0; y < frame.height; y++) {
    const line = Math.min(lines - 1, Math.floor(y / tileH))
    for (let x = 0; x < frame.width; x++) {
      const column = Math.min(columns - 1, Math.floor(x / tileW))
      if (frame.data[(y * frame.width + x) * 4 + 3]! >= SOLID_ALPHA) { drawn[line]![column]!++; bottom = y }
      if (shape && x + 0.5 > left && x + 0.5 < right && y + 0.5 > upper && y + 0.5 < lower && inside(shape, x + 0.5, y + 0.5)) {
        covered[line]![column]!++
        area++
      }
    }
  }
  const baseLine = bottom < 0 ? lines - 1 : Math.min(lines - 1, Math.floor(bottom / tileH))
  const blocks = blocking.collision === 'solid' || blocking.collision === 'base'
  const tileArea = tileW * tileH
  return covered.map((row, line) => row.map((cover, column) => {
    if (blocks && cover > 0 && cover >= Math.min(tileArea * TILE_COVER, area * FOOTPRINT_SHARE)) return BLOCKED
    const shows = drawn[line]![column]! >= tileArea * DRAWN_TILE
    if (blocking.layer === 'front') return shows ? ABOVE : PASSABLE
    return blocking.layer === 'sorted' && line < baseLine && shows ? ABOVE : PASSABLE
  }))
}
