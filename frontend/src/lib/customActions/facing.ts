import { readImageFile } from '../imageFileInput'
import { findSprites } from '../maxSheetClean'
import { catalogAction, type AtlasRow } from './jobs'
import { mirrorRow } from './layers'

/**
 * Which way side-view frames face, judged from the character's own three-view reference, so frames a model drew
 * facing right (Antigravity often does) are turned to face left like the pose guide. Two cues, which must agree:
 * - colours: some show only from the front (face, chest, buckle), some only from the back (hair, cape, quiver). A
 *   sprite facing left has its front colours left of its body's middle and its back colours right of it;
 * - the head: it keeps its look whatever the body and the weapon do, so a frame's head matches the head of the
 *   reference's side view better as it is or mirrored. The reference prompt asks for a left profile; a model can draw
 *   that one backwards as well, so its own facing comes from the colours, and it counts as backwards only when they
 *   say so clearly. A side view they read weakly either way is not judged against: taking a misread one as drawn
 *   backwards would make both cues agree on turning rows that were drawn correctly.
 * Colours alone turned rows that were drawn correctly: a character whose front and back share their colours (a red
 * beard under red hair, one cloth from head to foot) gives them little to go by, and a weapon held out in front in a
 * colour of the back pulls the wrong way. A wrong turn spoils a good row, so a row the cues disagree on stays as drawn.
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
/** A row is turned when its frames' colours average below this, */
const FLIP_BELOW = -0.15
/** their heads match the mirrored side view this much better than the side view, and two in three frames say both. */
const HEAD_AGREES = 0.05
/** A single frame's head says so from here: closer to zero is the noise of a head the match barely found. */
const HEAD_FRAME_AGREES = 0.02
/** From this the colours read the reference's own side view as the left profile that was asked for. */
const SIDE_SURE = 0.1
/** A side view counts as drawn backwards only when the colours read it facing right this clearly. */
const SIDE_BACKWARDS = 0.25
/** Colour distance between black and white, which scales a mismatch to 0–1. */
const MAX_DISTANCE = Math.sqrt(3) * 255
/** A reference view is at least this share of the tallest sprite's height, */
const VIEW_SHARE = 0.6
/** the three views are within this share of each other's height, */
const VIEW_ALIKE = 0.75
/** and they stand in one row, sharing this much of the shorter one's height. */
const LINE_SHARE = 0.6
/** Frames are matched against the side view at most this tall: enough to tell a face from a cape, and quick. */
const MATCH_HEIGHT = 48
/** Share of the side view's height that is its head. The head looks the same whatever the body and the weapon do. */
const HEAD_SHARE = 0.45
/**
 * Head sizes tried, as shares of the sheet's tallest frame: a weapon raised overhead makes that frame taller than the
 * character, and a sheet of crouches has no frame as tall as it.
 */
const HEAD_SIZES = [0.7, 0.85, 1, 1.15]
/** Pixels the head may hang over the frame's edge, for a head the crop cut close. */
const HEAD_SLACK = 2

export interface ReferenceViews { front: ImageData; profile: ImageData; back: ImageData }
/** Per colour bin: positive when the colour shows from the front, negative from the back. */
export interface FacingModel { weight: Float32Array }
interface Box { x0: number; y0: number; x1: number; y1: number }

const binOf = (r: number, g: number, b: number) => ((r >> SHIFT) * LEVELS + (g >> SHIFT)) * LEVELS + (b >> SHIFT)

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

/** The drawn pixels of the side view's head at one size, ready to be laid over a frame. */
interface HeadTemplate { width: number; height: number; xs: Int16Array; ys: Int16Array; rgb: Uint8ClampedArray }
type HeadTemplates = (height: number, mirror: boolean) => HeadTemplate

/** The head of the side view at the sizes asked for, as it is and mirrored, remembering each one it made. */
function headTemplates(side: SideView): HeadTemplates {
  const made = new Map<string, HeadTemplate>()
  return (height, mirror) => {
    const key = `${height}:${mirror}`
    let template = made.get(key)
    if (!template) made.set(key, template = headTemplate(side(height, mirror)))
    return template
  }
}

function headTemplate(view: ImageData): HeadTemplate {
  const height = Math.max(2, Math.round(view.height * HEAD_SHARE))
  const xs: number[] = [], ys: number[] = [], rgb: number[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < view.width; x++) {
    const i = (y * view.width + x) * 4
    if (view.data[i + 3]! < OPAQUE) continue
    xs.push(x)
    ys.push(y)
    rgb.push(view.data[i]!, view.data[i + 1]!, view.data[i + 2]!)
  }
  return { width: view.width, height, xs: Int16Array.from(xs), ys: Int16Array.from(ys), rgb: Uint8ClampedArray.from(rgb) }
}

/**
 * Lowest mean mismatch of the head over every place it can sit on the frame: colour distance where the frame is drawn,
 * 1 where it is not. Only the head's own pixels count, so a weapon or a raised arm beside it costs nothing.
 */
