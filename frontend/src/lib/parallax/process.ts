import { SheetError } from '../assetStudio/process'
import type { Rgb } from '../effectMatte'
import { cropImageData, imageDataToCanvas, readImageFile } from '../imageFileInput'
import { downsampleModeCrisp } from '../pixelScale'
import { context2d, newCanvas } from '../spriteCanvas'
import { horizontalSeam, mirrorRepeat, overlapEnds, type JoinedStrip } from '../textureSeams'
import type { LayerKind, WrapMode } from './types'

/**
 * From a generated sheet to layers: the sheet is cut into its strips, the screen colour behind standing and floating
 * layers becomes transparency, and every strip is scaled to the height of the game view with hard pixel edges.
 */

const MAX_SOURCE_MB = 40
/** Smallest strip, in source pixels, that can hold a layer. */
const MIN_STRIP = 16
/** A pixel at least this opaque is part of the drawing. */
const VISIBLE_ALPHA = 128
/** An image with this share of see-through pixels is already cut out and has no screen to remove. */
const CLEAR_SHEET = 0.01
/** How far (RGB distance) the screen a model painted may be from the colour it was asked for. */
const KEY_SEARCH = 110
/** Pixels this close to the measured screen colour are screen. */
const KEY_DISTANCE = 72
/** The screen is there when at least this share of the image shows it. */
const KEY_PRESENT = 0.02
/** A screen tinted at least this strongly leaves a tinted fringe on outlines, which is cleared too. */
const TINTED_KEY = 60
const FRINGE_TINT = 30
/** Cosine between two tints that counts as the same hue. */
const SAME_HUE = 0.92
/** Pixels of fringe cleared around a drawing, in the generated image's pixels. */
const FRINGE_DEPTH = 2
/** How deep into a drawing's rim, as a share of the strip's height, the screen's colour is looked for, within these limits in pixels. */
const SPILL_REACH = 0.012
const SPILL_MIN_REACH = 2
const SPILL_MAX_REACH = 6
/** A rim pixel holding at least this share of the screen's colour is a mix of the two; from SPILL_SCREEN on it is screen. */
const SPILL_MIX = 0.15
const SPILL_SCREEN = 0.6
/** How far (RGB distance) a mix may lie from the straight line between the screen's colour and the pixel inside it. */
const SPILL_FIT = 24
/**
 * The same for a mix with a darker shade of that pixel, which has one more thing to fit with and so must fit closer.
 * The two colours must also differ in hue: their directions at least this far apart (sine squared of the angle).
 * And the shade must keep at least SHADE_DARKEST of the pixel's brightness: a darker one holds too little of the
 * pixel to be an outline of it, and is the screen's colour dimmed by anything at all.
 */
const SHADE_FIT = 12
const SHADE_APART = 0.02
const SHADE_DARKEST = 0.25
/** Share of the screen's tint a pixel in the screen's hue holds when it is the screen showing through. */
const SCREEN_TINT = 0.4
/**
 * A patch in the screen's hue of up to this many pixels of the generated image can be a gap the screen shows through;
 * a larger one was drawn. Ten pixels each way: between the boughs of a forest such gaps ran to 90 pixels. The limit
 * is in the image's own pixels and does not grow with the strip.
 */
const GAP_PIXELS = 100
/** Such a gap holds a pixel with at least this share of the screen's tint: as much screen as drawing. */
const GAP_SCREEN = 0.5
/** A line of the drawing up to this many pixels across is all rim: cleared like a body's fringe it would break into dashes. */
const THIN_LINE = 4
/** The pixel's eight neighbours in turn around it. Half a turn on lies the opposite one, so the first four are the four lines through a pixel. */
const RING: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const HALF_TURN = 4
/** How deep the pixels beside a cleared one lie in a drawing. */
const RIM = 1
/** The pixel's eight neighbours as column and row steps: the four beside it first. */
const AROUND: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
/** How far from its even position a strip edge is looked for, as a share of a strip. */
const SNAP_REACH = 0.12
/** A row is screen when this share of it is, and drawn when no more than DRAWN_ROW is. */
const SCREEN_ROW = 0.6
const DRAWN_ROW = 0.4
/** Rows at a strip's top and bottom, as a share of it, cleared of what the strips beside it spilled in. */
const EDGE_CLEAR = 0.015
/** Rows at a strip's bottom, as a share of it, that take the pixel above them when the model left them empty. */
const BOTTOM_FILL = 0.05
/**
 * The lowest rows of a strip, which a model blends the screen of the strip below into. A row is such a blend when at
 * least BLEND_ROW of its pixels hold at least BLEND_MIX of the screen's colour mixed into the pixel above them.
 */
