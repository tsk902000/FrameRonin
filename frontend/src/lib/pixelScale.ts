/**
 * Shared crisp pixel-art downscaling helper for high-resolution AI outputs.
 *
 * When shrinking high-res AI pseudo-pixel-art (>= 2× target), first attempts FFT + Sobel native
 * pixel-grid snapping (`getPerfectPixel` with majority voting) to eliminate anti-aliased edge halos
 * and preserve 1px dark outlines. Falls back cleanly to area-weighted downsampling with binary
 * alpha hardening when still shrinking (> 1.5×), or exact nearest-neighbor otherwise.
 */
import { getPerfectPixel, PERFECT_PIXEL_MAX_SIDE } from './perfectPixel/perfectPixel'
import { alphaBounds, context2d, cropCanvas, newCanvas, scaleCanvas } from './spriteCanvas'

function imageCanvas(image: ImageData): HTMLCanvasElement {
  const out = newCanvas(image.width, image.height)
  context2d(out).putImageData(image, 0, 0)
  return out
}

/**
 * Attempts FFT + Sobel native pixel-grid snapping (majority-vote per art pixel) on high-resolution AI
 * pseudo-pixel-art outputs. Returns null if no clean lattice is found or aspect ratio drifts.
 */
export function trySnapNativePixelGrid(source: HTMLCanvasElement, trimResult = true): HTMLCanvasElement | null {
  if (Math.max(source.width, source.height) > PERFECT_PIXEL_MAX_SIDE) return null
  if (Math.min(source.width, source.height) < 160) return null
  const srcBounds = alphaBounds(source)
  if (!srcBounds || srcBounds.width < 40 || srcBounds.height < 40) return null
  try {
    const img = context2d(source).getImageData(0, 0, source.width, source.height)
    const snapped = getPerfectPixel(img, { sampleMethod: 'majority', fixSquare: false })
    if (snapped.width < 16 || snapped.height < 16) return null
    if (snapped.width > source.width * 0.65 || snapped.height > source.height * 0.65) return null
    const out = imageCanvas(snapped)
    const outBounds = alphaBounds(out)
    if (!outBounds || outBounds.width < 10 || outBounds.height < 10) return null
    const srcRatio = srcBounds.width / srcBounds.height
    const outRatio = outBounds.width / outBounds.height
    if (Math.abs(srcRatio - outRatio) / Math.max(srcRatio, outRatio) > 0.18) return null
    return trimResult ? cropCanvas(out, outBounds) : out
  } catch {
    return null
  }
}

/**
 * Downscales pixel artwork cleanly without dropping 1px outlines or leaving murky semi-transparent fringes.
 * When `pixel` is false (non-pixel art), uses smooth high-quality resampling.
 */
export function scaleSpriteCrisp(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  pixel = true,
  trimSnapped = true,
): HTMLCanvasElement {
  const tw = Math.max(1, Math.round(targetW))
  const th = Math.max(1, Math.round(targetH))
  if (source.width === tw && source.height === th) return source
  if (!pixel) return scaleCanvas(source, tw, th, true)

  let work = source
  if (source.width >= tw * 2 && source.height >= th * 2) {
    const snapped = trySnapNativePixelGrid(source, trimSnapped)
    if (snapped) work = snapped
  }

  if (work.width === tw && work.height === th) return work
  if (work.width <= tw * 1.5 && work.height <= th * 1.5) {
    return scaleCanvas(work, tw, th, false)
  }

  const out = scaleCanvas(work, tw, th, true)
  const ctx = context2d(out)
  const img = ctx.getImageData(0, 0, tw, th)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128) {
      d[i] = 0
      d[i + 1] = 0
      d[i + 2] = 0
      d[i + 3] = 0
    } else {
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return out
}
