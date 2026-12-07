import { readImageFile } from '../imageFileInput'
import { findSprites } from '../maxSheetClean'
import { catalogAction, type AtlasRow } from './jobs'
import { mirrorRow } from './layers'

/**
 * Which way side-view frames face, judged from the character's own three-view reference, so frames a model drew
 * facing right (Antigravity often does) are turned to face left like the pose guide. Two cues:
 * - colours: some show only from the front (face, chest, buckle), some only from the back (hair, cape, quiver). A
 *   sprite facing left has its front colours left of its body's middle and its back colours right of it;
 * - the side view: a frame matches the reference's side view better as it is or mirrored. The side view's own facing
 *   comes from the colours, since a model can draw that one backwards as well.
 */

/** Colour levels per channel (8 → 512 bins); coarse, so a re-drawn or JPEG-compressed frame lands in the same bins. */
const LEVELS = 8
const SHIFT = 5
const BINS = LEVELS ** 3
/** Share of a histogram below which a colour counts as absent from that view. */
const ABSENT = 0.002
const MAX_WEIGHT = 3
const OPAQUE = 128
/** Smallest sprite worth judging, in opaque pixels. */
const MIN_PIXELS = 40
/** Side-view match at which a frame counts as fully matching it (or its mirror image). */
const FULL_MATCH = 0.2
/** A row is turned when its frames average below this and at least two in three of them face right. */
const FLIP_BELOW = -0.15
const SIZES = [0.85, 1, 1.15]
/** Frames are matched against the side view at most this tall: enough to tell a face from a cape, and quick. */
const MATCH_HEIGHT = 48

export interface ReferenceViews { front: ImageData; profile: ImageData; back: ImageData }
/** Per colour bin: positive when the colour shows from the front, negative from the back. */
export interface FacingModel { weight: Float32Array }
interface Box { x0: number; y0: number; x1: number; y1: number }

const binOf = (r: number, g: number, b: number) => ((r >> SHIFT) * LEVELS + (g >> SHIFT)) * LEVELS + (b >> SHIFT)
const clamp = (value: number) => Math.max(-1, Math.min(1, value))

/** Spreads each bin a little into its neighbours along one colour axis, so near colours share a weight. */
function blurAxis(h: Float64Array, stride: number): Float64Array {
  const out = new Float64Array(BINS)
  for (let i = 0; i < BINS; i++) {
    const c = Math.floor(i / stride) % LEVELS
    const below = c > 0 ? h[i - stride]! : h[i]!
    const above = c < LEVELS - 1 ? h[i + stride]! : h[i]!
    out[i] = (2 * h[i]! + below + above) / 4
  }
  return out
}

function histogram(image: ImageData): Float64Array {
  let h: Float64Array = new Float64Array(BINS)
  let total = 0
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < OPAQUE) continue
    h[binOf(data[i]!, data[i + 1]!, data[i + 2]!)]++
    total++
  }
  for (const stride of [LEVELS * LEVELS, LEVELS, 1]) h = blurAxis(h, stride)
  if (total) for (let i = 0; i < BINS; i++) h[i] = h[i]! / total
  return h
}

export function facingModel(views: Pick<ReferenceViews, 'front' | 'back'>): FacingModel {
  const front = histogram(views.front), back = histogram(views.back)
  const weight = new Float32Array(BINS)
  for (let i = 0; i < BINS; i++) weight[i] = Math.max(-MAX_WEIGHT, Math.min(MAX_WEIGHT, Math.log((front[i]! + ABSENT) / (back[i]! + ABSENT))))
  return { weight }
}

const whole = (image: ImageData): Box => ({ x0: 0, y0: 0, x1: image.width, y1: image.height })

/**
 * Facing of the sprite inside `box` by its colours: from +1 (clearly faces left) to −1 (clearly faces right), near 0
 * when they do not tell. Each pixel pulls by its front-or-back weight times its distance from the body's middle column.
 */