const BLEND_ROWS = 2
const BLEND_MIX = 0.1
const BLEND_ROW = 0.5
/** Below this scale a strip is reduced with the crisp block sampler; above it, with nearest neighbour. */
const CRISP_BELOW = 0.87
/** A layer with fewer visible pixels than this share is empty. */
const EMPTY_SHARE = 0.005
/** A standing or floating layer with more visible pixels than this share has no see-through part. */
const SOLID_SHARE = 0.95

export function hexRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function distance(data: Uint8ClampedArray, i: number, colour: Rgb): number {
  return Math.hypot(data[i]! - colour[0], data[i + 1]! - colour[1], data[i + 2]! - colour[2])
}

function isScreen(data: Uint8ClampedArray, i: number, key: Rgb): boolean {
  return data[i + 3]! >= VISIBLE_ALPHA && distance(data, i, key) <= KEY_DISTANCE
}

/** Share of the image's pixels that are part of a drawing. */
export function visibleShare(image: ImageData): number {
  let visible = 0
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i]! >= VISIBLE_ALPHA) visible++
  return visible / (image.width * image.height)
}

/** Mean colour of the sampled pixels within `reach` of `colour`, and the share of the samples they make up. */
function meanNear(image: ImageData, colour: Rgb, reach: number): { mean: Rgb; share: number } {
  const { data, width, height } = image
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 256))
  const sum = [0, 0, 0]
  let found = 0, total = 0
  for (let y = 0; y < height; y += stride) for (let x = 0; x < width; x += stride) {
    const i = (y * width + x) * 4
    total++
    if (data[i + 3]! < VISIBLE_ALPHA || distance(data, i, colour) > reach) continue
    found++
    for (let channel = 0; channel < 3; channel++) sum[channel]! += data[i + channel]!
  }
  const mean = sum.map(value => Math.round(value / Math.max(1, found))) as Rgb
  return { mean, share: found / total }
}

/**
 * The screen colour the model really painted, which is rarely the exact colour it was asked for: the mean of the
 * pixels near the asked colour, taken again around that mean. Null when the image shows no such screen.
 */
export function measureKey(image: ImageData, asked: Rgb): Rgb | null {
  const first = meanNear(image, asked, KEY_SEARCH)
  return first.share >= KEY_PRESENT ? meanNear(image, first.mean, KEY_DISTANCE).mean : null
}

/**
 * The rows where the sheet's strips begin and end. Strips are meant to be equally tall, but a model rarely divides
 * an image exactly, so the top of a cut-out layer is moved to where its screen really begins: the nearest row that
 * is mostly screen under a row that is mostly drawn.
 */
export function stripEdges(image: ImageData, kinds: readonly LayerKind[], key: Rgb | null): number[] {
  const { width, height, data } = image
  const strip = height / kinds.length
  const stride = Math.max(1, Math.floor(width / 256))
  const reach = Math.round(strip * SNAP_REACH)
  const screenShare = (y: number): number => {
    let screen = 0, total = 0
    for (let x = 0; x < width; x += stride) {
      total++
      if (key && isScreen(data, (y * width + x) * 4, key)) screen++
    }
    return screen / total
  }
  return Array.from({ length: kinds.length + 1 }, (_, index) => {
    const even = Math.round(index * strip)
    if (!key || index === 0 || index === kinds.length || kinds[index] === 'fill') return even
    for (let away = 0; away <= reach; away++) for (const y of away ? [even - away, even + away] : [even]) {
      if (y >= 2 && y < height && screenShare(y) >= SCREEN_ROW && Math.min(screenShare(y - 1), screenShare(y - 2)) <= DRAWN_ROW) return y
    }
    return even
  })
}

/** How strongly a colour is tinted, and how much of that tint runs along the screen's own hue. */
interface Tint { size: number; along: number }

/** The size of the screen's own tint, and the tint of the pixel at a data offset measured against it. */
interface TintMeter { size: number; of: (i: number) => Tint }

/** Measures pixels against the screen's tint; null when the screen is too grey to be told from a drawing by its hue. */
function tintMeter(data: Uint8ClampedArray, key: Rgb): TintMeter | null {
  const grey = (key[0] + key[1] + key[2]) / 3
  const tint = [key[0] - grey, key[1] - grey, key[2] - grey] as const
  const size = Math.hypot(...tint)
  if (size < TINTED_KEY) return null
  return {
    size,
    of: i => {
      const level = (data[i]! + data[i + 1]! + data[i + 2]!) / 3
      const own = [data[i]! - level, data[i + 1]! - level, data[i + 2]! - level] as const
      return { size: Math.hypot(...own), along: (own[0] * tint[0] + own[1] * tint[1] + own[2] * tint[2]) / size }
    },
  }
}

