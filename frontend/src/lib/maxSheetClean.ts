/**
 * Cleans an AI-generated Max+1 or Max+2 sheet before it is used.
 *
 * 1. Removes a flat, gradient or checkerboard background that touches the image border, large enclosed
 *    pockets of it, and the light halo it leaves around sprites.
 * 2. Finds every sprite as connected pixels and attaches effects and specks to the nearest character.
 * 3. Groups the sprites into pose rows by their feet and matches the rows to the layout by frame count,
 *    so a skipped or extra row no longer shifts every later animation.
 * 4. Redraws each frame into its 64-pixel cell with one uniform scale, the feet on the baseline and the
 *    legs centred, using crisp pixel sampling.
 */
import standard from '../../../skills/spritebook-local/assets/hd2d/max-layouts.json'
import { downsampleModeCrisp } from './pixelScale'

export const MAX_CELL = 64
/** Empty pixels under the feet of every frame. */
const FOOT_GAP = 2
/** Character height the uniform scale aims for inside a 64-pixel cell. */
const TARGET_HEIGHT = 54
/** A frame too big for its cell shrinks to at most this share of the sheet scale; the rest is clipped at the cell edge. */
const MIN_SHRINK = 0.85

type Rgb = [number, number, number]

export interface MaxLayoutRow {
  /** Number of occupied cells in this row. */
  expected: number
  /** The row holds one clip that starts at column 1, so its frames are packed from the left. */
  packed: boolean
  clips: string[]
}

export interface MaxCleanReport {
  /** 'alpha' when the image was already transparent, the removed colours, or null when no background was found. */
  background: 'alpha' | string[] | null
  /** Layout rows filled from a different row of the image. */
  movedRows: number
  /** Clips with no frames in the image, with their 1-based layout row. */
  missing: { name: string; row: number }[]
  /** Clips whose row has fewer frames than the layout expects. */
  short: { name: string; row: number; found: number; expected: number }[]
  /** Pose rows found in the image, top to bottom: frame count and the nearest layout row. */
  found: { count: number; hint: number }[]
}

export interface MaxCleanOptions {
  /** Downscaling: majority colour per block (default) or area average. */
  method?: 'mode' | 'box'
  /** Reduce the whole sheet to this many colours (0 keeps every colour). */
  colors?: number
}

export function maxLayoutRows(columns: number, rows: number): MaxLayoutRow[] {
  const layout = Object.values(standard.layouts).find(item => item.width === columns * MAX_CELL && item.height === rows * MAX_CELL)
  if (!layout) throw new Error('Invalid Max layout')
  return Array.from({ length: rows }, (_, row) => {
    const clips = layout.clips.filter(clip => clip.row === row)
    const cells = new Set(clips.flatMap(clip => Array.from({ length: clip.count }, (_, i) => clip.column + i)))
    return { expected: cells.size, packed: clips.length === 1 && clips[0]!.column === 0, clips: clips.map(clip => clip.name) }
  })
}

const hex = (c: readonly number[]) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
const distSq = (data: Uint8ClampedArray, i: number, c: readonly number[]) =>
  (data[i]! - c[0]!) ** 2 + (data[i + 1]! - c[1]!) ** 2 + (data[i + 2]! - c[2]!) ** 2

function borderPixels(width: number, height: number): number[] {
  const band = Math.max(1, Math.round(Math.min(width, height) / 256))
  const out: number[] = []
  for (let d = 0; d < band; d++) {
    for (let x = 0; x < width; x++) out.push(d * width + x, (height - 1 - d) * width + x)
    for (let y = band; y < height - band; y++) out.push(y * width + d, y * width + width - 1 - d)
  }
  return out
}

/** 'alpha' for an already transparent image, one key colour, two for a checkerboard, or null when no colour dominates the border. */
export function detectMaxBackground(image: ImageData): 'alpha' | Rgb[] | null {
  const { data } = image
  const samples = borderPixels(image.width, image.height)
  const clusters: { n: number; c: Rgb }[] = []
  let clear = 0
  for (const p of samples) {
    const i = p * 4
    if (data[i + 3]! < 128) { clear++; continue }
    const near = clusters.find(k => distSq(data, i, k.c) <= 30 ** 2)
    if (near) {
      near.n++
      for (let ch = 0; ch < 3; ch++) near.c[ch] = near.c[ch]! + (data[i + ch]! - near.c[ch]!) / near.n
    } else if (clusters.length < 64) clusters.push({ n: 1, c: [data[i]!, data[i + 1]!, data[i + 2]!] })
  }
  if (clear >= samples.length * 0.6) return 'alpha'
  const opaque = samples.length - clear
  clusters.sort((a, b) => b.n - a.n)
  const [first, second] = clusters
  if (!first || first.n < opaque * 0.45) return null
  const grey = (c: Rgb) => Math.max(...c) - Math.min(...c) <= 24
  const luma = (c: Rgb) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
  const checker = !!second && second.n >= opaque * 0.15 && grey(first.c) && grey(second.c) && Math.abs(luma(first.c) - luma(second.c)) <= 90
  return (checker ? [first.c, second.c] : [first.c]).map(c => c.map(Math.round) as Rgb)
}

