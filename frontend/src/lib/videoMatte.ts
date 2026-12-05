/** Chroma-key matte for extracted video frames: corner-connected or whole-frame, plus inward edge erosion. */
export type VideoMatteMode = 'continuous' | 'full'

export interface VideoMatteOptions {
  mode: VideoMatteMode
  color: [number, number, number]
  /** RGB Euclidean distance treated as background. */
  tolerance: number
  /** Extra distance band that fades from transparent to opaque. */
  feather: number
  /** 0–4: erode the alpha boundary inward by this many pixels. */
  edge: number
}

export const MAX_EDGE_ADJUST = 4

function distance(data: Uint8ClampedArray, i: number, [r, g, b]: [number, number, number]): number {
  return Math.sqrt((data[i]! - r) ** 2 + (data[i + 1]! - g) ** 2 + (data[i + 2]! - b) ** 2)
}

function featherAlpha(dist: number, tolerance: number, feather: number): number {
  if (dist <= tolerance) return 0
  return feather > 0 && dist < tolerance + feather ? Math.round(255 * (dist - tolerance) / feather) : 255
}

/** Whole-frame key: every pixel close to the colour fades out. */
function keyFull(image: ImageData, o: VideoMatteOptions): void {
  const { data } = image
  for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.min(data[i + 3]!, featherAlpha(distance(data, i, o.color), o.tolerance, o.feather))
}

/** 4-connected flood from the top-left pixel; same-colour islands inside the subject stay opaque. */
function keyContinuous(image: ImageData, o: VideoMatteOptions): void {
  const { width, height, data } = image
  const limit = o.tolerance + o.feather
  if (distance(data, 0, o.color) > limit) return
  const seen = new Uint8Array(width * height)
  const stack = [0]
  seen[0] = 1
  while (stack.length) {
    const p = stack.pop()!
    const i = p * 4
    data[i + 3] = Math.min(data[i + 3]!, featherAlpha(distance(data, i, o.color), o.tolerance, o.feather))
    const x = p % width
    for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p + width < width * height ? p + width : -1]) {
      if (q < 0 || seen[q] || distance(data, q * 4, o.color) > limit) continue
      seen[q] = 1
      stack.push(q)
    }
  }
}

/**
 * Minimum filter on alpha (4-neighbourhood) applied `passes` times. Only in-bounds neighbours count,
 * so a subject touching the frame edge is not cut where no background was keyed.
 */
export function erodeAlpha(image: ImageData, passes: number): void {
  const { width, height, data } = image
  const alpha = new Uint8ClampedArray(width * height)
  for (let pass = 0; pass < passes; pass++) {
    for (let p = 0; p < alpha.length; p++) alpha[p] = data[p * 4 + 3]!
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x
        let value = alpha[p]!
        if (x > 0) value = Math.min(value, alpha[p - 1]!)
        if (x < width - 1) value = Math.min(value, alpha[p + 1]!)
        if (y > 0) value = Math.min(value, alpha[p - width]!)
        if (y < height - 1) value = Math.min(value, alpha[p + width]!)
        data[p * 4 + 3] = value
      }
    }
  }
}

/** Keys `image` in place. */
export function applyVideoMatte(image: ImageData, options: VideoMatteOptions): void {
  if (options.mode === 'continuous') keyContinuous(image, options)
  else keyFull(image, options)
  const edge = Math.round(Math.min(MAX_EDGE_ADJUST, Math.max(0, options.edge)))
  if (edge) erodeAlpha(image, edge)
}

/** Decodes a frame data URL, keys it and returns a PNG blob and data URL. */
export async function matteFrameUrl(dataUrl: string, options: VideoMatteOptions): Promise<{ blob: Blob; dataUrl: string }> {
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob())
  const canvas = document.createElement('canvas')
  try {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    const image = context.getImageData(0, 0, canvas.width, canvas.height)
    applyVideoMatte(image, options)
    context.putImageData(image, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('ERR_EXPORT')), 'image/png'))
    return { blob, dataUrl: canvas.toDataURL('image/png') }
  } finally { bitmap.close() }
}

export function parseHexColor(hex: string): [number, number, number] | null {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : null
}