/** True for a pixel tinted in the screen's own hue, however much of that tint it holds. */
function screenHued(meter: TintMeter, i: number): boolean {
  const own = meter.of(i)
  return own.size >= FRINGE_TINT && own.along / own.size >= SAME_HUE
}

/** True for a pixel in the screen's own hue that holds much of its tint: the screen showing through, dulled by what is around it. */
function mostlyScreen(meter: TintMeter, i: number): boolean {
  const own = meter.of(i)
  return own.size >= FRINGE_TINT && own.along / own.size >= SAME_HUE && own.along >= meter.size * SCREEN_TINT
}

/**
 * True for the pixel a thin line is kept by. Across one of the four lines through it the drawing is at most THIN_LINE
 * pixels wide there, the pixel is more ink than screen, and no pixel of that crossing holds less of the screen. The
 * drawing must also run on to both sides of the crossing, which tells a line from a speck, from a line's last pixel
 * and from the blend over the tip of a body. `share` gives the share of the screen's tint a pixel holds.
 */
function lineCore(clear: Uint8Array, width: number, height: number, p: number, share: (q: number) => number): boolean {
  const x = p % width, y = (p - x) / width, own = share(p)
  if (own >= SPILL_SCREEN) return false
  /**
   * The pixel at a place, or -1 above and below the strip. A layer repeats sideways, so past its left and right edge
   * the strip goes on as its edge column. That keeps a line that reaches the edge whole and still clears a speck
   * there; a line running along the edge column itself reads as a wide band and is cleared like any fringe.
   */
  const at = (nx: number, ny: number): number => ny < 0 || ny >= height ? -1 : ny * width + Math.min(width - 1, Math.max(0, nx))
  const drawn = (q: number): boolean => q >= 0 && !clear[q]
  /** Pixels of the drawing beyond this one, one way along a line; Infinity when one of them holds less of the screen. */
  const beyond = (turn: number): number => {
    const [dx, dy] = RING[turn]!
    for (let step = 1; step <= THIN_LINE; step++) {
      const q = at(x + dx * step, y + dy * step)
      if (!drawn(q)) return step - 1
      if (share(q) < own) return Infinity
    }
    return THIN_LINE
  }
  /** True when one of the three neighbours between a crossing's two ends, on the side after `turn`, is part of the drawing. */
  const runsOn = (turn: number): boolean => {
    for (let step = 1; step < HALF_TURN; step++) {
      const [dx, dy] = RING[(turn + step) % RING.length]!
      if (drawn(at(x + dx, y + dy))) return true
    }
    return false
  }
  for (let turn = 0; turn < HALF_TURN; turn++) {
    if (1 + beyond(turn) + beyond(turn + HALF_TURN) <= THIN_LINE && runsOn(turn) && runsOn(turn + HALF_TURN)) return true
  }
  return false
}

/**
 * Marks pixels beside cleared ones that are tinted like the screen: the blend a model paints along an outline. A wire,
 * an antenna or a railing is all outline, so its blend is the line itself: the pixel each crossing of such a line is
 * kept by stays, and `inkThinLines` sees to its colour. A pixel once kept is not judged again when its neighbours go.
 * Returns the pixels thin lines were kept by.
 */
function clearFringe(data: Uint8ClampedArray, clear: Uint8Array, width: number, height: number, key: Rgb): ReadonlySet<number> {
  const kept = new Set<number>()
  const meter = tintMeter(data, key)
  if (!meter) return kept
  const share = (p: number): number => meter.of(p * 4).along / meter.size
  for (let pass = 0; pass < FRINGE_DEPTH; pass++) {
    const found: number[] = []
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const p = y * width + x
      if (clear[p] || kept.has(p)) continue
      const beside = (x > 0 && clear[p - 1]) || (x < width - 1 && clear[p + 1]) || (y > 0 && clear[p - width]) || (y < height - 1 && clear[p + width])
      if (!beside || !screenHued(meter, p * 4)) continue
      if (lineCore(clear, width, height, p, share)) kept.add(p)
      else found.push(p)
    }
    if (!found.length) return kept
    for (const p of found) clear[p] = 1
  }
  return kept
}