/** Keys tinted at least this strongly (a green or blue screen) are compared by tint; grey and checker keys are not. */
const TINTED_KEY = 60
/** Tints shorter than this are noise (near-black or grey pixels) and never match a key. */
const TINT_NOISE = 8
/** Cosine between two tints that counts as the same hue. */
const SAME_HUE = 0.9
/** A shade of the key at most this bright (relative luma) is dark enough to be a drawn line. */
const DARK_SHADE = 0.6
/** Pixels next to a found grid line that JPEG blended with it are cleared this far out. */
const LINE_FRINGE = 2
/** Smallest enclosed pocket of a coloured screen that is cleared; smaller ones are noise for removeSpecks. */
const SCREEN_POCKET = 4
/** Pockets of a coloured screen up to this share of a cell are cleared whole, JPEG-blurred colours included. */
const LOOSE_POCKET = 0.002

const luma = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114

/**
 * Tests a pixel's tint (its colour minus its grey level) against each strongly tinted key. JPEG turns a black grid
 * line on a green screen into dark green and leaves a washed-out green fringe around lines and sprites; both point
 * the same way as the key's tint while dark outlines, skin, cloth and grey shading do not.
 */
function keyTint(data: Uint8ClampedArray, keys: readonly Rgb[]) {
  const tinted = keys.flatMap(key => {
    const grey = (key[0] + key[1] + key[2]) / 3
    const tint = [key[0] - grey, key[1] - grey, key[2] - grey]
    const size = Math.hypot(tint[0]!, tint[1]!, tint[2]!)
    return size >= TINTED_KEY ? [{ tint, size, luma: luma(...key) }] : []
  })
  const match = (p: number, accept: (size: number, key: typeof tinted[number]) => boolean) => {
    if (!tinted.length) return false
    const i = p * 4
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!
    const grey = (r + g + b) / 3
    const own = [r - grey, g - grey, b - grey]
    const size = Math.hypot(own[0]!, own[1]!, own[2]!)
    if (size < TINT_NOISE) return false
    return tinted.some(key => accept(size, key) &&
      (own[0]! * key.tint[0]! + own[1]! * key.tint[1]! + own[2]! * key.tint[2]!) / (size * key.size) >= SAME_HUE)
  }
  return {
    /** The background is a coloured screen (green, blue, magenta…) rather than white, grey or a checkerboard. */
    screen: tinted.length > 0,
    /** A shade of the key at least `share` as strongly tinted: the screen colour bleeding into a sprite or line edge. */
    tinted: (p: number, share: number) => match(p, (size, key) => size >= key.size * share),
    /** A dark shade of the key: a drawn black or grey line after JPEG compression. */
    dark: (p: number) => match(p, (_, key) => luma(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!) <= key.luma * DARK_SHADE),
  }
}

/**
 * Grid lines the model drew between cells: straight runs of one grey or black colour (or a dark shade of the key,
 * which JPEG makes of black lines on a coloured screen) longer than 1.5 cells. Sprite parts (even a spear) are never
 * that long, so only the drawn grid matches. The washed-out fringe JPEG leaves beside a line goes with it.
 */
function gridLines(image: ImageData, keys: readonly Rgb[], cellW: number, cellH: number): Uint8Array {
  const { width, height, data } = image
  const line = new Uint8Array(width * height)
  const tint = keyTint(data, keys)
  const shade = new Uint8Array(width * height)
  for (let p = 0; p < shade.length; p++) shade[p] = data[p * 4 + 3]! >= 128 && tint.dark(p) ? 1 : 0
  const candidate = (p: number) => {
    const i = p * 4
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!
    if (data[i + 3]! < 128 || keys.some(k => distSq(data, i, k) <= 44 ** 2)) return false
    return Math.max(r, g, b) - Math.min(r, g, b) <= 40 || shade[p] === 1
  }
  const scan = (lines: number, length: number, at: (line: number, k: number) => number, min: number) => {
    for (let l = 0; l < lines; l++) {
      let start = 0
      for (let k = 1; k <= length; k++) {
        const first = at(l, start)
        const p = k < length ? at(l, k) : -1
        // JPEG varies a dark-shade line by more than the grey tolerance along its length, so shades always join.
        const same = p >= 0 && candidate(first) && candidate(p) && ((shade[first] === 1 && shade[p] === 1) ||
          distSq(data, p * 4, [data[first * 4]!, data[first * 4 + 1]!, data[first * 4 + 2]!]) <= 40 ** 2)
        if (same) continue
        if (candidate(first) && k - start >= min) for (let j = start; j < k; j++) line[at(l, j)] = 1
        start = k
      }
    }
  }
  scan(height, width, (y, x) => y * width + x, Math.round(cellW * 1.5))
  scan(width, height, (x, y) => y * width + x, Math.round(cellH * 1.5))

  // Thin lines that sprites break into short pieces: pixel rows or columns where at least a third of the
  // pixels are grey line pixels at most three pixels thick with background on both sides. A row of sprite
  // outlines (feet on one baseline) has the sprite itself on one side, so it never counts.
  const grey = new Uint8Array(width * height)
  for (let p = 0; p < grey.length; p++) grey[p] = candidate(p) ? 1 : 0
  const backdrop = (p: number) => data[p * 4 + 3]! < 128 || keys.some(k => distSq(data, p * 4, k) <= 44 ** 2)
  const thin = (p: number, stride: number, index: number, length: number) =>
    !!grey[p] && (index < 3 || backdrop(p - 3 * stride)) && (index + 3 >= length || backdrop(p + 3 * stride))
  for (let y = 0; y < height; y++) {
    let score = 0
    for (let x = 0; x < width; x++) if (thin(y * width + x, width, y, height)) score++
    if (score >= width / 3) for (let x = 0; x < width; x++) if (thin(y * width + x, width, y, height)) line[y * width + x] = 1
  }
  for (let x = 0; x < width; x++) {
    let score = 0
    for (let y = 0; y < height; y++) if (thin(y * width + x, 1, x, width)) score++
    if (score >= height / 3) for (let y = 0; y < height; y++) if (thin(y * width + x, 1, x, width)) line[y * width + x] = 1
  }
  return withLineFringe(image, line, keys, tint)
}

