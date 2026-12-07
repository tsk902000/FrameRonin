/**
 * Shared crisp pixel-art downscaling helpers for high-resolution AI outputs.
 *
 * NEVER uses smooth bilinear/bicubic color-averaging on pixel art (which blurs 1px dark eyes,
 * faces, and outlines into grey mush). Instead:
 * 1. `trySnapNativePixelGrid`: FFT + Sobel native pixel-grid snapping (`getPerfectPixel` majority vote)
 *    for single-character / large pixel-art crops (>= 160px).
 * 2. `downsampleModeCrisp`: block-wise majority-mode pixel sampler that picks an ACTUAL pixel color
 *    from each mapped source block (preserving dark high-contrast eye/outline pixels on center hits
 *    and eliminating semi-transparent edge fringes) — 100% razor-sharp with zero color blur.
 */
import { getPerfectPixel, PERFECT_PIXEL_MAX_SIDE } from './perfectPixel/perfectPixel'
import { alphaBounds, context2d, cropCanvas, newCanvas, scaleCanvas } from './spriteCanvas'

function imageCanvas(image: ImageData): HTMLCanvasElement {
  const out = newCanvas(image.width, image.height)
  context2d(out).putImageData(image, 0, 0)
  return out
}

/**
 * Crisp mode-based pixel-art downscaler for any source rectangle `(sx, sy, sw, sh)` → `(dstW, dstH)`.
 * Picks actual source pixel colors (quantized-mode majority per block, with center-outline preservation)
 * instead of averaging colors across pixel boundaries. Produces razor-sharp faces, eyes, and 1px outlines.
 */