/** How many pixels each visible pixel lies from the nearest cleared one, counted up to `reach` + 1; 0 for cleared pixels. */
function rimDepth(clear: Uint8Array, width: number, reach: number): Uint8Array {
  const depth = new Uint8Array(clear.length).fill(reach + 1)
  let ring: number[] = []
  for (let p = 0; p < clear.length; p++) if (clear[p]) { depth[p] = 0; ring.push(p) }
  for (let step = 1; step <= reach && ring.length; step++) {
    const next: number[] = []
    for (const p of ring) {
      const x = p % width
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q < 0 || q >= clear.length || depth[q]! <= step) continue
        depth[q] = step
        next.push(q)
      }
    }
    ring = next
  }
  return depth
}

/** Reading pixel `i` as the screen's colour mixed into pixel `j`: the share of screen in it. */
function mixShare(data: Uint8ClampedArray, i: number, j: number, key: Rgb): number {
  const r = key[0] - data[j]!, g = key[1] - data[j + 1]!, b = key[2] - data[j + 2]!
  return ((data[i]! - data[j]!) * r + (data[i + 1]! - data[j + 1]!) * g + (data[i + 2]! - data[j + 2]!) * b) / Math.max(1, r * r + g * g + b * b)
}

/** How far pixel `i` lies from the colour that `share` of screen mixed into pixel `j` would give. */
function mixOff(data: Uint8ClampedArray, i: number, j: number, key: Rgb, share: number): number {
  const mixed = (channel: number) => data[j + channel]! + share * (key[channel]! - data[j + channel]!)
  return Math.hypot(data[i]! - mixed(0), data[i + 1]! - mixed(1), data[i + 2]! - mixed(2))
}

/** A pixel read as the screen's colour mixed into a shade of another pixel: the screen's share, that pixel's share and how far off the fit is. */
interface ShadeMix { share: number; rest: number; off: number }

/**
 * Reading pixel `i` as the screen's colour mixed into pixel `j` or a darker shade of it: an outline, darker than what
 * it surrounds. Null when it is no such mix, and when pixel `j` is black or in the screen's own colour, which leaves
 * nothing to tell the two shares apart by.
 */
function shadeMix(data: Uint8ClampedArray, i: number, j: number, key: Rgb): ShadeMix | null {
  const [kr, kg, kb] = key
  const pr = data[i]!, pg = data[i + 1]!, pb = data[i + 2]!, qr = data[j]!, qg = data[j + 1]!, qb = data[j + 2]!
  const kk = kr * kr + kg * kg + kb * kb, qq = qr * qr + qg * qg + qb * qb, kq = kr * qr + kg * qg + kb * qb
  const apart = kk * qq - kq * kq
  if (apart <= SHADE_APART * kk * qq) return null
  const pk = pr * kr + pg * kg + pb * kb, pq = pr * qr + pg * qg + pb * qb
  const share = (pk * qq - pq * kq) / apart, rest = (pq * kk - pk * kq) / apart
  // More of the two together than a whole pixel is lighter than any mix: the drawing's own highlight.
  if (share < SPILL_MIX || rest < SHADE_DARKEST * (1 - share) || share + rest > 1) return null
  const off = Math.hypot(pr - share * kr - rest * qr, pg - share * kg - rest * qg, pb - share * kb - rest * qb)
  return off <= SHADE_FIT ? { share, rest, off } : null
}

/** The pixels around a pixel that lie inside the image. */
function around(width: number, height: number, p: number): number[] {
  const x = p % width, y = (p - x) / width
  return RING.flatMap(([dx, dy]) => {
    const nx = x + dx, ny = y + dy
    return nx < 0 || nx >= width || ny < 0 || ny >= height ? [] : [ny * width + nx]
  })
}

/** The pixels of the drawing reached from `p` in at most `steps` steps through the drawing, nearest first; `p` itself is left out. */
function joinedTo(clear: Uint8Array, width: number, p: number, steps: number): number[] {
  const seen = new Set([p])
  const found: number[] = []
  let ring = [p]
  for (let step = 0; step < steps && ring.length; step++) {
    const next: number[] = []
    for (const from of ring) {
      const x = from % width
      for (let turn = 0; turn < RING.length; turn++) {
        const nx = x + RING[turn]![0], q = from + RING[turn]![1] * width + RING[turn]![0]
        if (nx < 0 || nx >= width || q < 0 || q >= clear.length || clear[q] || seen.has(q)) continue
        seen.add(q)
        next.push(q)
      }
    }
    found.push(...next)
    ring = next
  }
  return found
}