/**
 * Adds the pixels beside a found line that JPEG blended with it and the screen: near the key colour or tinted like
 * it. Sprite pixels touching a line are neither, so they stay.
 */
function withLineFringe(image: ImageData, line: Uint8Array, keys: readonly Rgb[], tint: ReturnType<typeof keyTint>): Uint8Array {
  const { width, height, data } = image
  const out = line.slice()
  const blended = (q: number) => data[q * 4 + 3]! >= 128 && (keys.some(k => distSq(data, q * 4, k) <= 110 ** 2) || tint.tinted(q, 0.25))
  for (let p = 0; p < line.length; p++) {
    if (!line[p]) continue
    const x = p % width, y = (p - x) / width
    for (let d = 1; d <= LINE_FRINGE; d++) {
      for (const [qx, qy] of [[x - d, y], [x + d, y], [x, y - d], [x, y + d]] as const) {
        if (qx < 0 || qy < 0 || qx >= width || qy >= height) continue
        const q = qy * width + qx
        if (!line[q] && blended(q)) out[q] = 1
      }
    }
  }
  return out
}

/** Clears the border-connected background, large enclosed pockets of it and the light halo around sprites; returns the foreground mask. */
function removeBackground(image: ImageData, keys: readonly Rgb[], cellArea: number, lines: Uint8Array): Uint8Array {
  const { width, height, data } = image
  const n = width * height
  const KEY = 44 ** 2, POCKET = 30 ** 2, STEP = 12 ** 2, GRADIENT = 110 ** 2, HALO = 72 ** 2, BLEND = 28 ** 2
  /** Edge pixels tinted like the screen at least this strongly are spill (a green fringe), not sprite. */
  const SPILL = 0.2
  const nearKey = (p: number, limit: number) => keys.some(k => distSq(data, p * 4, k) <= limit)
  const tint = keyTint(data, keys)
  const bg = new Uint8Array(n)
  const queue = new Int32Array(n)
  let tail = 0
  for (let p = 0; p < n; p++) if (lines[p]) { bg[p] = 1; queue[tail++] = p }
  for (const p of borderPixels(width, height)) {
    if (!bg[p] && (data[p * 4 + 3]! < 128 || nearKey(p, KEY))) { bg[p] = 1; queue[tail++] = p }
  }
  for (let head = 0; head < tail; head++) {
    const p = queue[head]!
    const pi = p * 4
    const from: Rgb | null = data[pi + 3]! >= 128 ? [data[pi]!, data[pi + 1]!, data[pi + 2]!] : null
    const visit = (q: number) => {
      if (bg[q]) return
      const qi = q * 4
      if (data[qi + 3]! < 128 || nearKey(q, KEY) || (!!from && distSq(data, qi, from) <= STEP && nearKey(q, GRADIENT))) {
        bg[q] = 1
        queue[tail++] = q
      }
    }
    const x = p % width
    if (x > 0) visit(p - 1)
    if (x < width - 1) visit(p + 1)
    if (p >= width) visit(p - width)
    if (p + width < n) visit(p + width)
  }

  const seen = new Uint8Array(n)
  // Enclosed background (between a staff and the body). On white or grey a small pocket is more likely an eye or a
  // highlight, so only large ones go; a coloured screen's colour never belongs to the character, so any pocket goes.
  const minPocket = tint.screen ? SCREEN_POCKET : Math.max(12, cellArea * 0.02)
  // JPEG pulls a few-pixel pocket of a coloured screen well away from the exact key, so a screen gets the halo tolerance.
  const pocketLimit = tint.screen ? HALO : POCKET
  const looseMax = Math.max(SCREEN_POCKET, cellArea * LOOSE_POCKET)
  for (let s = 0; s < n; s++) {
    if (bg[s] || seen[s] || data[s * 4 + 3]! < 128 || !nearKey(s, pocketLimit)) continue
    const pocket = [s]
    seen[s] = 1
    for (let j = 0; j < pocket.length; j++) {
      const p = pocket[j]!
      const x = p % width
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q >= 0 && q < n && !seen[q] && !bg[q] && data[q * 4 + 3]! >= 128 && nearKey(q, pocketLimit)) { seen[q] = 1; pocket.push(q) }
      }
    }
    // A tiny pocket (a gap between a hand and a sword grip) goes whole; in a larger one, such as the glow of an effect
    // drawn in the screen colour, only pixels close to the key go, so the effect keeps its body.
    if (pocket.length >= minPocket) for (const p of pocket) if (pocket.length <= looseMax || nearKey(p, POCKET)) bg[p] = 1
  }

  const neighbours = (p: number) => {
    const x = p % width
    return [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width].filter(q => q >= 0 && q < n)
  }
  /** `p` lies on the line from a key colour towards its inner neighbour `q`: an anti-aliased blend of background and sprite. */
  const blend = (p: number, q: number) => keys.some(k => {
    const pk = [0, 1, 2].map(ch => data[p * 4 + ch]! - k[ch]!), qk = [0, 1, 2].map(ch => data[q * 4 + ch]! - k[ch]!)
    const length = qk[0]! ** 2 + qk[1]! ** 2 + qk[2]! ** 2
    if (length < 40 ** 2) return false
    const t = (pk[0]! * qk[0]! + pk[1]! * qk[1]! + pk[2]! * qk[2]!) / length
    return t > 0.05 && t < 0.8 && pk.reduce((sum, v, ch) => sum + (v - t * qk[ch]!) ** 2, 0) <= BLEND
  })
  for (let pass = 0; pass < (cellArea > 90 * 90 ? 2 : 1); pass++) {
    const peel: number[] = []
    for (let p = 0; p < n; p++) {
      if (bg[p]) continue
      const around = neighbours(p)
      if (!around.some(q => bg[q])) continue
      if (nearKey(p, HALO) || around.some(q => !bg[q] && blend(p, q))) peel.push(p)
    }
    for (const p of peel) bg[p] = 1
  }
  // Spill around sprites (a lime fringe from the model or from JPEG): edge pixels tinted like the screen, peeled a few
  // pixels deep, deeper in large cells. A sprite's dark outline stops it, and the depth limit spares a green costume.
  const spillDepth = Math.max(1, Math.ceil(Math.sqrt(cellArea) / 64))
  for (let pass = 0; pass < spillDepth; pass++) {
    const peel: number[] = []
    for (let p = 0; p < n; p++) if (!bg[p] && tint.tinted(p, SPILL) && neighbours(p).some(q => bg[q])) peel.push(p)
    if (!peel.length) break
    for (const p of peel) bg[p] = 1
  }
  return keepForeground(image, p => !bg[p])
}

