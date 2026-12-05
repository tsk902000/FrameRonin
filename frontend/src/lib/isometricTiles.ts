export type TileSampling = 'nearest' | 'linear'

const MAX_SIDE = 8192
const MAX_PIXELS = 8 * 1024 * 1024

export function fitsTileCanvas(width: number, height: number) {
  return width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS
}

export function tileLayout(width: number, height: number, side: number, columns: number) {
  if (!Number.isSafeInteger(side) || side < 1 || width % side || height % side) throw new Error('isoGrid')
  if (!Number.isSafeInteger(columns) || columns < 1) throw new Error('isoColumnsError')
  const sourceColumns = width / side
  const count = sourceColumns * (height / side)
  const outputWidth = 2 * side * columns
  const outputHeight = side * Math.ceil(count / columns)
  if (!fitsTileCanvas(width, height) || !fitsTileCanvas(outputWidth, outputHeight)) throw new Error('isoLimit')
  return { sourceColumns, count, outputWidth, outputHeight }
}

export function projectTiles(source: ImageData, side: number, columns: number, sampling: TileSampling) {
  const { sourceColumns, count, outputWidth, outputHeight } = tileLayout(source.width, source.height, side, columns)
  const output = new ImageData(outputWidth, outputHeight)
  for (let tile = 0; tile < count; tile++) {
    const sx = (tile % sourceColumns) * side
    const sy = Math.floor(tile / sourceColumns) * side
    const dx = (tile % columns) * 2 * side
    const dy = Math.floor(tile / columns) * side
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < 2 * side; x++) {
        // Invert the clockwise diamond projection at each destination pixel center.
        const offset = (x + 0.5 - side) / 2
        const u = y + 0.5 + offset
        const v = y + 0.5 - offset
        if (u < 0 || v < 0 || u >= side || v >= side) continue
        const dest = ((dy + y) * outputWidth + dx + x) * 4
        if (sampling === 'nearest') {
          const src = ((sy + Math.floor(v)) * source.width + sx + Math.floor(u)) * 4
          for (let c = 0; c < 4; c++) output.data[dest + c] = source.data[src + c]
        } else {
          // Clamp to this tile and blend premultiplied colors to avoid seam and alpha halos.
          const px = Math.max(0, Math.min(side - 1, u - 0.5))
          const py = Math.max(0, Math.min(side - 1, v - 0.5))
          const ix = Math.floor(px), iy = Math.floor(py)
          let alpha = 0, red = 0, green = 0, blue = 0
          for (let j = 0; j <= 1; j++) {
            for (let i = 0; i <= 1; i++) {
              const src = ((sy + Math.min(iy + j, side - 1)) * source.width + sx + Math.min(ix + i, side - 1)) * 4
              const weight = (i ? px - ix : 1 - (px - ix)) * (j ? py - iy : 1 - (py - iy)) * source.data[src + 3]
              alpha += weight
              red += weight * source.data[src]
              green += weight * source.data[src + 1]
              blue += weight * source.data[src + 2]
            }
          }
          if (alpha) {
            output.data[dest] = red / alpha
            output.data[dest + 1] = green / alpha
            output.data[dest + 2] = blue / alpha
            output.data[dest + 3] = alpha
          }
        }
      }
    }
  }
  return output
}