export function spriteFacing(model: FacingModel, image: ImageData, box: Box = whole(image)): number {
  const xs: number[] = [], ws: number[] = []
  const { data, width } = image
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    const i = (y * width + x) * 4
    if (data[i + 3]! < OPAQUE) continue
    xs.push(x)
    ws.push(model.weight[binOf(data[i]!, data[i + 1]!, data[i + 2]!)]!)
  }
  if (xs.length < MIN_PIXELS) return 0
  const middle = [...xs].sort((a, b) => a - b)[xs.length >> 1]!
  let pull = 0, total = 0
  for (let k = 0; k < xs.length; k++) {
    const lever = middle - xs[k]!
    pull += ws[k]! * lever
    total += Math.abs(ws[k]! * lever)
  }
  return total ? pull / total : 0
}

function opaqueBox(image: ImageData, box: Box): Box | null {
  let x0 = box.x1, y0 = box.y1, x1 = box.x0, y1 = box.y0, count = 0
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    if (image.data[(y * image.width + x) * 4 + 3]! < OPAQUE) continue
    count++
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1)
  }
  return count >= MIN_PIXELS ? { x0, y0, x1, y1 } : null
}

function spriteCanvas(sprite: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = sprite.width
  canvas.height = sprite.height
  canvas.getContext('2d')!.putImageData(sprite, 0, 0)
  return canvas
}