/** Binarises alpha: kept pixels become opaque and everything else fully transparent. */
function keepForeground(image: ImageData, keep: (p: number) => boolean): Uint8Array {
  const fg = new Uint8Array(image.width * image.height)
  for (let p = 0; p < fg.length; p++) {
    fg[p] = keep(p) && image.data[p * 4 + 3]! >= 128 ? 1 : 0
    image.data[p * 4 + 3] = fg[p] ? 255 : 0
  }
  return fg
}

interface Part { pixels: number[]; x0: number; y0: number; x1: number; y1: number }

function bounds(pixels: number[], width: number): Part {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of pixels) {
    const x = p % width, y = (p - x) / width
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return { pixels, x0, y0, x1: x1 + 1, y1: y1 + 1 }
}

function connectedParts(fg: Uint8Array, width: number, height: number): Part[] {
  const seen = new Uint8Array(fg.length)
  const parts: Part[] = []
  for (let s = 0; s < fg.length; s++) {
    if (!fg[s] || seen[s]) continue
    const pixels = [s]
    seen[s] = 1
    for (let j = 0; j < pixels.length; j++) {
      const p = pixels[j]!
      const x = p % width, y = (p - x) / width
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height) {
          const q = ny * width + nx
          if (fg[q] && !seen[q]) { seen[q] = 1; pixels.push(q) }
        }
      }
    }
    parts.push(bounds(pixels, width))
  }
  return parts
}

/** Cut positions near each nominal cell boundary inside [start, end): the thinnest line of the part, where two sprites touch. */
function cuts(projection: Int32Array, start: number, end: number, cell: number): number[] {
  const out: number[] = []
  for (let boundary = Math.ceil(start / cell) * cell; boundary < end; boundary += cell) {
    if (boundary - start < cell * 0.3 || end - boundary < cell * 0.3) continue
    let best = Math.round(boundary), least = Infinity
    for (let at = Math.max(start + 1, Math.round(boundary - cell * 0.35)); at <= Math.min(end - 1, Math.round(boundary + cell * 0.35)); at++) {
      const value = projection[at - start]!
      if (value < least || (value === least && Math.abs(at - boundary) < Math.abs(best - boundary))) { least = value; best = at }
    }
    out.push(best)
  }
  return out
}

/** Splits a part more than 1.6 cells wide or tall (touching sprites, or an effect reaching the next row) at its thinnest lines. */
function splitOversize(part: Part, width: number, cellW: number, cellH: number): Part[] {
  const wide = part.x1 - part.x0 > cellW * 1.6, tall = part.y1 - part.y0 > cellH * 1.6
  if (!wide && !tall) return [part]
  const columns = new Int32Array(part.x1 - part.x0), lines = new Int32Array(part.y1 - part.y0)
  for (const p of part.pixels) {
    const x = p % width
    columns[x - part.x0]!++
    lines[(p - x) / width - part.y0]!++
  }
  const xCuts = wide ? cuts(columns, part.x0, part.x1, cellW) : []
  const yCuts = tall ? cuts(lines, part.y0, part.y1, cellH) : []
  const groups = new Map<number, number[]>()
  for (const p of part.pixels) {
    const x = p % width, y = (p - x) / width
    const key = yCuts.filter(at => y >= at).length * 4096 + xCuts.filter(at => x >= at).length
    const group = groups.get(key)
    if (group) group.push(p)
    else groups.set(key, [p])
  }
  return [...groups.values()].map(pixels => bounds(pixels, width))
}

