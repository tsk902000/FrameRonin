/**
 * Locate the visible Gemini logo before removing it. Output sizes of the Gemini image models map
 * to a logo size and corner margins; resized images get scaled candidates. Each candidate position
 * is scored by normalised cross-correlation of the logo alpha with the image luminance and of
 * their Sobel gradient magnitudes, and only a confident match is removed.
 */
import {
  createApproxAlphaMap,
  getEmbeddedAlphaMask,
  getWatermarkParams,
  getWatermarkSize,
  removeWatermarkReverseAlpha,
  type WatermarkSize,
} from './geminiWatermark'

export interface LogoPlacement { logoSize: number; marginRight: number; marginBottom: number }
export interface WatermarkMatch { size: number; x: number; y: number; confidence: number; source: 'catalogue' | 'scaled' | 'fallback' }

type Tier = '0.5k' | '1k' | '2k' | '4k'
const TIER_PLACEMENT: Readonly<Record<Tier, LogoPlacement>> = {
  '0.5k': { logoSize: 48, marginRight: 32, marginBottom: 32 },
  '1k': { logoSize: 96, marginRight: 64, marginBottom: 64 },
  '2k': { logoSize: 96, marginRight: 64, marginBottom: 64 },
  '4k': { logoSize: 96, marginRight: 64, marginBottom: 64 },
}

/** Published output sizes [tier, width, height] of the Gemini 3.x image and Gemini 2.5 Flash image models. */
const OUTPUT_SIZES: readonly (readonly [Tier, number, number])[] = [
  ['0.5k', 512, 512], ['0.5k', 256, 1024], ['0.5k', 192, 1536], ['0.5k', 424, 632], ['0.5k', 632, 424], ['0.5k', 448, 600], ['0.5k', 1024, 256],
  ['0.5k', 600, 448], ['0.5k', 464, 576], ['0.5k', 576, 464], ['0.5k', 1536, 192], ['0.5k', 384, 688], ['0.5k', 688, 384], ['0.5k', 792, 168],
  ['1k', 1024, 1024], ['1k', 512, 2064], ['1k', 352, 2928], ['1k', 848, 1264], ['1k', 1264, 848], ['1k', 896, 1200], ['1k', 2064, 512],
  ['1k', 1200, 896], ['1k', 928, 1152], ['1k', 1152, 928], ['1k', 2928, 352], ['1k', 768, 1376], ['1k', 1376, 768], ['1k', 1408, 768], ['1k', 1584, 672],
  ['2k', 2048, 2048], ['2k', 512, 2048], ['2k', 384, 3072], ['2k', 1696, 2528], ['2k', 2528, 1696], ['2k', 1792, 2400], ['2k', 2048, 512],
  ['2k', 2400, 1792], ['2k', 1856, 2304], ['2k', 2304, 1856], ['2k', 3072, 384], ['2k', 1536, 2752], ['2k', 2752, 1536], ['2k', 3168, 1344],
  ['4k', 4096, 4096], ['4k', 2048, 8192], ['4k', 1536, 12288], ['4k', 3392, 5056], ['4k', 5056, 3392], ['4k', 3584, 4800], ['4k', 8192, 2048],
  ['4k', 4800, 3584], ['4k', 3712, 4608], ['4k', 4608, 3712], ['4k', 12288, 1536], ['4k', 3072, 5504], ['4k', 5504, 3072], ['4k', 6336, 2688],
  ['1k', 832, 1248], ['1k', 1248, 832], ['1k', 864, 1184], ['1k', 1184, 864], ['1k', 896, 1152], ['1k', 1152, 896], ['1k', 768, 1344],
  ['1k', 1344, 768], ['1k', 1536, 672],
]

const MAX_ASPECT_DELTA = 0.02
const MAX_SCALE_MISMATCH = 0.12
const MIN_LOGO = 24
const MAX_LOGO = 192
const SEARCH_RADIUS = 4
const MAX_SCALED_CANDIDATES = 3
/** Minimum combined correlation for removing a logo. */
export const DETECTION_THRESHOLD = 0.45

