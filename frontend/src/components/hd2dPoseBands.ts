import { decodeBoundedRaster } from '../lib/rasterDimensions'

export interface PoseBand { top: number; bottom: number }

export async function readMaxPoseBands(file: File, columns: number, rows: number) {
  const bitmap = await decodeBoundedRaster(file, 4 * 1024 * 1024, 640 * 896)
  try {
    const { width, height } = bitmap
    if (width !== columns * 64 || height !== rows * 64) throw new Error('Invalid Max dimensions')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, width, height)
    const data = pixels.data
    const corners = [0, width - 1, (height - 1) * width, width * height - 1]
    function similar(a: number, b: number) {
      if (data[a + 3] < 16 && data[b + 3] < 16) return true
      return [0, 1, 2, 3].every(channel => Math.abs(data[a + channel] - data[b + channel]) <= 24)
    }
    const matte = corners.find(p => corners.filter(other => similar(4 * p, 4 * other)).length >= 3)
    // Clear only edge-connected matte; enclosed highlights retain their original colors.
    const visited = new Uint8Array(width * height)
    const queue = new Int32Array(width * height)
    let count = 0
    function enqueue(p: number) {
      if (visited[p]) return
      visited[p] = 1
      if (data[p * 4 + 3] < 16 || (matte !== undefined && similar(p * 4, matte * 4))) queue[count++] = p
    }
    for (let x = 0; x < width; x++) { enqueue(x); enqueue((height - 1) * width + x) }
    for (let y = 0; y < height; y++) { enqueue(y * width); enqueue(y * width + width - 1) }
    for (let i = 0; i < count; i++) {
      const p = queue[i]
      if (p % width > 0) enqueue(p - 1)
      if (p % width !== width - 1) enqueue(p + 1)
      if (p >= width) enqueue(p - width)
      if (p + width < width * height) enqueue(p + width)
    }
    for (let i = 0; i < count; i++) data[queue[i] * 4 + 3] = 0
    ctx.putImageData(pixels, 0, 0)
    const bands: PoseBand[] = []
    for (let y = 0; y < height; y++) {
      let occupied = false
      for (let x = 0; x < width && !occupied; x++) occupied = data[(y * width + x) * 4 + 3] > 0
      if (!occupied) continue
      const last = bands[bands.length - 1]
      if (last && y - last.bottom <= 2) last.bottom = y + 1
      else bands.push({ top: y, bottom: y + 1 })
    }
    return { canvas, pixels, bands }
  } finally { bitmap.close() }
}

export function realignPoseBands(source: Awaited<ReturnType<typeof readMaxPoseBands>>, bands: PoseBand[]) {
  const { width, height, data } = source.pixels
  if (!bands.length || bands.length > height / 64 || bands.some(({ top, bottom }, i) =>
    !Number.isInteger(top) || !Number.isInteger(bottom) || top < 0 || bottom > height ||
    top >= bottom || (i > 0 && top < bands[i - 1].bottom))) throw new Error('Invalid pose bands')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const poses = bands.flatMap(({ top, bottom }, row) => Array.from({ length: width / 64 }, (_, col) => {
    let left = width, right = -1, first = height, last = -1
    for (let y = top; y < bottom; y++) {
      for (let x = col * 64; x < (col + 1) * 64; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue
        left = Math.min(x, left); right = Math.max(x, right)
        first = Math.min(y, first); last = Math.max(y, last)
      }
    }
    return { left, top: first, width: right - left + 1, height: last - first + 1, col, row }
  })).filter(pose => pose.width > 0)
  const scale = Math.min(1, ...poses.map(pose => 64 / Math.max(pose.width, pose.height)))
  for (const pose of poses) {
    const w = Math.max(1, Math.round(pose.width * scale)), h = Math.max(1, Math.round(pose.height * scale))
    const x = pose.col * 64 + Math.floor((64 - w) / 2), y = pose.row * 64 + Math.floor((64 - h) / 2)
    ctx.drawImage(source.canvas, pose.left, pose.top, pose.width, pose.height, x, y, w, h)
  }
  return canvas
}