interface Frame extends Part {
  /** The character itself, without attached effects. */
  body: Part
  /** Mean x of the lower third of the body, the horizontal anchor. */
  legsX: number
}

function legsCentre(body: Part, width: number): number {
  const from = body.y1 - Math.max(1, (body.y1 - body.y0) * 0.35)
  let sum = 0, count = 0
  for (const p of body.pixels) {
    const x = p % width, y = (p - x) / width
    if (y >= from) { sum += x; count++ }
  }
  return count ? sum / count : (body.x0 + body.x1) / 2
}

function merge(a: Part, b: Part): Part {
  return { pixels: a.pixels.concat(b.pixels), x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
}

/** Characters become frames; smaller parts join the nearest character or are dropped as specks. */
function findFrames(parts: Part[], width: number, cellW: number, cellH: number, expectedFrames: number): Frame[] {
  const sized = parts.filter(part => part.pixels.length >= cellW * cellH * 0.002)
    .flatMap(part => splitOversize(part, width, cellW, cellH))
  if (!sized.length) return []
  const areas = sized.map(part => part.pixels.length).sort((a, b) => b - a)
  const reference = areas[Math.min(areas.length - 1, Math.floor(Math.max(1, expectedFrames) / 2))]!
  const isBody = (part: Part) => part.pixels.length >= reference * 0.3 &&
    (part.y1 - part.y0 >= cellH * 0.3 || part.x1 - part.x0 >= cellW * 0.5)
  const frames: Frame[] = sized.filter(isBody).map(body => ({ ...body, body, legsX: legsCentre(body, width) }))
  if (!frames.length) return []
  const reach = Math.max(cellW, cellH) * 0.35
  const gap = (a: Part, b: Part) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1))
  for (const part of sized.filter(part => !isBody(part))) {
    let best: Frame | undefined, bestGap = reach
    for (const frame of frames) {
      const d = gap(part, frame.body)
      if (d <= bestGap) { bestGap = d; best = frame }
    }
    if (best) Object.assign(best, merge(best, part))
  }
  return frames
}

interface PoseRow { frames: Frame[]; hint: number }

/** Groups frames into rows by the bottom of each body, then merges overlapping parts whose legs stand within half a cell. */
function poseRows(frames: Frame[], cellW: number, cellH: number, rows: number): PoseRow[] {
  const sorted = [...frames].sort((a, b) => a.body.y1 - b.body.y1)
  const groups: Frame[][] = []
  for (const frame of sorted) {
    const group = groups.at(-1)
    if (group && frame.body.y1 - group[0]!.body.y1 <= cellH * 0.5) group.push(frame)
    else groups.push([frame])
  }
  return groups.map(group => {
    const ordered: Frame[] = []
    for (const frame of [...group].sort((a, b) => a.legsX - b.legsX)) {
      const last = ordered.at(-1)
      const overlap = last ? Math.min(last.x1, frame.x1) - Math.max(last.x0, frame.x0) : 0
      if (last && overlap >= Math.min(last.x1 - last.x0, frame.x1 - frame.x0) * 0.5 && frame.legsX - last.legsX < cellW * 0.5) {
        const bigger = last.body.pixels.length >= frame.body.pixels.length ? last : frame
        ordered[ordered.length - 1] = { ...merge(last, frame), body: bigger.body, legsX: bigger.legsX }
      } else ordered.push(frame)
    }
    const bottoms = ordered.map(frame => frame.body.y1).sort((a, b) => a - b)
    const median = bottoms[Math.floor(bottoms.length / 2)]!
    return { frames: ordered, hint: Math.min(rows - 1, Math.max(0, Math.floor((median - 1) / cellH))) }
  })
}

/** Cost of leaving a layout row empty, or of dropping a row found in the image. Fixed, so short rows are not dropped for being short. */
const SKIP_ROW = 4
/** Cost of matching rows whose frame counts differ completely; smaller differences cost proportionally less (3 vs 6 costs 5, 7 vs 6 about 1.4). */
const COUNT_MISMATCH = 10
/** Cost per row of moving a row away from where it was drawn, so a correct sheet stays as drawn. */
const ROW_SHIFT = 0.3

/**
 * Matches pose rows found in the image to layout rows, keeping their order. Returns, for each layout row,
 * the index of the image row placed there, or -1. Rows stay where they were drawn when each sits on its own
 * layout row and none has more frames than that row expects; only conflicting sheets are re-matched by frame count.
 */