/**
 * Clears the screen where it shows through a small gap in the drawing, as between the leaves or boughs of a tree. A model blurs
 * such a gap, so it is too dull to pass for the screen and often too deep for an outline's fringe to reach. A gap is a
 * patch of joined pixels in the screen's hue, no more than GAP_PIXELS of them, of which one is at least as much screen
 * as drawing. A larger patch was drawn in that hue, a fainter one is a detail such as a flower, a patch holding a pixel
 * a thin line is kept by (`lines`) is part of that line, and one the strip's left or right edge cuts off may be larger
 * than it shows: all four stay. The one cut-off patch that is judged like any other is the one with open screen beside
 * it at the strip's other end: a layer repeats sideways, so that screen runs on into the patch and its size is known.
 * A model leaves such a sliver of screen on a sheet's last column. An image of one's own is a layer too and is read the
 * same way. A small bright detail drawn in the screen's own colour cannot be told from a gap and goes too, which is why
 * the prompt keeps that colour out of the drawings. `clearSpill` then sees to the gap's rim.
 */
function clearGaps(data: Uint8ClampedArray, clear: Uint8Array, width: number, key: Rgb, lines: ReadonlySet<number>): void {
  const meter = tintMeter(data, key)
  if (!meter) return
  const taken = new Uint8Array(clear.length)
  /** Takes a pixel of the drawing in the screen's hue into the patch being gathered; false when it is none, or already in a patch. */
  const take = (p: number): boolean => {
    if (taken[p] || clear[p] || !screenHued(meter, p * 4)) return false
    taken[p] = 1
    return true
  }
  /** True when a pixel on the strip's left or right edge column has open screen beside it at the strip's other end. */
  const meetsScreen = (p: number): boolean => {
    const x = p % width
    if (x !== 0 && x !== width - 1) return false
    const across = x === 0 ? p + width - 1 : p - width + 1
    return [across - width, across, across + width].some(q => q >= 0 && q < clear.length && clear[q] === 1)
  }
  const gaps: number[][] = []
  for (let start = 0; start < clear.length; start++) {
    if (!take(start)) continue
    // The whole patch is walked, however large, so that no part of a large one starts a patch of its own.
    const patch = [start]
    let cut = false
    for (let at = 0; at < patch.length; at++) {
      const p = patch[at]!, x = p % width
      cut ||= x === 0 || x === width - 1
      for (let turn = 0; turn < RING.length; turn++) {
        const nx = x + RING[turn]![0], q = p + RING[turn]![1] * width + RING[turn]![0]
        if (nx >= 0 && nx < width && q >= 0 && q < clear.length && take(q)) patch.push(q)
      }
    }
    if ((cut && !patch.some(meetsScreen)) || patch.length > GAP_PIXELS || patch.some(p => lines.has(p))) continue
    if (patch.some(p => meter.of(p * 4).along >= meter.size * GAP_SCREEN)) gaps.push(patch)
  }
  for (const p of gaps.flat()) clear[p] = 1
}

/** The thin pixels of a drawing, marked 1: rim pixels with no neighbour deeper in the drawing than the rim. */
function thinPixels(clear: Uint8Array, width: number, height: number): Uint8Array {
  const depth = rimDepth(clear, width, RIM)
  const thin = new Uint8Array(clear.length)
  for (let p = 0; p < clear.length; p++) if (depth[p] === RIM && around(width, height, p).every(q => depth[q]! <= RIM)) thin[p] = 1
  return thin
}

/**
 * Gives thin lines their ink back. A blend is told by a pixel deeper in the drawing, and a line a pixel or two across
 * has none. A pixel of such a line is measured against the pixels it is joined to within THIN_LINE steps: when it is a
 * mix of the screen and one of them, it takes the colour of the one holding the least of the screen's tint, a colour
 * the line already has. A pixel that took ink is ink to the pixels joined to it in turn, so a wire the screen is
 * blended into from end to end takes the colour of the post it hangs from. A pixel no ink reaches keeps the colour it
 * was drawn in, whatever of the screen is in it: that cannot be told from ink in the screen's own hue, and a guess
 * would be a colour nobody drew. Nothing is cleared here.
 */
