import { decodeBoundedRaster } from './rasterDimensions'

// Stable IDs follow palette order. Colors describe sRGB targets, independent of any bead manufacturer.
export const beadPalette = [
  '#171717', '#565656', '#AAAAAA', '#FFFFFF', '#712F3B', '#CE3545', '#F18A9E', '#F2BDAB',
  '#97542F', '#DE772E', '#F4AB45', '#F9DC65', '#77753C', '#3D7546', '#69A454', '#ABD988',
  '#2E6F74', '#48A39B', '#8ED6CA', '#253D70', '#4269AD', '#72A9DC', '#795CA3', '#BB90CC',
]

export function readBeadPalette(text: string) {
  const colors = text.trim().split(/[\s,;]+/).map(c => c.toUpperCase())
  if (!colors.length || colors.length > 32 || colors.some(c => !/^#[\dA-F]{6}$/.test(c)) ||
      new Set(colors).size !== colors.length) throw new Error('palette')
  return colors
}

export async function makeBeadPattern(file: File, edge: number, palette: string[]) {
  if (!Number.isInteger(edge) || edge < 1 || edge > 64) throw new Error('size')
  const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, 16_000_000)
  try {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = new OffscreenCanvas(width, height).getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(bitmap, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height).data
    const colors = palette.map(hex => ({
      hex, count: 0, rgb: [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)),
    }))
    const cells = new Int16Array(width * height).fill(-1)
    let total = 0
    for (let i = 0; i < cells.length; i++) {
      const offset = i * 4
      if (pixels[offset + 3] < 128) continue
      let best = 0, distance = Infinity
      for (let j = 0; j < colors.length; j++) {
        const [r, g, b] = colors[j].rgb
        const score = 0.299 * (pixels[offset] - r) ** 2 + 0.587 * (pixels[offset+1] - g) ** 2 + 0.114 * (pixels[offset+2] - b) ** 2
        if (score < distance) { best = j; distance = score }
      }
      cells[i] = best
      colors[best].count++
      total++
    }
    return { width, height, cells, colors, total }
  } finally { bitmap.close() }
}

type Pattern = Awaited<ReturnType<typeof makeBeadPattern>>
export const beadId = (index: number) => String(index + 1).padStart(2, '0')

export function patternCsv(pattern: Pattern) {
  const rows = pattern.colors.flatMap((c, i) => c.count ? [`${beadId(i)},${c.hex},${c.count}`] : [])
  return ['id,hex,count', ...rows].join('\r\n') + '\r\n'
}

export function patternSvg({ cells, width, height, colors, total }: Pattern) {
  const step = 24, left = 30, top = 44
  const gridW = width * step, gridH = height * step
  const used = colors.flatMap((c, i) => c.count ? [{ ...c, id: beadId(i) }] : [])
  const outW = Math.max(210, left + gridW + 12)
  const legendCols = Math.max(1, Math.floor((outW - 16) / 150))
  const legendY = top + gridH + 20
  const outH = legendY + 24 * Math.ceil(used.length / legendCols) + 12
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}" font-family="sans-serif" font-size="12"><title>Bead pattern</title><rect width="100%" height="100%" fill="white"/><text x="8" y="14">${width} × ${height} · ${total}</text>`]
  for (let x = 0; x < width; x++) svg.push(`<text x="${left + (x + 0.5) * step}" y="${top - 5}" text-anchor="middle">${x + 1}</text>`)
  for (let y = 0; y < height; y++) svg.push(`<text x="${left - 4}" y="${top + y * step + 16}" text-anchor="end">${y + 1}</text>`)
  cells.forEach((index, i) => {
    const x = left + i % width * step, y = top + Math.floor(i / width) * step
    const color = colors[index]
    svg.push(`<rect x="${x}" y="${y}" width="${step}" height="${step}" fill="${color?.hex ?? '#FFFFFF'}" stroke="#AAA" stroke-width="0.6"/>`)
    if (!color) return
    const [r, g, b] = color.rgb
    const ink = r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111' : '#FFF'
    svg.push(`<text x="${x + 12}" y="${y + 16}" text-anchor="middle" fill="${ink}">${beadId(index)}</text>`)
  })
  used.forEach((color, i) => {
    const x = 8 + i % legendCols * 150, y = legendY + Math.floor(i / legendCols) * 24
    svg.push(`<rect x="${x}" y="${y - 11}" width="12" height="12" fill="${color.hex}" stroke="#888"/><text x="${x + 17}" y="${y}">${color.id} · ${color.hex} × ${color.count}</text>`)
  })
  return svg.join('') + '</svg>'
}