export function alignPoseRows(found: readonly { count: number; hint: number }[], expected: readonly number[]): number[] {
  const F = found.length, E = expected.length
  const inPlace = found.every((row, i) => row.hint >= 0 && row.hint < E && (i === 0 || row.hint > found[i - 1]!.hint) && row.count <= expected[row.hint]!)
  if (inPlace) {
    const placed = new Array<number>(E).fill(-1)
    found.forEach((row, i) => { placed[row.hint] = i })
    return placed
  }
  const cost = Array.from({ length: F + 1 }, () => new Float64Array(E + 1).fill(Infinity))
  const step = Array.from({ length: F + 1 }, () => new Uint8Array(E + 1))
  cost[0]![0] = 0
  for (let i = 0; i <= F; i++) for (let j = 0; j <= E; j++) {
    const here = cost[i]![j]!
    if (!Number.isFinite(here)) continue
    const relax = (ni: number, nj: number, value: number, kind: number) => {
      if (value < cost[ni]![nj]!) { cost[ni]![nj] = value; step[ni]![nj] = kind }
    }
    if (i < F && j < E) {
      const { count, hint } = found[i]!
      const mismatch = Math.abs(count - expected[j]!) / Math.max(1, count, expected[j]!)
      relax(i + 1, j + 1, here + COUNT_MISMATCH * mismatch + ROW_SHIFT * Math.abs(hint - j), 1)
    }
    if (i < F) relax(i + 1, j, here + SKIP_ROW, 2)
    if (j < E) relax(i, j + 1, here + (expected[j]! ? SKIP_ROW : 0), 3)
  }
  const placed = new Array<number>(E).fill(-1)
  for (let i = F, j = E; i > 0 || j > 0;) {
    const kind = step[i]![j]!
    if (kind === 1) {
      i--
      j--
      placed[j] = i
    } else if (kind === 2) {
      i--
    } else {
      j--
    }
  }
  return placed
}

/** Area-average downscale with a coverage threshold: smooth shapes and hard edges, with no stray in-between alpha. */
export function downsampleBox(src: ImageData, dw: number, dh: number): ImageData {
  const out = new ImageData(dw, dh)
  for (let oy = 0; oy < dh; oy++) {
    const y0 = Math.floor(oy * src.height / dh), y1 = Math.max(y0 + 1, Math.floor((oy + 1) * src.height / dh))
    for (let ox = 0; ox < dw; ox++) {
      const x0 = Math.floor(ox * src.width / dw), x1 = Math.max(x0 + 1, Math.floor((ox + 1) * src.width / dw))
      let r = 0, g = 0, b = 0, opaque = 0, total = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * src.width + x) * 4
        total++
        if (src.data[i + 3]! < 128) continue
        opaque++; r += src.data[i]!; g += src.data[i + 1]!; b += src.data[i + 2]!
      }
      if (opaque * 2 < total) continue
      const o = (oy * dw + ox) * 4
      out.data[o] = r / opaque; out.data[o + 1] = g / opaque; out.data[o + 2] = b / opaque; out.data[o + 3] = 255
    }
  }
  return out
}

/** Clears visible components of at most `size` pixels (8-connected). */
function removeSpecks(image: ImageData, size: number): void {
  const fg = new Uint8Array(image.width * image.height)
  for (let p = 0; p < fg.length; p++) fg[p] = image.data[p * 4 + 3]! ? 1 : 0
  for (const part of connectedParts(fg, image.width, image.height)) {
    if (part.pixels.length <= size) for (const p of part.pixels) image.data[p * 4 + 3] = 0
  }
}

async function reducePalette(image: ImageData, colors: number): Promise<void> {
  const { utils, buildPaletteSync, applyPaletteSync } = await import('image-q')
  const visible: number[] = []
  for (let p = 0; p < image.width * image.height; p++) if (image.data[p * 4 + 3]) visible.push(p)
  if (!visible.length) return
  const rgba = new Uint32Array(visible.length)
  const bytes = new Uint8Array(rgba.buffer)
  visible.forEach((p, k) => { bytes.set(image.data.subarray(p * 4, p * 4 + 3), k * 4); bytes[k * 4 + 3] = 255 })
  const points = utils.PointContainer.fromUint32Array(rgba, visible.length, 1)
  const palette = buildPaletteSync([points], { paletteQuantization: 'wuquant', colors })
  const mapped = applyPaletteSync(points, palette, { imageQuantization: 'nearest' }).toUint8Array()
  visible.forEach((p, k) => image.data.set(mapped.subarray(k * 4, k * 4 + 3), p * 4))
}

function frameImage(source: ImageData, frame: Frame): ImageData {
  const w = frame.x1 - frame.x0, h = frame.y1 - frame.y0
  const out = new ImageData(w, h)
  for (const p of frame.pixels) {
    const x = p % source.width, y = (p - x) / source.width
    out.data.set(source.data.subarray(p * 4, p * 4 + 4), ((y - frame.y0) * w + (x - frame.x0)) * 4)
  }
  return out
}

/** Copies the sprite's opaque pixels into one cell; anything outside the cell is clipped. */
function blit(target: ImageData, sprite: ImageData, left: number, top: number, cellLeft: number, cellTop: number, cell: number): void {
  for (let y = 0; y < sprite.height; y++) for (let x = 0; x < sprite.width; x++) {
    const tx = left + x, ty = top + y
    const s = (y * sprite.width + x) * 4
    if (!sprite.data[s + 3] || tx < cellLeft || ty < cellTop || tx >= cellLeft + cell || ty >= cellTop + cell) continue
    target.data.set(sprite.data.subarray(s, s + 4), (ty * target.width + tx) * 4)
  }
}

/** One output row, assembled from one or more lines of the generated image (a long action can wrap onto several lines). */
export interface GridRowSpec {
  /** Indices of the image lines holding this row's frames, in reading order. */
  lines: number[]
  /** Frames expected in the whole row. */
  expected: number
  /** Frames are packed from column 1; otherwise each keeps its nearest source column (Max+1 rows of single poses). */
  packed: boolean
  clips: string[]
  /** Output pixels each frame is above the baseline, in the order the frames are found: the height of a jump or a hover. None stands every frame on it. */
  lifts?: readonly number[]
}

