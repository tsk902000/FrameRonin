import { decodeBoundedRaster } from './rasterDimensions'

export const defaultPoseLayout = { left: 0, right: 0, top: 0, bottom: 0, x: 0, y: 0 }
export type PoseLayout = typeof defaultPoseLayout
type Role = 'start' | 'end'
type Endpoints = Partial<Record<Role, File>>

/** The ten named generation backdrops shared with the companion CLI. */
export const NAMED_BACKGROUNDS = [
  { id: 'white', hex: '#ffffff' }, { id: 'green', hex: '#00ff00' }, { id: 'blue', hex: '#0000ff' },
  { id: 'purple', hex: '#800080' }, { id: 'magenta', hex: '#ff00ff' }, { id: 'cyan', hex: '#00ffff' },
  { id: 'black', hex: '#000000' }, { id: 'gray', hex: '#808080' }, { id: 'red', hex: '#ff0000' },
  { id: 'yellow', hex: '#ffff00' },
] as const
export const MAX_SOURCE_SCALE = 8
const MAX_SIDE = 8192
const MAX_PIXELS = 32_000_000

export interface CanvasSize { width: number; height: number }

export interface EndpointOptions {
  /** Integer nearest-neighbour multiplier applied to every endpoint image. */
  scale?: number
  /** Exact output canvas, e.g. the motion GIF size, instead of the rounded square. */
  canvas?: CanvasSize
  /** Subject area used to size a blank background canvas when no image is supplied. */
  solid?: CanvasSize
  /** Reference pre-processing applied to each decoded image before scaling. */
  transform?: (image: ImageData) => ImageData
}

export interface PreparedEndpoints {
  files: Endpoints
  side: number
  width: number
  height: number
  color: string
  source: CanvasSize
}

function chooseColor(images: readonly HTMLCanvasElement[]): string {
  const colors = NAMED_BACKGROUNDS.map(({ hex }) => hex)
  const distances = colors.map(() => Infinity)
  const sample = document.createElement('canvas')
  sample.width = sample.height = 64
  const ctx = sample.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  const candidates = colors.map((color) => parseInt(color.slice(1), 16))
  for (const image of images) {
    ctx.clearRect(0, 0, 64, 64)
    ctx.drawImage(image, 0, 0, 64, 64)
    const pixels = ctx.getImageData(0, 0, 64, 64).data
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue
      candidates.forEach((rgb, index) => {
        const distance = (pixels[i] - (rgb >> 16)) ** 2 + (pixels[i + 1] - ((rgb >> 8) & 255)) ** 2 + (pixels[i + 2] - (rgb & 255)) ** 2
        distances[index] = Math.min(distances[index], distance)
      })
    }
  }
  return colors[distances.indexOf(Math.max(...distances))]
}

