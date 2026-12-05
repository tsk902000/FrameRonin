import { decodeBoundedRaster } from './rasterDimensions'

export const defaultPoseLayout = { left: 0, right: 0, top: 0, bottom: 0, x: 0, y: 0 }
export type PoseLayout = typeof defaultPoseLayout
type Endpoints = Partial<Record<'start' | 'end', File>>
const colors = ['#00ff00', '#ff00ff', '#00ffff', '#ffffff', '#000000']

function chooseColor(images: ImageBitmap[]) {
  const distances = colors.map(() => Infinity)
  const sample = document.createElement('canvas')
  sample.width = sample.height = 64
  const ctx = sample.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const candidates = colors.map((color) => parseInt(color.slice(1), 16))
  for (const image of images) {
    ctx.clearRect(0, 0, 64, 64)
    ctx.drawImage(image, 0, 0, 64, 64)
    const pixels = ctx.getImageData(0, 0, 64, 64).data
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue
      candidates.forEach((rgb, index) => {
        const distance =
          (pixels[i] - (rgb >> 16)) ** 2 +
          (pixels[i + 1] - ((rgb >> 8) & 255)) ** 2 +
          (pixels[i + 2] - (rgb & 255)) ** 2
        distances[index] = Math.min(distances[index], distance)
      })
    }
  }
  return colors[distances.indexOf(Math.max(...distances))]
}

export async function prepareEndpoints(files: Endpoints, layout: PoseLayout, background: string) {
  const bitmaps: ImageBitmap[] = []
  const prepared: Endpoints = {}
  try {
    for (const value of Object.values(layout))
      if (!Number.isInteger(value) || Math.abs(value) > 4096) throw new Error('Invalid pixel offset')
    if (Math.min(layout.left, layout.right, layout.top, layout.bottom) < 0) throw new Error('Invalid padding')
    const entries = Object.entries(files).filter((entry): entry is ['start' | 'end', File] => !!entry[1])
    for (const [, file] of entries)
      bitmaps.push(await decodeBoundedRaster(file, 20 * 1024 * 1024, 32_000_000))
    if (!bitmaps.length) return { files: prepared, side: 0, color: '' }
    const width = bitmaps[0].width + layout.left + layout.right + 2 * Math.abs(layout.x)
    const height = bitmaps[0].height + layout.top + layout.bottom + 2 * Math.abs(layout.y)
    const side = 64 * Math.ceil(Math.max(width, height) / 64)
    if (side * side > 32_000_000 || side > 8192)
      throw new Error(`Required canvas ${side}×${side} exceeds 32 MP or 8192 px`)
    const color = background === 'auto' ? chooseColor(bitmaps) : background
    if (!/^#[0-9a-f]{6}$/i.test(color) && color !== 'transparent') throw new Error('Invalid background')
    for (const [index, [role, file]] of entries.entries()) {
      const image = bitmaps[index]
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = side
      const ctx = canvas.getContext('2d')!
      if (color !== 'transparent') {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, side, side)
      }
      const x = Math.floor((side - image.width + layout.left - layout.right) / 2) + layout.x
      const y = Math.floor((side - image.height + layout.top - layout.bottom) / 2) + layout.y
      if (x < 0 || y < 0 || x + image.width > side || y + image.height > side) {
        throw new Error(
          `The ${image.width}×${image.height} end pose does not fit the ${side}×${side} first-frame canvas. Increase the padding.`,
        )
      }
      ctx.drawImage(image, x, y)
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG')))),
      )
      prepared[role] = new File([png], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' })
    }
    return { files: prepared, side, color }
  } finally {
    bitmaps.forEach((image) => image.close())
  }
}