export interface SpriteGridSpec {
  /** Columns of the generated image's grid. */
  columns: number
  /** Frames expected on each line of the generated image, top to bottom. */
  lines: number[]
  rows: GridRowSpec[]
  /** Output cell size in pixels. */
  cell: number
  /**
   * 'sprites': one scale from the typical character height (a whole sheet with many poses).
   * 'cells': the generated cell maps onto the output cell, so sheets generated separately keep one character size.
   */
  scale: 'sprites' | 'cells'
}

/** Frame boxes per pose row as found in the source image, for diagnostics. */
export function inspectMaxSheet(source: ImageData, columns: number, rows: number): { x0: number; y0: number; x1: number; y1: number }[][] {
  const expected = maxLayoutRows(columns, rows).reduce((sum, row) => sum + row.expected, 0)
  return analyse(source, columns, rows, expected).found.map(row => row.frames.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 })))
}

function analyse(source: ImageData, columns: number, lineCount: number, expectedFrames: number) {
  const image = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  const { width, height } = image
  const cellW = width / columns, cellH = height / lineCount
  const background = detectMaxBackground(image)
  const lines = gridLines(image, Array.isArray(background) ? background : [], cellW, cellH)
  const fg = Array.isArray(background)
    ? removeBackground(image, background, cellW * cellH, lines)
    : keepForeground(image, p => !lines[p])
  const frames = findFrames(connectedParts(fg, width, height), width, cellW, cellH, expectedFrames)
  return { image, background, cellW, cellH, frames, found: poseRows(frames, cellW, cellH, lineCount) }
}

/**
 * Cleans a generated sprite grid of any size: removes the background, matches the drawn lines to the expected
 * lines, joins wrapped lines into output rows and redraws every frame into its cell with the feet on the baseline.
 */
export async function cleanSpriteGrid(source: ImageData, spec: SpriteGridSpec, options: MaxCleanOptions = {}): Promise<{ image: ImageData; report: MaxCleanReport }> {
  const { cell } = spec
  const { image, background, cellW, cellH, frames, found } = analyse(source, spec.columns, spec.lines.length, spec.lines.reduce((sum, n) => sum + n, 0))
  const summary = found.map(row => ({ count: row.frames.length, hint: row.hint }))
  const placed = alignPoseRows(summary, spec.lines)
  const rowFrames = spec.rows.map(row => row.lines.flatMap(line => placed[line]! >= 0 ? found[placed[line]!]!.frames : []))
  const report: MaxCleanReport = {
    found: summary,
    background: Array.isArray(background) ? background.map(hex) : background,
    movedRows: placed.filter((index, line) => index >= 0 && found[index]!.hint !== line).length,
    missing: spec.rows.flatMap((row, index) => row.expected && !rowFrames[index]!.length ? row.clips.map(name => ({ name, row: index + 1 })) : []),
    short: spec.rows.flatMap((row, index) => {
      const count = rowFrames[index]!.length
      return count && count < row.expected && row.packed ? [{ name: row.clips[0]!, row: index + 1, found: count, expected: row.expected }] : []
    }),
  }

  const oneLinePerRow = spec.rows.length === spec.lines.length && spec.rows.every((row, index) => row.lines.length === 1 && row.lines[0] === index)
  const native = Math.abs(cellW - cell) < 0.01 && Math.abs(cellH - cell) < 0.01
  if (native && oneLinePerRow && placed.every((index, line) => index < 0 || found[index]!.hint === line)) return { image, report }

  const footGap = Math.max(1, Math.round(cell * FOOT_GAP / MAX_CELL))
  let scale: number
  if (spec.scale === 'cells') scale = Math.min(1, cell / Math.min(cellW, cellH))
  else {
    // A typical standing character sets one scale for the sheet; taller frames (raised effects) shrink a little and are then clipped.
    const target = cell * TARGET_HEIGHT / MAX_CELL
    const bodies = frames.map(frame => frame.body.y1 - frame.body.y0).sort((a, b) => a - b)
    const reference = bodies.length ? bodies[Math.min(bodies.length - 1, Math.floor(bodies.length * 0.6))]! : target
    scale = Math.min(1, target / reference)
  }
  const outColumns = Math.max(1, ...spec.rows.map(row => row.expected), spec.rows.some(row => !row.packed) ? spec.columns : 1)
  const out = new ImageData(outColumns * cell, spec.rows.length * cell)
  const fit = (frame: Frame) => Math.max(scale * MIN_SHRINK, Math.min(scale, (cell - 2) / (frame.x1 - frame.x0), (cell - footGap) / (frame.y1 - frame.y0)))
  spec.rows.forEach((row, rowIndex) => {
    const used = new Set<number>()
    // A row too tall to lift in full is lowered as a whole, no lower than the baseline: its higher frames keep their
    // steps and none is cut off at the top. What is drawn under the feet takes no room from the lift.
    const over = Math.max(0, ...rowFrames[rowIndex]!.map((frame, order) => Math.round((row.lifts?.[order] ?? 0) + footGap + (frame.body.y1 - frame.y0) * fit(frame) - cell)))
    rowFrames[rowIndex]!.forEach((frame, order) => {
      let column = row.packed ? order : Math.min(outColumns - 1, Math.max(0, Math.floor(frame.legsX / cellW)))
      if (!row.packed) {
        const free = Array.from({ length: outColumns }, (_, c) => c).filter(c => !used.has(c)).sort((a, b) => Math.abs(a - column) - Math.abs(b - column))
        if (!free.length) return
        column = free[0]!
      }
      if (column >= outColumns) return
      used.add(column)
      const w = frame.x1 - frame.x0, h = frame.y1 - frame.y0, s = fit(frame)
      const lift = Math.max(0, (row.lifts?.[order] ?? 0) - over)
      const dw = Math.max(1, Math.round(w * s)), dh = Math.max(1, Math.round(h * s))
      const raw = frameImage(image, frame)
      const sprite = s >= 0.999 ? raw : options.method === 'mode'
        ? downsampleModeCrisp(raw.data, raw.width, 0, 0, raw.width, raw.height, dw, dh)
        : downsampleBox(raw, dw, dh)
      const cellLeft = column * cell, cellTop = rowIndex * cell
      let left = Math.round(cellLeft + cell / 2 - (frame.legsX - frame.x0) * s)
      if (dw <= cell) left = Math.min(cellLeft + cell - dw, Math.max(cellLeft, left))
      const top = Math.round(cellTop + cell - footGap - lift - (frame.body.y1 - frame.y0) * s)
      blit(out, sprite, left, top, cellLeft, cellTop, cell)
    })
  })
  removeSpecks(out, 2)
  if (options.colors) await reducePalette(out, options.colors)
  return { image: out, report }
}

