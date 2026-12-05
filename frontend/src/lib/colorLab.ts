/** sRGB (0–255) to CIE L*a*b* under D65, used for perceptual nearest-colour searches. */
export type Lab = readonly [number, number, number]

const LINEAR = Float64Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

function labF(t: number): number {
  return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const lr = LINEAR[r & 255]!
  const lg = LINEAR[g & 255]!
  const lb = LINEAR[b & 255]!
  const x = (0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
  const z = (0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883
  const fx = labF(x)
  const fy = labF(y)
  const fz = labF(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function labDistance2(a: Lab, b: Lab): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}

export function packRgb(r: number, g: number, b: number): number {
  return (r << 16) | (g << 8) | b
}

export function unpackRgb(packed: number): [number, number, number] {
  return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255]
}

export function rgbHex(packed: number): string {
  return '#' + packed.toString(16).padStart(6, '0')
}