/** `source` resampled to `height` pixels tall (area-averaged, aspect kept), optionally mirrored. */
function resample(source: HTMLCanvasElement, height: number, mirror: boolean): ImageData {
  const width = Math.max(1, Math.round(source.width * height / source.height))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  if (mirror) ctx.setTransform(-1, 0, 0, 1, width, 0)
  ctx.drawImage(source, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

/** The side view resampled to `height`, optionally mirrored. */
type SideView = (height: number, mirror: boolean) => ImageData

/** Resamples the side view to frame sizes, remembering each size it made. */
function sideView(sprite: ImageData): SideView {
  const sizes = new Map<string, ImageData>()
  const source = spriteCanvas(sprite)
  return (height, mirror) => {
    const key = `${height}:${mirror}`
    let image = sizes.get(key)
    if (!image) sizes.set(key, image = resample(source, height, mirror))
    return image
  }
}

/** Mean mismatch of `a` placed at (dx, dy) over the frame `body` of `b`: colour distance where both are drawn, 1 where only one is. */
function mismatch(a: ImageData, b: ImageData, body: Box, dx: number, dy: number): number {
  let sum = 0, count = 0
  const x0 = Math.min(body.x0, dx), x1 = Math.max(body.x1, dx + a.width)
  const y0 = Math.min(body.y0, dy), y1 = Math.max(body.y1, dy + a.height)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const ax = x - dx, ay = y - dy
    const ia = ax >= 0 && ay >= 0 && ax < a.width && ay < a.height ? (ay * a.width + ax) * 4 : -1
    const ib = x >= body.x0 && x < body.x1 && y >= body.y0 && y < body.y1 ? (y * b.width + x) * 4 : -1
    const onA = ia >= 0 && a.data[ia + 3]! >= OPAQUE, onB = ib >= 0 && b.data[ib + 3]! >= OPAQUE
    if (!onA && !onB) continue
    count++
    if (!onA || !onB) { sum += 1; continue }
    const dr = a.data[ia]! - b.data[ib]!, dg = a.data[ia + 1]! - b.data[ib + 1]!, db = a.data[ia + 2]! - b.data[ib + 2]!
    sum += Math.sqrt(dr * dr + dg * dg + db * db) / 441.7
  }
  return count ? sum / count : 1
}

/** Lowest mismatch of the side view against the frame, feet on the frame's feet, over a few sizes and shifts. */
function bestMismatch(side: SideView, image: ImageData, body: Box, mirror: boolean): number {
  let best = 1
  for (const size of SIZES) {
    const fitted = side(Math.max(4, Math.round((body.y1 - body.y0) * size)), mirror)
    const dy = body.y1 - fitted.height
    const centre = Math.round((body.x0 + body.x1 - fitted.width) / 2), reach = (body.x1 - body.x0) >> 1
    for (let dx = centre - reach; dx <= centre + reach; dx++) best = Math.min(best, mismatch(fitted, image, body, dx, dy))
  }
  return best
}

/**
 * How the frame in `body` faces compared with the side view: +1 the same way, −1 mirrored, near 0 when it cannot tell.
 * Compares at most `MATCH_HEIGHT` pixels tall, so large cells and many rows stay quick on the page's thread.
 */
function profileMatch(side: SideView, image: ImageData, body: Box): number {
  const sprite = crop(image, body)
  const frame = sprite.height > MATCH_HEIGHT ? resample(spriteCanvas(sprite), MATCH_HEIGHT, false) : sprite
  const box = opaqueBox(frame, whole(frame)) ?? whole(frame)
  const same = bestMismatch(side, frame, box, false), mirrored = bestMismatch(side, frame, box, true)
  return same + mirrored ? (mirrored - same) / (mirrored + same) : 0
}

/**
 * Indices of the side-view (left-facing) actions of a cleaned job sheet, one row per action and one `cell` per frame,
 * that were drawn facing right. Each frame scores its colour facing plus the side view's facing when it matches the
 * side view.
 */
export function rowsFacingRight(views: ReferenceViews, sheet: ImageData, rows: readonly AtlasRow[], cell: number): number[] {
  const model = facingModel(views)
  const sideFacing = spriteFacing(model, views.profile)
  const side = sideView(views.profile)
  return rows.flatMap((row, r) => {
    if (catalogAction(row.id).facing !== 'left') return []
    const scores: number[] = []
    for (let k = 0; k < row.frames; k++) {
      const body = opaqueBox(sheet, { x0: k * cell, y0: r * cell, x1: (k + 1) * cell, y1: (r + 1) * cell })
      if (body) scores.push(spriteFacing(model, sheet, body) + sideFacing * clamp(profileMatch(side, sheet, body) / FULL_MATCH))
    }
    const mean = scores.reduce((sum, score) => sum + score, 0) / Math.max(1, scores.length)
    return scores.length && mean < FLIP_BELOW && scores.filter(score => score < 0).length * 3 >= scores.length * 2 ? [r] : []
  })
}

/** Whether two boxes stand in one row: they share most of the shorter one's height. */
function sameLine(a: Box, b: Box): boolean {
  const shared = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return shared >= 0.6 * Math.min(a.y1 - a.y0, b.y1 - b.y0)
}

function crop(image: ImageData, box: Box): ImageData {
  const out = new ImageData(box.x1 - box.x0, box.y1 - box.y0)
  for (let y = box.y0; y < box.y1; y++) {
    const start = (y * image.width + box.x0) * 4
    out.data.set(image.data.subarray(start, start + out.width * 4), (y - box.y0) * out.width * 4)
  }
  return out
}

/**
 * The three views of a reference made by the reference prompt (front, side, back, left to right, in one row), or null
 * when the image is not such a sheet (a single picked sprite, a photo, a crowded sheet).
 */
export async function readReferenceViews(file: File): Promise<ReferenceViews | null> {
  const { image, boxes } = findSprites(await readImageFile(file, 40))
  const tallest = Math.max(0, ...boxes.map(box => box.y1 - box.y0))
  const views = boxes.filter(box => box.y1 - box.y0 >= tallest * 0.6).sort((a, b) => a.x0 - b.x0)
  if (views.length !== 3) return null
  const heights = views.map(box => box.y1 - box.y0)
  if (Math.min(...heights) < Math.max(...heights) * 0.75 || !views.every(box => sameLine(box, views[0]!))) return null
  const [front, profile, back] = views.map(box => crop(image, box)) as [ImageData, ImageData, ImageData]
  return { front, profile, back }
}

const knownViews = new WeakMap<File, Promise<ReferenceViews | null>>()

/**
 * Turns the side-view actions of a cleaned job sheet that face right so they face left, judged against a three-view
 * reference. Without such a reference the sheet comes back unchanged.
 */
export async function faceSideViews(file: File, rows: readonly AtlasRow[], cell: number, reference?: File): Promise<{ file: File; mirrored: string[] }> {
  if (!reference || !rows.some(row => catalogAction(row.id).facing === 'left')) return { file, mirrored: [] }
  let views = knownViews.get(reference)
  if (!views) {
    // A failed read is not remembered, so the next sheet tries again.
    views = readReferenceViews(reference).catch(error => { knownViews.delete(reference); throw error })
    knownViews.set(reference, views)
  }
  const found = await views
  if (!found) return { file, mirrored: [] }
  const turn = rowsFacingRight(found, await readImageFile(file, 64), rows, cell)
  let output = file
  for (const index of turn) output = await mirrorRow(output, index, rows[index]!.frames, cell)
  return { file: output, mirrored: turn.map(index => rows[index]!.id) }
}