/** Cleans a Max+1 (6×13) or Max+2 (10×14) sheet of any size into exact 64-pixel cells with a transparent background. */
export function cleanMaxSheet(source: ImageData, columns: number, rows: number, options: MaxCleanOptions = {}): Promise<{ image: ImageData; report: MaxCleanReport }> {
  const layout = maxLayoutRows(columns, rows)
  return cleanSpriteGrid(source, {
    columns, cell: MAX_CELL, scale: 'sprites', lines: layout.map(row => row.expected),
    rows: layout.map((row, index) => ({ ...row, lines: [index] })),
  }, options)
}

export interface BackdropOptions {
  /** The largest loose speck, in pixels, that goes with the backdrop. */
  speckArea: number
  /** Clean only a coloured screen. On white, grey or black the flood follows soft light shading into a figure. */
  screenOnly: boolean
}

/**
 * A copy of a generated sheet with its backdrop made transparent, as the sheet cleaner removes it: the background
 * touching the border, grid lines, the blended rim around each sprite, and on a coloured screen also its spill and the
 * pockets a sprite encloses. `cell` is the size of one grid cell. Null when the sheet is already transparent, when no
 * one colour fills its border, or when only a coloured screen was asked for and the backdrop is not one.
 */
export function clearSheetBackdrop(source: ImageData, cell: { width: number; height: number }, options: BackdropOptions): ImageData | null {
  const background = detectMaxBackground(source)
  if (!Array.isArray(background)) return null
  if (options.screenOnly && !keyTint(source.data, background).screen) return null
  const image = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  removeBackground(image, background, cell.width * cell.height, gridLines(image, background, cell.width, cell.height))
  removeSpecks(image, options.speckArea)
  return image
}

type Box = { x0: number; y0: number; x1: number; y1: number }

/**
 * Sprites in any sheet, for picking one as a reference: the background is removed, connected pixels become parts
 * and nearby parts (effects, specks) join. Boxes come back in reading order: rows by their bottoms, then left to right.
 */
export function findSpriteBoxes(source: ImageData): Box[] {
  return findSprites(source).boxes
}

/**
 * Like {@link findSpriteBoxes}, and also returns the image with its background made transparent. `cell` is the
 * size of one grid cell when the sheet's grid is known; otherwise it is guessed from the image size.
 */
export function findSprites(source: ImageData, cell?: { width: number; height: number }): { image: ImageData; boxes: Box[] } {
  const image = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  const { width, height } = image
  const guess = Math.max(16, Math.min(width, height) / 6)
  const cellW = cell?.width ?? guess, cellH = cell?.height ?? guess
  const background = detectMaxBackground(image)
  const lines = gridLines(image, Array.isArray(background) ? background : [], cellW, cellH)
  const fg = Array.isArray(background) ? removeBackground(image, background, cellW * cellH, lines) : keepForeground(image, p => !lines[p])
  const minArea = Math.max(12, width * height * 0.0002)
  const boxes: Box[] = connectedParts(fg, width, height).filter(part => part.pixels.length >= minArea).map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }))
  const reach = Math.max(2, Math.round(Math.min(width, height) * 0.01))
  for (let merged = true; merged;) {
    merged = false
    for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length && !merged; j++) {
      const a = boxes[i]!, b = boxes[j]!
      if (a.x0 - reach <= b.x1 && b.x0 - reach <= a.x1 && a.y0 - reach <= b.y1 && b.y0 - reach <= a.y1) {
        boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
        boxes.splice(j, 1)
        merged = true
      }
    }
  }
  const typical = boxes.map(box => box.y1 - box.y0).sort((a, b) => a - b)[Math.floor(boxes.length / 2)] ?? 1
  const rows: Box[][] = []
  for (const box of [...boxes].sort((a, b) => a.y1 - b.y1)) {
    const row = rows.at(-1)
    if (row && box.y1 - row[0]!.y1 <= typical / 2) row.push(box)
    else rows.push([box])
  }
  return { image, boxes: rows.flatMap(row => row.sort((a, b) => a.x0 - b.x0)) }
}