export function downsampleModeCrisp(
  srcData: Uint8ClampedArray,
  srcW: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dstW: number,
  dstH: number,
  opaqueBg?: { r: number; g: number; b: number },
): ImageData {
  const tw = Math.max(1, Math.round(dstW))
  const th = Math.max(1, Math.round(dstH))
  const out = new ImageData(tw, th)
  const dst = out.data

  // Pre-allocated small bucket arrays for fast per-block majority voting (zero GC churn per pixel).
  const bucketKeys: number[] = []
  const bucketCounts: number[] = []
  const bucketRepR: number[] = []
  const bucketRepG: number[] = []
  const bucketRepB: number[] = []

  const isBg = (r: number, g: number, b: number) =>
    opaqueBg !== undefined &&
    Math.abs(r - opaqueBg.r) + Math.abs(g - opaqueBg.g) + Math.abs(b - opaqueBg.b) <= 32

  for (let oy = 0; oy < th; oy++) {
    const by0 = sy + Math.floor((oy * sh) / th)
    const by1 = Math.max(by0 + 1, sy + Math.floor(((oy + 1) * sh) / th))
    const cy = Math.min(by1 - 1, Math.floor((by0 + by1) / 2))

    for (let ox = 0; ox < tw; ox++) {
      const bx0 = sx + Math.floor((ox * sw) / tw)
      const bx1 = Math.max(bx0 + 1, sx + Math.floor(((ox + 1) * sw) / tw))
      const cx = Math.min(bx1 - 1, Math.floor((bx0 + bx1) / 2))

      let total = 0
      let opaque = 0
      let fgCount = 0
      bucketKeys.length = 0
      bucketCounts.length = 0
      bucketRepR.length = 0
      bucketRepG.length = 0
      bucketRepB.length = 0

      // Track darkest foreground pixel in the block to preserve crisp 1px dark eyes & outlines.
      let minLuma = 999
      let darkR = 0, darkG = 0, darkB = 0
      let maxLuma = -1

      const cIdx = (cy * srcW + cx) * 4
      const cA = srcData[cIdx + 3]!
      const cR = srcData[cIdx]!, cG = srcData[cIdx + 1]!, cB = srcData[cIdx + 2]!
      const cLuma = cR * 0.299 + cG * 0.587 + cB * 0.114
      const centerIsFg = cA >= 128 && !isBg(cR, cG, cB)

      for (let y = by0; y < by1; y++) {
        const rowOff = y * srcW
        for (let x = bx0; x < bx1; x++) {
          total++
          const idx = (rowOff + x) * 4
          const a = srcData[idx + 3]!
          if (a < 128) continue
          opaque++
          const r = srcData[idx]!, g = srcData[idx + 1]!, b = srcData[idx + 2]!
          if (isBg(r, g, b)) continue
          fgCount++

          const luma = r * 0.299 + g * 0.587 + b * 0.114
          if (luma < minLuma) {
            minLuma = luma; darkR = r; darkG = g; darkB = b
          }
          if (luma > maxLuma) maxLuma = luma

          // 5-bit quantized color key groups compression jitter without blurring distinct hues.
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
          let found = -1
          for (let k = 0; k < bucketKeys.length; k++) {
            if (bucketKeys[k] === key) { found = k; break }
          }
          if (found >= 0) {
            bucketCounts[found]!++
            if (x === cx && y === cy) {
              bucketRepR[found] = r; bucketRepG[found] = g; bucketRepB[found] = b
            }
          } else {
            bucketKeys.push(key)
            bucketCounts.push(1)
            bucketRepR.push(r)
            bucketRepG.push(g)
            bucketRepB.push(b)
          }
        }
      }

      const dIdx = (oy * tw + ox) * 4
      // Transparent / background majority check
      if (opaque * 2 < total && !(centerIsFg && opaque * 3 >= total)) {
        dst[dIdx] = 0; dst[dIdx + 1] = 0; dst[dIdx + 2] = 0; dst[dIdx + 3] = 0
        continue
      }
      if (opaqueBg && fgCount * 2 < total && !centerIsFg) {
        dst[dIdx] = opaqueBg.r; dst[dIdx + 1] = opaqueBg.g; dst[dIdx + 2] = opaqueBg.b; dst[dIdx + 3] = 255
        continue
      }

      // If the center pixel is a crisp dark eye/outline contrasting sharply against lighter pixels in the block, keep it!
      if (centerIsFg && cLuma <= 72 && maxLuma - cLuma >= 65) {
        dst[dIdx] = cR; dst[dIdx + 1] = cG; dst[dIdx + 2] = cB; dst[dIdx + 3] = 255
        continue
      }
      // If a strong dark feature (like a 1px eye or dark outline) occupies >= 30% of foreground pixels, preserve it.
      if (minLuma <= 64 && maxLuma - minLuma >= 85 && fgCount >= 2) {
        const darkKey = ((darkR >> 3) << 10) | ((darkG >> 3) << 5) | (darkB >> 3)
        let darkCount = 0
        for (let k = 0; k < bucketKeys.length; k++) {
          if (bucketKeys[k] === darkKey) { darkCount = bucketCounts[k]!; break }
        }
        if (darkCount * 10 >= fgCount * 3) {
          dst[dIdx] = darkR; dst[dIdx + 1] = darkG; dst[dIdx + 2] = darkB; dst[dIdx + 3] = 255
          continue
        }
      }

      // Otherwise pick the majority-mode color bucket (tie-break toward center pixel).
      let best = 0
      let bestCount = -1
      const centerKey = centerIsFg ? (((cR >> 3) << 10) | ((cG >> 3) << 5) | (cB >> 3)) : -1
      for (let k = 0; k < bucketKeys.length; k++) {
        const count = bucketCounts[k]!
        if (count > bestCount || (count === bestCount && bucketKeys[k] === centerKey)) {
          bestCount = count
          best = k
        }
      }

      if (bucketKeys.length > 0) {
        dst[dIdx] = bucketRepR[best]!
        dst[dIdx + 1] = bucketRepG[best]!
        dst[dIdx + 2] = bucketRepB[best]!
        dst[dIdx + 3] = 255
      } else if (opaqueBg) {
        dst[dIdx] = opaqueBg.r; dst[dIdx + 1] = opaqueBg.g; dst[dIdx + 2] = opaqueBg.b; dst[dIdx + 3] = 255
      } else {
        dst[dIdx] = 0; dst[dIdx + 1] = 0; dst[dIdx + 2] = 0; dst[dIdx + 3] = 0
      }
    }
  }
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
 * Downscales pixel artwork cleanly without bilinear blur, dropped 1px outlines, or semi-transparent fringes.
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
  if (work.width <= tw * 1.15 && work.height <= th * 1.15) {
    return scaleCanvas(work, tw, th, false)
  }

  // Crisp majority-mode downscaling: zero bilinear blur, preserves 1px eyes and dark outlines!
  const srcImg = context2d(work).getImageData(0, 0, work.width, work.height)
  const crisp = downsampleModeCrisp(srcImg.data, work.width, 0, 0, work.width, work.height, tw, th)
  return imageCanvas(crisp)
}
