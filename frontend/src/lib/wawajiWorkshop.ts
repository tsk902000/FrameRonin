import JSZip from 'jszip'
import { mapCanvas, canvasPng } from './mapRegionLayers'
import { decodeBoundedRaster } from './rasterDimensions'
import { createWorkflowNode, runWorkflowOnBlob } from './roninProWorkflow'

export const defaults = {
  columns: 1,
  rows: 1,
  reference: 1,
  alpha: 8,
  source: '#ff6633',
  target: '#3989ff',
  protection: 12,
  outline: '#000000',
  holes: false,
  left: 4,
  right: 4,
  top: 4,
  bottom: 4,
  width: 96,
  height: 64,
  colors: 64,
}
export type WorkshopSettings = typeof defaults
export type WorkshopOp = 'center' | 'hue' | 'outline' | 'nine' | 'palette'

export async function workshopCanvas(file: File) {
  let bitmap: ImageBitmap
  if (file.type === 'image/bmp' || /\.bmp$/i.test(file.name)) {
    if (file.size < 30 || file.size > 32 * 1024 * 1024) throw Error('Invalid BMP')
    const view = new DataView(await file.slice(0, 30).arrayBuffer())
    if (view.getUint16(0) !== 0x424d) throw Error('Invalid BMP')
    const core = view.getUint32(14, true) === 12
    const w = core ? view.getUint16(18, true) : view.getInt32(18, true)
    const h = core ? view.getUint16(20, true) : Math.abs(view.getInt32(22, true))
    if (w < 1 || h < 1 || w * h > 16_000_000) throw Error('Maximum image: 16 MP')
    bitmap = await createImageBitmap(file)
  } else bitmap = await decodeBoundedRaster(file, 32 * 1024 * 1024, 16_000_000)
  try {
    const canvas = mapCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    return canvas
  } finally {
    bitmap.close()
  }
}
function integer(value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw Error(`Expected an integer between ${min} and ${max}`)
  return value
}
function rgb(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw Error('Invalid RGB color')
  return [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16))
}
function hue(r: number, g: number, b: number, max: number, delta: number) {
  if (!delta) return 0
  return (6 + (max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta)) % 6
}
const colorHue = (color: string) => {
  const [r, g, b] = rgb(color)
  return hue(r, g, b, Math.max(r, g, b), Math.max(r, g, b) - Math.min(r, g, b))
}
export function pickHue(canvas: HTMLCanvasElement) {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  let score = -1
  let color = ''
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const channels = [data[i], data[i + 1], data[i + 2]]
    const strength = (Math.max(...channels) - Math.min(...channels)) * data[i + 3]
    if (strength > score) {
      score = strength
      color = '#' + channels.map((c) => c.toString(16).padStart(2, '0')).join('')
    }
  }
  if (!color) throw Error('No visible pixels')
  return color
}
export function rotateHue(image: ImageData, settings: WorkshopSettings) {
  const shift = colorHue(settings.target) - colorHue(settings.source)
  const guard = integer(settings.protection, 0, 100) / 100
  const p = image.data
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i],
      g = p[i + 1],
      b = p[i + 2]
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      delta = max - min
    if (!p[i + 3] || !delta || delta / max < guard) continue
    const h = (hue(r, g, b, max, delta) + shift + 6) % 6
    const x = min + delta * (1 - Math.abs((h % 2) - 1))
    const colors =
      h < 1
        ? [max, x, min]
        : h < 2
          ? [x, max, min]
          : h < 3
            ? [min, max, x]
            : h < 4
              ? [min, x, max]
              : h < 5
                ? [x, min, max]
                : [max, min, x]
    p[i] = colors[0]
    p[i + 1] = colors[1]
    p[i + 2] = colors[2]
  }
}
export function outlineImage(image: ImageData, settings: WorkshopSettings) {
  const { width: w, height: h, data } = image
  const outside = new Uint8Array(w * h)
  const queue = new Uint32Array(w * h)
  let tail = 0
  function visit(i: number) {
    if (!outside[i] && !data[i * 4 + 3]) {
      outside[i] = 1
      queue[tail++] = i
    }
  }
  if (!settings.holes) {
    for (let x = 0; x < w; x++) {
      visit(x)
      visit((h - 1) * w + x)
    }
    for (let y = 0; y < h; y++) {
      visit(y * w)
      visit(y * w + w - 1)
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head]
      if (i % w) visit(i - 1)
      if (i % w < w - 1) visit(i + 1)
      if (i >= w) visit(i - w)
      if (i < w * (h - 1)) visit(i + w)
    }
  }
  const [r, g, b] = rgb(settings.outline)
  const empty = (i: number) => (settings.holes ? !data[4 * i + 3] : !!outside[i])
  for (let i = 0; i < w * h; i++) {
    const p = i * 4
    if (!data[p + 3]) continue
    if (
      i % w === 0 ||
      i % w === w - 1 ||
      i < w ||
      i >= w * (h - 1) ||
      empty(i - 1) ||
      empty(i + 1) ||
      empty(i - w) ||
      empty(i + w)
    ) {
      data[p] = r
      data[p + 1] = g
      data[p + 2] = b
    }
  }
}
function centerSheet(source: HTMLCanvasElement, s: WorkshopSettings) {
  const cols = integer(s.columns, 1, 4096),
    rows = integer(s.rows, 1, 4096)
  if (source.width % cols || source.height % rows || cols * rows > 4096)
    throw Error('Use an evenly divisible grid of up to 4096 cells')
  const index = integer(s.reference, 1, cols * rows) - 1,
    w = source.width / cols,
    h = source.height / rows
  const alpha = integer(s.alpha, 1, 255)
  const { data } = source
    .getContext('2d')!
    .getImageData((index % cols) * w, Math.floor(index / cols) * h, w, h)
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[4 * (y * w + x) + 3] >= alpha) {
        x0 = Math.min(x, x0)
        y0 = Math.min(y, y0)
        x1 = Math.max(x, x1)
        y1 = Math.max(y, y1)
      }
  if (x1 < 0) throw Error('Reference frame is empty at this alpha threshold')
  const dx = w - 1 - x1 - x0,
    dy = h - 1 - y1 - y0
  const cellW = w + Math.abs(dx),
    cellH = h + Math.abs(dy)
  const out = mapCanvas(cols * cellW, rows * cellH),
    ctx = out.getContext('2d')!
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      ctx.drawImage(
        source,
        x * w,
        y * h,
        w,
        h,
        x * cellW + Math.max(0, dx),
        y * cellH + Math.max(0, dy),
        w,
        h,
      )
  return out
}
export function nineSlice(source: HTMLCanvasElement, s: WorkshopSettings) {
  const w = integer(s.width, 1, 8192),
    h = integer(s.height, 1, 8192)
  const l = integer(s.left, 0, 8192),
    r = integer(s.right, 0, 8192),
    t = integer(s.top, 0, 8192),
    b = integer(s.bottom, 0, 8192)
  if (l + r >= source.width || t + b >= source.height || l + r > w || t + b > h)
    throw Error('Keep a nonempty source center and fit the fixed edges within the output')
  const sx = [0, l, source.width - r, source.width],
    sy = [0, t, source.height - b, source.height]
  const dx = [0, l, w - r, w],
    dy = [0, t, h - b, h]
  const out = mapCanvas(w, h),
    ctx = out.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const pieces = []
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 3; x++) {
      const width = dx[x + 1] - dx[x],
        height = dy[y + 1] - dy[y],
        sw = sx[x + 1] - sx[x],
        sh = sy[y + 1] - sy[y]
      if (!width || !height || !sw || !sh) continue
      ctx.drawImage(source, sx[x], sy[y], sw, sh, dx[x], dy[y], width, height)
      pieces.push({ file: `slice-${y + 1}-${x + 1}.png`, x: dx[x], y: dy[y], width, height })
    }
  return { out, pieces }
}
export async function workshopLayers(source: HTMLCanvasElement, s: WorkshopSettings) {
  const { out, pieces } = nineSlice(source, s)
  const zip = new JSZip()
  for (const p of pieces) {
    const layer = mapCanvas(p.width, p.height)
    layer.getContext('2d')!.drawImage(out, p.x, p.y, p.width, p.height, 0, 0, p.width, p.height)
    zip.file(p.file, await canvasPng(layer))
  }
  zip.file('layers.json', JSON.stringify({ width: out.width, height: out.height, layers: pieces }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}
export async function processWorkshop(
  source: HTMLCanvasElement,
  op: WorkshopOp,
  s: WorkshopSettings,
): Promise<Blob> {
  if (op === 'center') return canvasPng(centerSheet(source, s))
  if (op === 'nine') return canvasPng(nineSlice(source, s).out)
  if (op === 'palette') {
    const node = createWorkflowNode('colorQuantize')
    node.params.qColors = integer(s.colors, 2, 256)
    return runWorkflowOnBlob(await canvasPng(source), [node])
  }
  const ctx = source.getContext('2d')!,
    data = ctx.getImageData(0, 0, source.width, source.height)
  if (op === 'hue') rotateHue(data, s)
  else outlineImage(data, s)
  const out = mapCanvas(source.width, source.height)
  out.getContext('2d')!.putImageData(data, 0, 0)
  return canvasPng(out)
}
/** Rotate palette entries in-place on a private copy. GIF timing, disposal, loops and indexed pixels remain intact. */
export async function recolorGif(file: File, settings: WorkshopSettings) {
  if (file.size > 32 * 1024 * 1024) throw Error('Maximum GIF: 32 MiB')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const signature = String.fromCharCode(...bytes.subarray(0, 6))
  if (bytes.length < 13 || !['GIF89a', 'GIF87a'].includes(signature)) throw Error('Invalid GIF header')
  let cursor = 13
  let frames = 0
  function advance(length: number) {
    if (cursor + length > bytes.length) throw Error('Truncated GIF block')
    cursor += length
  }
  function palette(packed: number) {
    if (!(packed & 0x80)) return
    const count = 1 << ((packed & 7) + 1)
    const start = cursor
    advance(count * 3)
    const pixels = new ImageData(count, 1)
    for (let i = 0; i < count; i++) {
      pixels.data.set(bytes.subarray(start + 3 * i, start + 3 * i + 3), 4 * i)
      pixels.data[4 * i + 3] = 255
    }
    rotateHue(pixels, settings)
    for (let i = 0; i < count; i++) bytes.set(pixels.data.subarray(4 * i, 4 * i + 3), start + 3 * i)
  }
  function skipBlocks() {
    while (cursor < bytes.length) {
      const length = bytes[cursor++]
      if (!length) return
      advance(length)
    }
    throw Error('Missing GIF block terminator')
  }
  palette(bytes[10])
  while (cursor < bytes.length) {
    const marker = bytes[cursor++]
    if (marker === 0x3b && frames) return new Blob([bytes], { type: 'image/gif' })
    if (marker === 0x21) {
      advance(1)
      skipBlocks()
    } else if (marker === 0x2c) {
      advance(9)
      palette(bytes[cursor - 1])
      advance(1)
      skipBlocks()
      frames++
    } else throw Error('Invalid GIF block')
  }
  throw Error('Missing GIF trailer')
}
export async function recolorBatch(files: File[], s: WorkshopSettings) {
  const zip = new JSZip()
  let bytes = 0
  for (const [i, file] of files.entries()) {
    const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name)
    const blob = gif ? await recolorGif(file, s) : await processWorkshop(await workshopCanvas(file), 'hue', s)
    bytes += blob.size
    if (bytes > 128 * 1024 * 1024) throw Error('Maximum ZIP contents: 128 MiB')
    zip.file(
      `${String(i + 1).padStart(3, '0')}-${file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_.-]/gu, '_')}.${gif ? 'gif' : 'png'}`,
      blob,
    )
  }
  return zip.generateAsync({ type: 'blob' })
}
