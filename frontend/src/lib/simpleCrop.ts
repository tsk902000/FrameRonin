/** Signed per-edge crop: positive values trim that side, negative values add transparent padding. */
export interface CropEdges {
  left: number
  top: number
  right: number
  bottom: number
}

export type CropValidation = 'ok' | 'throughImage' | 'tooLarge' | 'notInteger'

export const SIMPLE_CROP_MAX_SIDE = 16384
export const SIMPLE_CROP_MAX_PIXELS = 32_000_000
export const FULL_IMAGE_EDGES: CropEdges = { left: 0, top: 0, right: 0, bottom: 0 }

export function cropOutputSize(width: number, height: number, edges: CropEdges): { width: number; height: number } {
  return { width: width - edges.left - edges.right, height: height - edges.top - edges.bottom }
}

/**
 * Rejects edge sets that would keep no source pixel or exceed the padded-output limits.
 * The size limits apply only when some edge pads (as in cropImageBlob): a pure trim never grows past the decoded source.
 */
export function validateCropEdges(width: number, height: number, edges: CropEdges): CropValidation {
  const values = [edges.left, edges.top, edges.right, edges.bottom]
  if (!values.every(Number.isInteger)) return 'notInteger'
  const keptW = width - Math.max(0, edges.left) - Math.max(0, edges.right)
  const keptH = height - Math.max(0, edges.top) - Math.max(0, edges.bottom)
  if (keptW < 1 || keptH < 1) return 'throughImage'
  if (Math.min(...values) >= 0) return 'ok'
  const out = cropOutputSize(width, height, edges)
  if (Math.max(out.width, out.height) > SIMPLE_CROP_MAX_SIDE || out.width * out.height > SIMPLE_CROP_MAX_PIXELS) return 'tooLarge'
  return 'ok'
}

/** Edges that trim the image to the bounding box of pixels with alpha above zero, or null when fully transparent. */
export function opaqueBoundsEdges(image: ImageData): CropEdges | null {
  const { width, height, data } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if (!data[row + x * 4 + 3]) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      maxY = y
    }
  }
  if (maxX < 0) return null
  return { left: minX, top: minY, right: width - 1 - maxX, bottom: height - 1 - maxY }
}

/** The box shown by the selection editor never extends past the image, so padding edges clamp to zero. */
export function boxEdges(edges: CropEdges): CropEdges {
  return {
    left: Math.max(0, edges.left),
    top: Math.max(0, edges.top),
    right: Math.max(0, edges.right),
    bottom: Math.max(0, edges.bottom),
  }
}

/** Keep the requested top-left corner but force a fixed box size that stays inside the image. */
export function lockBoxSize(edges: CropEdges, width: number, height: number, boxW: number, boxH: number): CropEdges {
  const w = Math.max(1, Math.min(width, Math.round(boxW)))
  const h = Math.max(1, Math.min(height, Math.round(boxH)))
  const left = Math.max(0, Math.min(width - w, Math.round(edges.left)))
  const top = Math.max(0, Math.min(height - h, Math.round(edges.top)))
  return { left, top, right: width - w - left, bottom: height - h - top }
}

/** Centre a fixed-size box on the current box, used when the size lock is switched on. */
export function centreLockedBox(edges: CropEdges, width: number, height: number, boxW: number, boxH: number): CropEdges {
  const current = boxEdges(edges)
  const curW = width - current.left - current.right
  const curH = height - current.top - current.bottom
  const left = current.left + Math.round((curW - boxW) / 2)
  const top = current.top + Math.round((curH - boxH) / 2)
  return lockBoxSize({ ...current, left, top }, width, height, boxW, boxH)
}