function inkThinLines(data: Uint8ClampedArray, clear: Uint8Array, width: number, height: number, key: Rgb): void {
  const meter = tintMeter(data, key)
  if (!meter) return
  const share = (p: number): number => meter.of(p * 4).along / meter.size
  const joined = (p: number): number[] => joinedTo(clear, width, p, THIN_LINE)
  /** The thin pixels that have taken no ink yet. */
  const waiting = thinPixels(clear, width, height)
  /** Among `sources`, the pixel holding the least of the screen that `p` is a mix of the screen with; -1 when there is none. */
  const ink = (p: number, sources: readonly number[]): number => {
    let best = -1, least = share(p)
    for (const q of sources) {
      if (share(q) >= least) continue
      const mix = mixShare(data, p * 4, q * 4, key)
      if (mix < SPILL_MIX || mixOff(data, p * 4, q * 4, key, mix) > SPILL_FIT) continue
      best = q
      least = share(q)
    }
    return best
  }
  /** Gives each pixel the ink found among the pixels offered to it and returns those that took some. They change together, so none is measured against a pixel of its own round. */
  const round = (offers: Iterable<readonly [number, readonly number[]]>): number[] => {
    const found: { p: number; colour: number[] }[] = []
    for (const [p, sources] of offers) {
      const from = ink(p, sources)
      if (from >= 0) found.push({ p, colour: [...data.subarray(from * 4, from * 4 + 3)] })
    }
    for (const { p, colour } of found) {
      data.set(colour, p * 4)
      waiting[p] = 0
    }
    return found.map(({ p }) => p)
  }
  const everything = function* (): Generator<[number, number[]]> {
    for (let p = 0; p < waiting.length; p++) if (waiting[p]) yield [p, joined(p)]
  }
  let fresh = round(everything())
  // From then on only a pixel that just took ink is new, so it alone is offered to the waiting pixels joined to it.
  // A pixel takes ink once, so the rounds end when the ink has run as far along every line as it fits.
  while (fresh.length) {
    const offers = new Map<number, number[]>()
    for (const from of fresh) for (const p of joined(from)) {
      if (!waiting[p]) continue
      const sources = offers.get(p)
      if (sources) sources.push(from)
      else offers.set(p, [from])
    }
    fresh = round(offers)
  }
}

/** What a rim pixel is a mix of: the deeper pixel, the screen's share, how dark a shade of that pixel (1: as it is) and how far off the fit is. */
interface RimMix { from: number; share: number; shade: number; off: number }

/**
 * Takes the screen's colour out of a drawing's rim. A model blends the screen into the outline, and what it blends
 * with turns the hue, so the blend is pink on a leaf, violet on a shadow and teal on a night wall: not the screen's
 * own tint. A rim pixel is such a blend when its colour lies between the screen's and that of a pixel deeper in the
 * drawing; it then takes that pixel's colour, or is cleared when it is mostly screen. An outline is darker than what
 * it surrounds, so a rim pixel is a blend too when it is the screen mixed into a darker shade of the deeper pixel;
 * it then takes that shade, which keeps the outline. A rim that differs from the drawing in any other way is the
 * drawing's own shading and stays, so a scene painted in the screen's hues keeps its outlines. Shading that happens
 * to run towards the screen's colour cannot be told from a blend and is flattened too, no deeper than `reach`.
 */
function clearSpill(data: Uint8ClampedArray, clear: Uint8Array, width: number, height: number, key: Rgb, reach: number): void {
  const depth = rimDepth(clear, width, reach)
  /** The deeper neighbour the pixel is the closest mix with, a mix with the pixel as it is before one with a shade of it; null when it is a mix with none. */
  const source = (p: number): RimMix | null => {
    const x = p % width, y = (p - x) / width
    let best: RimMix | null = null, dark: RimMix | null = null
    for (const [dx, dy] of AROUND) {
      const nx = x + dx, ny = y + dy, q = ny * width + nx
      if (nx < 0 || nx >= width || ny < 0 || ny >= height || clear[q] || depth[q]! <= depth[p]!) continue
      const share = mixShare(data, p * 4, q * 4, key)
      const off = share < SPILL_MIX ? Infinity : mixOff(data, p * 4, q * 4, key, share)
      if (off <= SPILL_FIT) {
        if (!best || off < best.off) best = { from: q, share, shade: 1, off }
        continue
      }
      const shaded = best ? null : shadeMix(data, p * 4, q * 4, key)
      if (shaded && (!dark || shaded.off < dark.off)) dark = { from: q, share: shaded.share, shade: shaded.rest / (1 - shaded.share), off: shaded.off }
    }
    return best ?? dark
  }
  /** The colour a mixed pixel takes; null for one that is mostly screen. */
  const colourOf = (mix: RimMix): number[] | null =>
    mix.share >= SPILL_SCREEN ? null : [...data.subarray(mix.from * 4, mix.from * 4 + 3)].map(value => Math.round(value * mix.shade))
  for (let pass = 0; pass < reach; pass++) {
    const found: { p: number; colour: number[] | null }[] = []
    for (let p = 0; p < clear.length; p++) {
      if (clear[p] || depth[p]! > reach) continue
      const mix = source(p)
      if (mix) found.push({ p, colour: colourOf(mix) })
    }
    if (!found.length) return
    for (const { p, colour } of found) {
      if (colour) data.set(colour, p * 4)
      else clear[p] = 1
    }
  }
}