const key = (p: LogoPlacement) => `${p.logoSize}:${p.marginRight}:${p.marginBottom}`

type Candidate = { placement: LogoPlacement; source: WatermarkMatch['source'] }

/**
 * Placements that are always tried as well: the legacy GeminiWatermarkTool rule (96 px only when both
 * sides exceed 1024, else 48 px) and both standard logo sizes. A catalogue size alone is not enough,
 * because the same output size is seen with either logo.
 */
function fallbackPlacements(width: number, height: number): LogoPlacement[] {
  const legacy = getWatermarkSize(width, height)
  const standard = (size: WatermarkSize): LogoPlacement => {
    const { margin } = getWatermarkParams(width, height, size)
    return { logoSize: size, marginRight: margin, marginBottom: margin }
  }
  return [standard(legacy), standard(48), standard(96)]
}

/** Catalogue placements scaled to a resized image, closest catalogue size first. */
function scaledPlacements(width: number, height: number): LogoPlacement[] {
  const aspect = width / height
  return OUTPUT_SIZES.map(([tier, w, h]) => {
    const sx = width / w, sy = height / h
    const aspectDelta = Math.abs(aspect - w / h) / (w / h)
    const mismatch = Math.abs(sx - sy) / Math.max(sx, sy)
    if (aspectDelta > MAX_ASPECT_DELTA || mismatch > MAX_SCALE_MISMATCH) return undefined
    const base = TIER_PLACEMENT[tier], scale = (sx + sy) / 2
    const placement = { logoSize: Math.max(MIN_LOGO, Math.min(MAX_LOGO, Math.round(base.logoSize * scale))),
      marginRight: Math.max(8, Math.round(base.marginRight * sx)), marginBottom: Math.max(8, Math.round(base.marginBottom * sy)) }
    return { placement, rank: aspectDelta + mismatch + Math.abs(Math.log(scale)) * 0.01 }
  }).filter((item): item is { placement: LogoPlacement; rank: number } => !!item)
    .sort((a, b) => a.rank - b.rank).map(item => item.placement)
}

/**
 * Logo placements to try for an image size, best first: the catalogue placement for an exact output
 * size (or up to three scaled ones for a resized image), then the fallbacks. Detection keeps the best score.
 */
export function placementCandidates(width: number, height: number): Candidate[] {
  const out: Candidate[] = []
  const seen = new Set<string>()
  const add = (placement: LogoPlacement, source: Candidate['source']) => {
    if (seen.has(key(placement))) return
    seen.add(key(placement))
    out.push({ placement, source })
  }
  const exact = OUTPUT_SIZES.find(([, w, h]) => w === width && h === height)
  if (exact) add(TIER_PLACEMENT[exact[0]], 'catalogue')
  else for (const placement of scaledPlacements(width, height)) {
    if (out.length >= MAX_SCALED_CANDIDATES) break
    add(placement, 'scaled')
  }
  for (const placement of fallbackPlacements(width, height)) add(placement, 'fallback')
  return out
}

function luminance(image: ImageData, x: number, y: number): number {
  const i = (y * image.width + x) * 4
  return 0.299 * image.data[i] + 0.587 * image.data[i + 1] + 0.114 * image.data[i + 2]
}

function sobel(values: Float32Array, size: number): Float32Array {
  const out = new Float32Array(size * size)
  const at = (x: number, y: number) => values[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)
      out[y * size + x] = Math.hypot(gx, gy)
    }
  }
  return out
}

/** Pearson correlation of two equal-length arrays (0 when either is flat). */
export function correlation(a: Float32Array, b: Float32Array): number {
  let ma = 0, mb = 0
  for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i] }
  ma /= a.length; mb /= b.length
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - ma, db = b[i] - mb
    ab += da * db; aa += da * da; bb += db * db
  }
  return aa > 1e-9 && bb > 1e-9 ? ab / Math.sqrt(aa * bb) : 0
}

