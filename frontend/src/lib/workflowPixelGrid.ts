export const pixelGridDefaults = {
  px_gMode: 0,
  px_gSize: 4,
  px_gMax: 16,
  px_recon: 1,
  px_regEn: 1,
  px_regTh: 130,
  px_qEn: 1,
  px_qCol: 64,
  px_qDel: 2,
}
export const pixelGridControls = [
  ['px_gMode', 'Manual grid', '手动网格', '手動グリッド', 0, 1],
  ['px_gSize', 'Cell size', '网格大小', 'セルサイズ', 1, 512],
  ['px_gMax', 'Maximum automatic grid', '自动网格上限', '自動グリッド上限', 1, 128],
  ['px_recon', 'Reconstruct pixels', '重建像素', 'ピクセルを再構成', 0, 1],
  ['px_regEn', 'Merge adjacent colors', '合并相邻颜色', '隣接色を統合', 0, 1],
  ['px_regTh', 'Merge threshold ×100', '区域阈值 ×100', '統合しきい値 ×100', 0, 44200],
  ['px_qEn', 'Quantize palette', '量化调色板', 'パレットを量子化', 0, 1],
  ['px_qCol', 'Palette colors', '颜色数', '色数', 2, 4096],
  ['px_qDel', 'Palette merge distance', '颜色合并阈值', '色の統合距離', 0, 442],
] as const

function edgeStrength(data: Uint8ClampedArray, a: number, b: number) {
  const alpha = Math.min(data[a + 3], data[b + 3]) / 255
  return (
    Math.abs(data[a + 3] - data[b + 3]) +
    alpha * (Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]))
  )
}
export function automaticGrid(image: ImageData, max: number) {
  const { width, height, data } = image
  const xEnergy = new Float64Array(width),
    yEnergy = new Float64Array(height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (x) xEnergy[x] += edgeStrength(data, i, i - 4)
      if (y) yEnergy[y] += edgeStrength(data, i, i - width * 4)
    }
  const total = xEnergy.reduce((a, b) => a + b, 0) + yEnergy.reduce((a, b) => a + b, 0)
  let best = 1,
    bestScore = 0.7
  if (!total) return best
  for (let size = 2; size <= Math.min(max, Math.max(width, height)); size++) {
    let score = 0
    for (let x = size; x < width; x += size) score += xEnergy[x]
    for (let y = size; y < height; y += size) score += yEnergy[y]
    // Remove the portion of edge energy expected from a random grid.
    score = (score / total - 1 / size) / (1 - 1 / size)
    if (score >= bestScore) {
      best = size
      bestScore = score
    }
  }
  return best
}

export function reduceCells(source: ImageData, size: number) {
  if (size === 1) return source
  const output = new ImageData(Math.ceil(source.width / size), Math.ceil(source.height / size))
  const rgba = new Uint32Array(source.data.buffer, source.data.byteOffset, source.data.length / 4)
  const result = new Uint32Array(output.data.buffer)
  for (let y = 0; y < output.height; y++)
    for (let x = 0; x < output.width; x++) {
      const counts = new Map<number, number>()
      let color = 0,
        highest = 0
      for (let sy = y * size; sy < Math.min(source.height, (y + 1) * size); sy++)
        for (let sx = x * size; sx < Math.min(source.width, (x + 1) * size); sx++) {
          const i = sy * source.width + sx
          const value = source.data[i * 4 + 3] ? rgba[i] : 0
          const count = (counts.get(value) ?? 0) + 1
          counts.set(value, count)
          if (count > highest) {
            color = value
            highest = count
          }
        }
      result[y * output.width + x] = color
    }
  return output
}

function mergeRegions(image: ImageData, threshold: number) {
  const { data, width, height } = image
  const seen = new Uint8Array(width * height)
  const queue = new Uint32Array(seen.length)
  for (let seed = 0; seed < seen.length; seed++) {
    if (seen[seed] || !data[seed * 4 + 3]) continue
    let front = 0,
      back = 1
    queue[0] = seed
    seen[seed] = 1
    const r = data[seed * 4],
      g = data[seed * 4 + 1],
      b = data[seed * 4 + 2],
      alpha = data[seed * 4 + 3]
    function add(n: number) {
      const i = n * 4
      if (
        seen[n] ||
        data[i + 3] !== alpha ||
        (data[i] - r) ** 2 + (data[i + 1] - g) ** 2 + (data[i + 2] - b) ** 2 > threshold ** 2
      )
        return
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      seen[n] = 1
      queue[back++] = n
    }
    while (front < back) {
      const n = queue[front++],
        x = n % width
      if (x) add(n - 1)
      if (x + 1 < width) add(n + 1)
      if (n >= width) add(n - width)
      if (n + width < seen.length) add(n + width)
    }
  }
}

export async function pixelGridResize(
  blob: Blob,
  raw: Record<string, number>,
  quantize: (image: ImageData, colors: number, delta: number) => Promise<ImageData>,
) {
  const p = { ...pixelGridDefaults }
  for (const [key, , , , min, max] of pixelGridControls)
    p[key] = Math.max(min, Math.min(max, Math.round(raw[key] ?? p[key])))
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width * bitmap.height > 16_000_000) throw Error('Pixel grid: 16 MP input limit')
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    let image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    if (p.px_recon) image = reduceCells(image, p.px_gMode ? p.px_gSize : automaticGrid(image, p.px_gMax))
    if (p.px_regEn && p.px_regTh) mergeRegions(image, p.px_regTh / 100)
    if (p.px_qEn) image = await quantize(image, p.px_qCol, p.px_qDel)
    canvas.width = image.width
    canvas.height = image.height
    ctx.putImageData(image, 0, 0)
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG encode failed')))),
    )
  } finally {
    bitmap.close()
  }
}