/**
 * The strip with its screen made transparent and every other pixel fully opaque, so outlines stay hard. Without a
 * key (an image that is already cut out) only soft edges are hardened.
 */
export function cutKey(strip: ImageData, key: Rgb | null): ImageData {
  const { width, height } = strip
  const data = new Uint8ClampedArray(strip.data)
  const clear = new Uint8Array(width * height)
  for (let p = 0; p < clear.length; p++) if (data[p * 4 + 3]! < VISIBLE_ALPHA || (key && isScreen(data, p * 4, key))) clear[p] = 1
  // Only a tinted screen can be told from the drawing's own shading.
  if (key && tintMeter(data, key)) {
    const lines = clearFringe(data, clear, width, height, key)
    clearGaps(data, clear, width, key, lines)
    inkThinLines(data, clear, width, height, key)
    const reach = Math.min(SPILL_MAX_REACH, Math.max(SPILL_MIN_REACH, Math.round(height * SPILL_REACH)))
    clearSpill(data, clear, width, height, key, reach)
  }
  for (let p = 0; p < clear.length; p++) {
    if (clear[p]) data.fill(0, p * 4, p * 4 + 4)
    else data[p * 4 + 3] = 255
  }
  return new ImageData(data, width, height)
}

/** True for a row most of whose pixels are the screen's colour mixed into the pixel above them: the strip below, blended in. */
function blendedRow(data: Uint8ClampedArray, width: number, y: number, key: Rgb): boolean {
  let pairs = 0, mixes = 0
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, above = i - width * 4
    if (data[i + 3]! < VISIBLE_ALPHA || data[above + 3]! < VISIBLE_ALPHA) continue
    pairs++
    const share = mixShare(data, i, above, key)
    if (share >= BLEND_MIX && mixOff(data, i, above, key, share) <= SPILL_FIT) mixes++
  }
  return mixes > 0 && mixes >= pairs * BLEND_ROW
}

/**
 * Tidies the edges of a strip, where the strips beside it spill in. Cut-out layers lose a thin band at the top (and
 * floating ones at the bottom). Backdrops and standing layers must reach the bottom edge, so pixels the model left
 * empty in the lowest rows take the pixel above them, and so do pixels there that show the screen of the strip below:
 * ones in the screen's hue under a pixel that is not. A band painted in that hue all the way down is the drawing's own.
 * The screen below is also blended into the last rows too faintly to keep its hue; such a row is told by nearly all of
 * it leaning to the screen from the row above, and takes that row. A band the drawing starts right there goes with it.
 */
export function settleStrip(strip: ImageData, kind: LayerKind, key: Rgb | null): ImageData {
  const { width, height } = strip
  const data = new Uint8ClampedArray(strip.data)
  const margin = Math.max(1, Math.round(height * EDGE_CLEAR))
  if (kind !== 'fill') data.fill(0, 0, margin * width * 4)
  if (kind === 'float') data.fill(0, (height - margin) * width * 4)
  else {
    const meter = key && tintMeter(data, key)
    // The strip below starts with its screen, which a model blends into this strip's last row: too dull to be keyed.
    const screenLike = (i: number) => !!meter && data[i + 3]! >= VISIBLE_ALPHA && mostlyScreen(meter, i)
    const spilled = (i: number) => screenLike(i) && !screenLike(i - width * 4)
    const empty = (i: number) => (kind === 'fill' ? !!key && isScreen(data, i, key) : data[i + 3] === 0) || spilled(i)
    const drawn = (i: number) => data[i + 3]! >= VISIBLE_ALPHA
    for (let y = Math.max(1, height - Math.round(height * BOTTOM_FILL)); y < height; y++) {
      // Rows are settled from the top down, so a blended row is measured against a row that is already clean.
      const blended = !!key && !!meter && y >= height - BLEND_ROWS && blendedRow(data, width, y, key)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4, above = i - width * 4
        if (empty(i) || (blended && drawn(i) && drawn(above))) data.copyWithin(i, above, above + 4)
      }
    }
  }
  return new ImageData(data, width, height)
}

