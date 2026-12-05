/** Minimal z-buffered polygon rasterizer for the building preview (orthographic, flat-shaded). */

export type Raster = {
  width: number; height: number
  color: Uint8ClampedArray<ArrayBuffer>
  depth: Float32Array
  face: Int32Array
  glow: Uint8Array
}

export type Texture = { width: number; height: number; data: Uint8ClampedArray }
export type RasterFace = { index: number; rgb: readonly [number, number, number]; glow: boolean; texture?: Texture | null }

export function createRaster(width: number, height: number, background: readonly [number, number, number]): Raster {
  const color = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    color[i * 4] = background[0]; color[i * 4 + 1] = background[1]; color[i * 4 + 2] = background[2]; color[i * 4 + 3] = 255
  }
  return { width, height, color, depth: new Float32Array(width * height).fill(-Infinity), face: new Int32Array(width * height).fill(-1), glow: new Uint8Array(width * height) }
}

type Vertex = { x: number; y: number; d: number; u: number; v: number }

function writePixel(r: Raster, i: number, f: RasterFace, u: number, v: number): void {
  let [red, green, blue] = f.rgb
  if (f.texture) {
    const t = f.texture
    const tx = Math.min(t.width - 1, Math.max(0, Math.floor(u * t.width))), ty = Math.min(t.height - 1, Math.max(0, Math.floor((1 - v) * t.height)))
    const k = (ty * t.width + tx) * 4
    red = red * t.data[k] / 255; green = green * t.data[k + 1] / 255; blue = blue * t.data[k + 2] / 255
  }
  r.color[i * 4] = red; r.color[i * 4 + 1] = green; r.color[i * 4 + 2] = blue
  r.face[i] = f.index
  r.glow[i] = f.glow ? 1 : 0
}

function triangle(r: Raster, a: Vertex, b: Vertex, c: Vertex, f: RasterFace): void {
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  if (Math.abs(area) < 1e-9) return
  const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(r.width - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
  const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(r.height - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area
      const w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area
      const w2 = 1 - w0 - w1
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
      const i = y * r.width + x, d = w0 * a.d + w1 * b.d + w2 * c.d
      if (d <= r.depth[i]) continue
      r.depth[i] = d
      writePixel(r, i, f, w0 * a.u + w1 * b.u + w2 * c.u, w0 * a.v + w1 * b.v + w2 * c.v)
    }
  }
}

const QUAD_UV = [[0, 0], [1, 0], [1, 1], [0, 1]]

/** Fills a convex polygon given as screen x, y and depth (larger is nearer). */
export function fillPolygon(r: Raster, pts: readonly (readonly [number, number, number])[], f: RasterFace): void {
  const verts = pts.map(([x, y, d], k) => ({ x, y, d, u: QUAD_UV[k % 4][0], v: QUAD_UV[k % 4][1] }))
  for (let k = 1; k + 1 < verts.length; k++) triangle(r, verts[0], verts[k], verts[k + 1], f)
}

/**
 * Darkens pixels where the surface creases or breaks in depth, so parts read clearly.
 * Coplanar neighbours (same normal, same depth) are left alone, which hides z-fighting seams.
 */
export function outlineEdges(r: Raster, normals: Float32Array, strength = 0.72, gap = 0.25): void {
  const { width, height, face, color, depth } = r
  const edge = (i: number, j: number) => {
    const f = face[i], g = face[j]
    if (f === g) return false
    if (g < 0 || Math.abs(depth[i] - depth[j]) > gap) return true
    return normals[f * 3] * normals[g * 3] + normals[f * 3 + 1] * normals[g * 3 + 1] + normals[f * 3 + 2] * normals[g * 3 + 2] < 0.995
  }
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const i = y * width + x
    if (face[i] < 0 || !(edge(i, i + 1) || edge(i, i + width))) continue
    color[i * 4] *= strength; color[i * 4 + 1] *= strength; color[i * 4 + 2] *= strength
  }
}