/** Bilinear resize of a square alpha map. */
export function resizeAlpha(source: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return source
  const out = new Float32Array(to * to)
  for (let y = 0; y < to; y++) {
    for (let x = 0; x < to; x++) {
      const sx = Math.max(0, (x + 0.5) * from / to - 0.5), sy = Math.max(0, (y + 0.5) * from / to - 0.5)
      const x0 = Math.min(from - 1, Math.floor(sx)), y0 = Math.min(from - 1, Math.floor(sy))
      const x1 = Math.min(from - 1, x0 + 1), y1 = Math.min(from - 1, y0 + 1), fx = sx - x0, fy = sy - y0
      out[y * to + x] = (source[y0 * from + x0] * (1 - fx) + source[y0 * from + x1] * fx) * (1 - fy)
        + (source[y1 * from + x0] * (1 - fx) + source[y1 * from + x1] * fx) * fy
    }
  }
  return out
}

function scoreAt(image: ImageData, alpha: Float32Array, alphaEdges: Float32Array, size: number, x: number, y: number): number {
  const patch = new Float32Array(size * size)
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) patch[py * size + px] = luminance(image, x + px, y + py)
  return 0.5 * correlation(alpha, patch) + 0.5 * correlation(alphaEdges, sobel(patch, size))
}

/** Find the most likely logo position; undefined when nothing passes the threshold. */
export function detectWatermark(image: ImageData, baseAlpha: Float32Array, baseSize: number, threshold = DETECTION_THRESHOLD): WatermarkMatch | undefined {
  let best: WatermarkMatch | undefined
  for (const { placement, source } of placementCandidates(image.width, image.height)) {
    const size = placement.logoSize
    const alpha = resizeAlpha(baseAlpha, baseSize, size)
    const edges = sobel(alpha, size)
    const x0 = image.width - placement.marginRight - size, y0 = image.height - placement.marginBottom - size
    for (let dy = -SEARCH_RADIUS; dy <= SEARCH_RADIUS; dy++) {
      for (let dx = -SEARCH_RADIUS; dx <= SEARCH_RADIUS; dx++) {
        const x = x0 + dx, y = y0 + dy
        if (x < 0 || y < 0 || x + size > image.width || y + size > image.height) continue
        const confidence = scoreAt(image, alpha, edges, size, x, y)
        if (!best || confidence > best.confidence) best = { size, x, y, confidence, source }
      }
    }
  }
  return best && best.confidence >= threshold ? best : undefined
}

/** Detection works on the 48 px logo alpha; a 96 px logo is modelled as that mask at 85 % strength. */
const BASE_LOGO = 48
const LARGE_LOGO_STRENGTH = 0.85

export interface WatermarkRemoval {
  blob: Blob
  /** The removed logo, or undefined when none passed the threshold (the input is returned unchanged). */
  match?: WatermarkMatch
}

/**
 * Find the Gemini logo and remove it only when the match is confident; otherwise return the input untouched.
 * Used by every one-click pipeline, so a clean image is never erased at a guessed corner.
 */
export async function detectAndRemoveGeminiWatermark(blob: Blob): Promise<WatermarkRemoval> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) { bitmap.close(); throw new Error('ERR_CANVAS') }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const base = await getEmbeddedAlphaMask(BASE_LOGO).catch(() => ({ alpha: createApproxAlphaMap(BASE_LOGO), width: BASE_LOGO, height: BASE_LOGO }))
  const match = detectWatermark(image, base.alpha, base.width)
  if (!match) return { blob }
  const alpha = resizeAlpha(base.alpha, base.width, match.size)
  removeWatermarkReverseAlpha(image, alpha, match.size, match.size, match.x, match.y, 255, match.size >= 96 ? LARGE_LOGO_STRENGTH : 1)
  ctx.putImageData(image, 0, 0)
  const cleaned = await new Promise<Blob>((resolve, reject) => canvas.toBlob(out => (out ? resolve(out) : reject(new Error('ERR_TOBLOB'))), 'image/png'))
  return { blob: cleaned, match }
}

/** Blob-to-blob form of detectAndRemoveGeminiWatermark for the one-click pipelines. */
export async function removeDetectedGeminiWatermark(blob: Blob): Promise<Blob> {
  return (await detectAndRemoveGeminiWatermark(blob)).blob
}