function bestHeadPlacement(head: HeadTemplate, frame: ImageData): number {
  const count = head.xs.length
  let best = 1
  if (!count) return best
  for (let dy = -HEAD_SLACK; dy <= frame.height - head.height + HEAD_SLACK; dy++) {
    for (let dx = -HEAD_SLACK; dx <= frame.width - head.width + HEAD_SLACK; dx++) {
      const limit = best * count
      let sum = 0
      for (let k = 0; k < count && sum < limit; k++) {
        const x = head.xs[k]! + dx, y = head.ys[k]! + dy
        const i = (y * frame.width + x) * 4
        if (x < 0 || y < 0 || x >= frame.width || y >= frame.height || frame.data[i + 3]! < OPAQUE) { sum += 1; continue }
        const dr = head.rgb[k * 3]! - frame.data[i]!, dg = head.rgb[k * 3 + 1]! - frame.data[i + 1]!, db = head.rgb[k * 3 + 2]! - frame.data[i + 2]!
        sum += Math.sqrt(dr * dr + dg * dg + db * db) / MAX_DISTANCE
      }
      if (sum < limit) best = sum / count
    }
  }
  return best
}

/**
 * How the head in the frame faces compared with the side view's head: +1 the same way, −1 mirrored, near 0 when the
 * frame shows no such head. `standing` is the character's height in the frame's own pixels.
 */
function headMatch(heads: HeadTemplates, frame: ImageData, standing: number): number {
  let same = 1, mirrored = 1
  for (const size of HEAD_SIZES) {
    const height = Math.max(8, Math.round(standing * size))
    same = Math.min(same, bestHeadPlacement(heads(height, false), frame))
    mirrored = Math.min(mirrored, bestHeadPlacement(heads(height, true), frame))
  }
  return same + mirrored ? (mirrored - same) / (mirrored + same) : 0
}

/** What one frame says about its facing: by its colours (+1 left, −1 right), and its head against the side view's (+1 the same way, −1 mirrored). */
export interface FrameCues { colour: number; head: number }

/**
 * The cues of every drawn frame of each side-view (left-facing) action of a cleaned job sheet, one row per action and
 * one `cell` per frame; null for the rows of other views.
 */
export function sideRowCues(views: ReferenceViews, sheet: ImageData, rows: readonly AtlasRow[], cell: number): (FrameCues[] | null)[] {
  const model = facingModel(views)
  const heads = headTemplates(sideView(views.profile))
  // A cell that lies outside the sheet holds no frame.
  const bodies = rows.map((row, r) => Array.from({ length: row.frames }, (_, k) =>
    (k + 1) * cell <= sheet.width && (r + 1) * cell <= sheet.height
      ? opaqueBox(sheet, { x0: k * cell, y0: r * cell, x1: (k + 1) * cell, y1: (r + 1) * cell }) : null))
  // Every frame of a sheet is drawn at one scale, so its tallest frame gives the character's height.
  const tallest = Math.max(1, ...bodies.flat().map(body => body ? body.y1 - body.y0 : 0))
  const scale = Math.min(1, MATCH_HEIGHT / tallest)
  return rows.map((row, r) => {
    if (catalogAction(row.id).facing !== 'left') return null
    return bodies[r]!.flatMap(body => {
      if (!body) return []
      const sprite = crop(sheet, body)
      const frame = scale < 1 ? resample(spriteCanvas(sprite), Math.max(1, Math.round(sprite.height * scale)), false) : sprite
      return [{ colour: spriteFacing(model, sheet, body), head: headMatch(heads, frame, tallest * scale) }]
    })
  })
}

/** Which way the reference's own side view faces: +1 left as asked, −1 clearly drawn backwards, 0 when the colours do not say. */
function sideViewFacing(views: ReferenceViews): -1 | 0 | 1 {
  const facing = spriteFacing(facingModel(views), views.profile)
  return facing >= SIDE_SURE ? 1 : facing <= -SIDE_BACKWARDS ? -1 : 0
}

/**
 * Indices of the side-view (left-facing) actions of a cleaned job sheet that were drawn facing right: rows whose
 * colours and whose heads both say so, in the row's average and in at least two of every three frames.
 */
export function rowsFacingRight(views: ReferenceViews, sheet: ImageData, rows: readonly AtlasRow[], cell: number): number[] {
  const side = sideViewFacing(views)
  if (!side) return []
  return sideRowCues(views, sheet, rows, cell).flatMap((cues, r) => {
    if (!cues?.length) return []
    const mean = (pick: (cue: FrameCues) => number) => cues.reduce((sum, cue) => sum + pick(cue), 0) / cues.length
    const right = cues.filter(cue => cue.colour < 0 && cue.head * side < -HEAD_FRAME_AGREES).length
    return mean(cue => cue.colour) < FLIP_BELOW && mean(cue => cue.head) * side < -HEAD_AGREES && right * 3 >= cues.length * 2 ? [r] : []
  })
}

/** Whether two boxes stand in one row: they share most of the shorter one's height. */
function sameLine(a: Box, b: Box): boolean {
  const shared = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return shared >= LINE_SHARE * Math.min(a.y1 - a.y0, b.y1 - b.y0)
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
  const views = boxes.filter(box => box.y1 - box.y0 >= tallest * VIEW_SHARE).sort((a, b) => a.x0 - b.x0)
  if (views.length !== 3) return null
  const heights = views.map(box => box.y1 - box.y0)
  if (Math.min(...heights) < Math.max(...heights) * VIEW_ALIKE || !views.every(box => sameLine(box, views[0]!))) return null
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
