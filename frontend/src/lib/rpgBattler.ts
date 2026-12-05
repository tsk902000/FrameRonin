import { decodeBoundedRaster } from './rasterDimensions'

// Sprite_Actor.updateFrame uses three adjacent columns per motion and six rows per block.
export const battlerRows = [
  ['walk', 'thrust', 'escape'],
  ['wait', 'swing', 'victory'],
  ['chant', 'missile', 'dying'],
  ['guard', 'skill', 'abnormal'],
  ['damage', 'spell', 'sleep'],
  ['evade', 'item', 'dead'],
] as const

export function battlerPrompt(description: string) {
  return [
    'Create one transparent pixel-art side-view actor PNG for RPG Maker MV/MZ. Preserve the appearance of the reference if supplied.',
    'Canvas 576x384 pixels, 9 columns by 6 rows, 64x64 pixels per cell. Exactly 54 full-body poses with consistent baseline and scale. Face left except when escaping. No captions, borders, shadows on a floor, or gutters.',
    'Within each row draw three consecutive frames per motion, reading left to right.',
    ...battlerRows.map((row, index) => 'Row ' + (index + 1) + ': ' + row.join(', ') + '.'),
    description.trim(),
  ].filter(Boolean).join('\n')
}

// Remove an exact, opaque corner color only through connected edge pixels in each cell.
function clearEdgeColor(data: Uint8ClampedArray) {

  const pixel = (i: number) => i * 4
  const corners = [0, 63, 4032, 4095].map(pixel)
  const same = (a: number, b: number) => data[a] === data[b] && data[a+1] === data[b+1] && data[a+2] === data[b+2]
  const sample = corners.find(p => data[p+3] === 255 && corners.filter(q => data[q+3] === 255 && same(p,q)).length >= 3)
  if (sample === undefined) return
  const queue: number[] = []
  const add = (i: number) => {
    const p = pixel(i)
    if (data[p+3] === 255 && same(p,sample)) {
      data[p+3] = 0
      queue.push(i)
    }
  }
  for (let i = 0; i < 64; i++) {
    add(i)
    add(4032 + i)
    add(i * 64)
    add(i * 64 + 63)
  }
  for (let index = 0; index < queue.length; index++) {
    const i = queue[index]
    if (i % 64 > 0) add(i - 1)
    if (i % 64 < 63) add(i + 1)
    if (i >= 64) add(i - 64)
    if (i < 4032) add(i + 64)
  }
}
export async function prepareBattler(file: File, repair?: { clearBackground: boolean }) {
  const image = await decodeBoundedRaster(file, 64 * 1024 * 1024, 32_000_000)
  try {
    if (image.width < 9 || image.height < 6 || (!repair && image.width * 2 !== image.height * 3)) throw new Error('3:2')
    const canvas = document.createElement('canvas')
    canvas.width = 576
    canvas.height = 384
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    if (repair) {
      const cellCanvas = document.createElement('canvas')
      cellCanvas.width = cellCanvas.height = 64
      const cellCtx = cellCanvas.getContext('2d')!
      const scale = Math.min(64 / (image.width / 9), 64 / (image.height / 6))
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 9; col++) {
          const x = Math.round(col * image.width / 9)
          const y = Math.round(row * image.height / 6)
          const w = Math.round((col + 1) * image.width / 9) - x
          const h = Math.round((row + 1) * image.height / 6) - y
          const dw = Math.min(64, Math.max(1, Math.round(w * scale)))
          const dh = Math.min(64, Math.max(1, Math.round(h * scale)))
          const px = col * 64, py = row * 64
          if (repair.clearBackground) {
            ctx.drawImage(image, x, y, w, h, px, py, 64, 64)
            const tile = ctx.getImageData(px, py, 64, 64)
            clearEdgeColor(tile.data)
            cellCtx.putImageData(tile, 0, 0)
            ctx.clearRect(px, py, 64, 64)
            ctx.drawImage(cellCanvas, px + Math.floor((64 - dw) / 2), py + 64 - dh, dw, dh)
          } else {
            cellCtx.clearRect(0, 0, 64, 64)
            cellCtx.imageSmoothingEnabled = false
            cellCtx.drawImage(image, x, y, w, h, 0, 0, 64, 64)
            const rgba = cellCtx.getImageData(0, 0, 64, 64).data
            if (!rgba.some((value, index) => index % 4 === 3 && value === 0)) throw new Error('alpha')
            ctx.drawImage(image, x, y, w, h, px + Math.floor((64 - dw) / 2), py + 64 - dh, dw, dh)
          }
        }
      }
    } else {
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    }
    const pixels = ctx.getImageData(0, 0, 576, 384).data
    const occupied = new Uint8Array(54)
    const transparent = new Uint8Array(54)
    for (let y = 0; y < 384; y++) {
      for (let x = 0; x < 576; x++) {
        const cell = Math.floor(y / 64) * 9 + Math.floor(x / 64)
        if (pixels[(y * 576 + x) * 4 + 3]) occupied[cell] = 1
        else transparent[cell] = 1
      }
    }
    if (occupied.includes(0)) {
      const cells = Array.from(occupied).flatMap((value, i) => value ? [] : [Math.floor(i / 9) + 1 + ',' + (i % 9 + 1)])
      throw new Error('empty: ' + cells.join(' / '))
    }
    if (transparent.includes(0)) throw new Error('alpha')
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png'))
    return { png, width: image.width, height: image.height }
  } finally {
    image.close()
  }
}