function blankCanvas(width: number, height: number): HTMLCanvasElement {
  if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error(`Required canvas ${width}×${height} exceeds 32 MP or ${MAX_SIDE} px`)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function loadSource(file: File, scale: number, transform?: EndpointOptions['transform']): Promise<HTMLCanvasElement> {
  const bitmap = await decodeBoundedRaster(file, 20 * 1024 * 1024, MAX_PIXELS)
  try {
    let source = blankCanvas(bitmap.width, bitmap.height)
    const ctx = source.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    if (transform) ctx.putImageData(transform(ctx.getImageData(0, 0, source.width, source.height)), 0, 0)
    if (scale > 1) {
      const scaled = blankCanvas(source.width * scale, source.height * scale)
      const scaledCtx = scaled.getContext('2d')!
      scaledCtx.imageSmoothingEnabled = false
      scaledCtx.drawImage(source, 0, 0, scaled.width, scaled.height)
      source = scaled
    }
    return source
  } finally {
    bitmap.close()
  }
}

function validateLayout(layout: PoseLayout, scale: number) {
  for (const value of Object.values(layout))
    if (!Number.isInteger(value) || Math.abs(value) > 4096) throw new Error('Invalid pixel offset')
  if (Math.min(layout.left, layout.right, layout.top, layout.bottom) < 0) throw new Error('Invalid padding')
  if (!Number.isInteger(scale) || scale < 1 || scale > MAX_SOURCE_SCALE) throw new Error('Invalid source scale')
}

/** Canvas for a source of the given size: the fixed size, or a square rounded up to 64 px. */
export function poseCanvasSize(source: CanvasSize, layout: PoseLayout, fixed?: CanvasSize): CanvasSize {
  if (fixed) return { width: fixed.width, height: fixed.height }
  const width = source.width + layout.left + layout.right + 2 * Math.abs(layout.x)
  const height = source.height + layout.top + layout.bottom + 2 * Math.abs(layout.y)
  const side = 64 * Math.ceil(Math.max(width, height) / 64)
  return { width: side, height: side }
}

/** Top-left position of a source on the canvas, honouring asymmetric padding and offsets. */
export function posePlacement(source: CanvasSize, canvas: CanvasSize, layout: PoseLayout): { x: number; y: number } {
  return {
    x: Math.floor((canvas.width - source.width + layout.left - layout.right) / 2) + layout.x,
    y: Math.floor((canvas.height - source.height + layout.top - layout.bottom) / 2) + layout.y,
  }
}

function toPng(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob
    ? resolve(new File([blob], name, { type: 'image/png' }))
    : reject(new Error('PNG')))))
}

async function renderEndpoint(source: HTMLCanvasElement | null, size: CanvasSize, layout: PoseLayout, color: string, name: string) {
  const canvas = blankCanvas(size.width, size.height)
  const ctx = canvas.getContext('2d')!
  if (color !== 'transparent') {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size.width, size.height)
  }
  if (source) {
    const { x, y } = posePlacement(source, size, layout)
    if (x < 0 || y < 0 || x + source.width > size.width || y + source.height > size.height) {
      throw new Error(`The ${source.width}×${source.height} pose does not fit the ${size.width}×${size.height} first-frame canvas. Increase the padding.`)
    }
    ctx.drawImage(source, x, y)
  }
  return toPng(canvas, name.replace(/\.[^.]+$/, '') + '.png')
}

export async function prepareEndpoints(files: Endpoints, layout: PoseLayout, background: string, options: EndpointOptions = {}): Promise<PreparedEndpoints> {
  const scale = options.scale ?? 1
  validateLayout(layout, scale)
  const entries = Object.entries(files).filter((entry): entry is [Role, File] => !!entry[1])
  const sources: HTMLCanvasElement[] = []
  try {
    for (const [, file] of entries) sources.push(await loadSource(file, scale, options.transform))
    const solid = !sources.length && options.solid ? options.solid : undefined
    if (!sources.length && !solid) return { files: {}, side: 0, width: 0, height: 0, color: '', source: { width: 0, height: 0 } }
    const source = sources[0] ?? solid!
    const size = poseCanvasSize(source, layout, options.canvas)
    blankCanvas(size.width, size.height)
    const color = background === 'auto' ? (sources.length ? chooseColor(sources) : NAMED_BACKGROUNDS[0].hex) : background
    if (!/^#[0-9a-f]{6}$/i.test(color) && color !== 'transparent') throw new Error('Invalid background')
    const prepared: Endpoints = {}
    if (solid) prepared.start = await renderEndpoint(null, size, layout, color, 'solid-canvas.png')
    for (const [index, [role, file]] of entries.entries()) {
      prepared[role] = await renderEndpoint(sources[index], size, layout, color, file.name)
    }
    return { files: prepared, side: Math.max(size.width, size.height), ...size, color, source: { width: source.width, height: source.height } }
  } finally {
    sources.forEach((canvas) => { canvas.width = canvas.height = 1 })
  }
}
