/** Background handling for the frame-by-frame (lattice) Perfect Pixel mode: transparent, white or green sources. */
export type LatticeBackground = 'auto' | 'white' | 'green'
export type ResolvedBackground = 'transparent' | 'white' | 'green'

export const FOREGROUND_ALPHA = 16
const BORDER_MAJORITY = 0.6

function isWhite(r: number, g: number, b: number): boolean {
  return Math.min(r, g, b) >= 232 && Math.max(r, g, b) - Math.min(r, g, b) <= 24
}

function isGreen(r: number, g: number, b: number): boolean {
  return g >= 96 && g - r >= 48 && g - b >= 48
}

function borderPixels(image: ImageData): number[] {
  const { width: w, height: h } = image
  const out: number[] = []
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1)
  return out
}

/** Classifies the source by its border: mostly transparent, white or green; null when unclear. */
export function detectBackground(image: ImageData): ResolvedBackground | null {
  const d = image.data
  const border = borderPixels(image)
  let transparent = 0
  let white = 0
  let green = 0
  for (const p of border) {
    const i = p * 4
    if (d[i + 3]! < FOREGROUND_ALPHA) transparent++
    else if (isWhite(d[i]!, d[i + 1]!, d[i + 2]!)) white++
    else if (isGreen(d[i]!, d[i + 1]!, d[i + 2]!)) green++
  }
  const n = border.length || 1
  if (transparent / n >= BORDER_MAJORITY) return 'transparent'
  if (white / n >= BORDER_MAJORITY) return 'white'
  if (green / n >= BORDER_MAJORITY) return 'green'
  return null
}

/** White is removed only where connected to the image border, so white highlights inside sprites survive. */
function clearBorderConnected(image: ImageData, match: (i: number) => boolean): Uint8ClampedArray<ArrayBuffer> {
  const { width: w, height: h } = image
  const out = new Uint8ClampedArray(image.data)
  const seen = new Uint8Array(w * h)
  const stack = borderPixels(image).filter((p) => match(p * 4))
  for (const p of stack) seen[p] = 1
  while (stack.length) {
    const p = stack.pop()!
    out[p * 4 + 3] = 0
    const x = p % w
    const next = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p + w < w * h ? p + w : -1]
    for (const n of next) {
      if (n < 0 || seen[n]) continue
      seen[n] = 1
      if (match(n * 4)) stack.push(n)
    }
  }
  return out
}

function clearGreen(image: ImageData): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(image.data)
  for (let i = 0; i < out.length; i += 4) if (isGreen(out[i]!, out[i + 1]!, out[i + 2]!)) out[i + 3] = 0
  return out
}

/** Returns a copy with the background made transparent; throws ERR_LATTICE_BACKGROUND when auto cannot tell. */
export function removeLatticeBackground(image: ImageData, background: LatticeBackground): { image: ImageData; resolved: ResolvedBackground } {
  const detected = detectBackground(image)
  const resolved = background === 'auto' ? detected : background
  if (!resolved) throw new Error('ERR_LATTICE_BACKGROUND')
  if (resolved === 'transparent') return { image: new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), resolved }
  const d = image.data
  const data = resolved === 'white'
    ? clearBorderConnected(image, (i) => d[i + 3]! >= FOREGROUND_ALPHA && isWhite(d[i]!, d[i + 1]!, d[i + 2]!))
    : clearGreen(image)
  return { image: new ImageData(data, image.width, image.height), resolved }
}

/** Foreground mask (1 = visible pixel). */
export function foregroundMask(image: ImageData): Uint8Array {
  const mask = new Uint8Array(image.width * image.height)
  for (let p = 0; p < mask.length; p++) mask[p] = image.data[p * 4 + 3]! >= FOREGROUND_ALPHA ? 1 : 0
  return mask
}