/** The image at a new height, its width following: crisp block sampling when it shrinks, nearest neighbour when it grows. */
export function scaleToHeight(image: ImageData, height: number): ImageData {
  if (image.height === height) return image
  const scale = height / image.height
  const width = Math.max(1, Math.round(image.width * scale))
  let out: ImageData
  if (scale < CRISP_BELOW) out = downsampleModeCrisp(image.data, image.width, 0, 0, image.width, image.height, width, height)
  else {
    const ctx = context2d(newCanvas(width, height))
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(imageDataToCanvas(image), 0, 0, width, height)
    out = ctx.getImageData(0, 0, width, height)
  }
  // Pixel art has no soft edges: a pixel is there or it is not.
  for (let i = 3; i < out.data.length; i += 4) {
    if (out.data[i]! < VISIBLE_ALPHA) out.data.fill(0, i - 3, i + 1)
    else out.data[i] = 255
  }
  return out
}

/** What the clean-up found: layers the model left empty, and cut-out layers that came back without a see-through part. */
export interface LayerReport {
  empty: number[]
  solid: number[]
}

export interface SheetLayers {
  layers: ImageData[]
  report: LayerReport
}

/** The layers of a sheet whose strips are listed in `kinds` from the top, each as tall as the view. */
export function splitSheet(source: ImageData, kinds: readonly LayerKind[], viewHeight: number, background: string): SheetLayers {
  const key = visibleShare(source) <= 1 - CLEAR_SHEET ? null : measureKey(source, hexRgb(background))
  const edges = stripEdges(source, kinds, key)
  const layers = kinds.map((kind, index) => {
    const strip = cropImageData(source, { x: 0, y: edges[index]!, w: source.width, h: edges[index + 1]! - edges[index]! })
    return scaleToHeight(settleStrip(kind === 'fill' ? strip : cutKey(strip, key), kind, key), viewHeight)
  })
  const shares = layers.map(visibleShare)
  return {
    layers,
    report: {
      empty: shares.flatMap((share, index) => share < EMPTY_SHARE ? [index] : []),
      solid: shares.flatMap((share, index) => kinds[index] !== 'fill' && share > SOLID_SHARE ? [index] : []),
    },
  }
}

async function readSource(file: File, strips: number): Promise<ImageData> {
  const source = await readImageFile(file, MAX_SOURCE_MB).catch(() => { throw new SheetError('decode') })
  if (source.width < MIN_STRIP || source.height < strips * MIN_STRIP) throw new SheetError('small')
  return source
}

/** Reads a generated or imported sheet and splits it into its layers. */
export async function readSheet(raw: File, kinds: readonly LayerKind[], viewHeight: number, background: string): Promise<SheetLayers> {
  return splitSheet(await readSource(raw, kinds.length), kinds, viewHeight, background)
}

export interface ReadLayer {
  image: ImageData
  /** A layer without a see-through part is a backdrop. */
  kind: LayerKind
}

/**
 * Layers from the user's own images, one image per layer, back to front. The tallest image becomes as tall as the
 * view and the others keep their size against it, so a low ground strip stays low. An image on the screen colour is
 * cut out; one that is already transparent is used as it is.
 */
export async function readLayers(files: readonly File[], viewHeight: number, background: string): Promise<ReadLayer[]> {
  const sources = await Promise.all(files.map(file => readSource(file, 1)))
  const scale = viewHeight / Math.max(...sources.map(source => source.height))
  return sources.map(source => {
    const key = visibleShare(source) <= 1 - CLEAR_SHEET ? null : measureKey(source, hexRgb(background))
    const image = scaleToHeight(cutKey(source, key), Math.max(1, Math.round(source.height * scale)))
    return { image, kind: visibleShare(image) > SOLID_SHARE ? 'fill' : 'ground' }
  })
}

/** The layer as it repeats in the chosen way, with how its join compares with the edges inside it. */
export function applyWrap(base: ImageData, mode: WrapMode): JoinedStrip {
  if (mode === 'overlap') return overlapEnds(base)
  if (mode === 'mirror') return { image: mirrorRepeat(base), ratio: 0, visible: false }
  return { image: base, ...horizontalSeam(base) }
}

/** A layer whose two ends already meet is kept as drawn; one with a visible seam gets its ends overlapped. */
export function autoWrap(base: ImageData): WrapMode {
  return horizontalSeam(base).visible ? 'overlap' : 'asDrawn'
}
