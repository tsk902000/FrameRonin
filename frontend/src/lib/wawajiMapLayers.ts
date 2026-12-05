import JSZip from 'jszip'

/**
 * Map-layer extraction: split a map image into obstacle regions (by alpha components, a painted
 * label mask or closed outlines of one colour), then export each obstacle, a filled background,
 * a mask and a manifest with tile-aligned bounds.
 */
export type SegmentMode = 'alpha' | 'label' | 'outline'
export interface SegmentOptions {
  mode: SegmentMode
  alphaThreshold: number
  minRegion: number
  tileSize: number
  boundaryColor: string
  tolerance: number
  fill: 'inpaint' | 'marker'
  markerColor: string
}
export interface MapRegion { id: number; x: number; y: number; w: number; h: number; area: number; label?: string }
export interface Segmentation { labels: Int32Array; regions: MapRegion[] }

const MAX_REGIONS = 512

export function hexColor(value: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error('color')
  return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)) as [number, number, number]
}

/** 4-connected components over pixels where `member(i)` holds and `key(i)` matches the seed. */
function components(width: number, height: number, member: (i: number) => boolean, key: (i: number) => number): { labels: Int32Array; boxes: MapRegion[] } {
  const labels = new Int32Array(width * height)
  const boxes: MapRegion[] = []
  const queue = new Int32Array(width * height)
  for (let seed = 0; seed < labels.length; seed++) {
    if (labels[seed] || !member(seed)) continue
    const id = boxes.length + 1, seedKey = key(seed)
    let head = 0, tail = 0, minX = width, minY = height, maxX = 0, maxY = 0
    labels[seed] = id
    queue[tail++] = seed
    while (head < tail) {
      const p = queue[head++], x = p % width, y = (p - x) / width
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      const visit = (q: number) => { if (!labels[q] && member(q) && key(q) === seedKey) { labels[q] = id; queue[tail++] = q } }
      if (x > 0) visit(p - 1)
      if (x < width - 1) visit(p + 1)
      if (y > 0) visit(p - width)
      if (y < height - 1) visit(p + width)
    }
    boxes.push({ id, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area: tail })
  }
  return { labels, boxes }
}

function outlineMembers(image: ImageData, options: SegmentOptions): Uint8Array {
  const [r, g, b] = hexColor(options.boundaryColor)
  const { data, width, height } = image
  const boundary = new Uint8Array(width * height)
  for (let i = 0; i < boundary.length; i++) {
    const o = i * 4
    boundary[i] = data[o + 3] >= 128 && Math.max(Math.abs(data[o] - r), Math.abs(data[o + 1] - g), Math.abs(data[o + 2] - b)) <= options.tolerance ? 1 : 0
  }
  // Everything reachable from the image border without crossing the boundary is outside.
  const outside = new Uint8Array(width * height)
  const queue: number[] = []
  const push = (p: number) => { if (!outside[p] && !boundary[p]) { outside[p] = 1; queue.push(p) } }
  for (let x = 0; x < width; x++) { push(x); push((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { push(y * width); push(y * width + width - 1) }
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head], x = p % width
    if (x > 0) push(p - 1)
    if (x < width - 1) push(p + 1)
    if (p >= width) push(p - width)
    if (p < width * (height - 1)) push(p + width)
  }
  const inside = new Uint8Array(width * height)
  for (let i = 0; i < inside.length; i++) inside[i] = outside[i] ? 0 : 1
  return inside
}

function labelKey(label: ImageData) {
  return (i: number) => (label.data[i * 4] << 16) | (label.data[i * 4 + 1] << 8) | label.data[i * 4 + 2]
}

export function segmentMap(image: ImageData, options: SegmentOptions, label?: ImageData): Segmentation {
  const { width, height, data } = image
  let found: { labels: Int32Array; boxes: MapRegion[] }
  if (options.mode === 'alpha') {
    found = components(width, height, i => data[i * 4 + 3] >= options.alphaThreshold, () => 0)
  } else if (options.mode === 'label') {
    if (!label || label.width !== width || label.height !== height) throw new Error('label-size')
    found = components(width, height, i => label.data[i * 4 + 3] >= 128, labelKey(label))
  } else {
    const inside = outlineMembers(image, options)
    found = components(width, height, i => inside[i] === 1, () => 0)
  }
  const kept = found.boxes.filter(box => box.area >= options.minRegion)
  if (kept.length > MAX_REGIONS) throw new Error('too-many-regions')
  const remap = new Int32Array(found.boxes.length + 1)
  const regions = kept.map((box, index) => {
    remap[box.id] = index + 1
    const name = options.mode === 'label' && label ? '#' + labelKey(label)(seedOf(found.labels, box.id)).toString(16).padStart(6, '0') : undefined
    return { ...box, id: index + 1, label: name }
  })
  const labels = found.labels.map(id => remap[id])
  return { labels, regions }
}

function seedOf(labels: Int32Array, id: number): number {
  return labels.indexOf(id)
}

/** Fill masked pixels from their unmasked neighbours, ring by ring (onion-peel diffusion). */
export function inpaint(image: ImageData, mask: Uint8Array): ImageData {
  const out = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
  const { width, height } = image
  const unknown = Uint8Array.from(mask)
  const neighbours = (p: number) => {
    const x = p % width, y = (p - x) / width
    return [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1].filter(q => q >= 0)
  }
  // Start from masked pixels that touch known pixels, then grow inwards one ring at a time.
  let frontier: number[] = []
  for (let p = 0; p < unknown.length; p++) if (unknown[p] && neighbours(p).some(q => !unknown[q])) frontier.push(p)
  while (frontier.length) {
    const filled = frontier.map(p => {
      const known = neighbours(p).filter(q => !unknown[q])
      const value = [0, 1, 2, 3].map(c => Math.round(known.reduce((sum, q) => sum + out.data[q * 4 + c], 0) / known.length))
      return [p, value] as const
    })
    for (const [p, value] of filled) { out.data.set(value, p * 4); unknown[p] = 0 }
    const next = new Set<number>()
    for (const [p] of filled) for (const q of neighbours(p)) if (unknown[q]) next.add(q)
    frontier = [...next]
  }
  return out
}

function regionImage(image: ImageData, labels: Int32Array, region: MapRegion): ImageData {
  const out = new ImageData(region.w, region.h)
  for (let y = 0; y < region.h; y++) {
    for (let x = 0; x < region.w; x++) {
      const p = (region.y + y) * image.width + region.x + x
      if (labels[p] === region.id) out.data.set(image.data.subarray(p * 4, p * 4 + 4), (y * region.w + x) * 4)
    }
  }
  return out
}

function tileBounds(region: MapRegion, tile: number) {
  const x = Math.floor(region.x / tile), y = Math.floor(region.y / tile)
  return { x, y, width: Math.ceil((region.x + region.w) / tile) - x, height: Math.ceil((region.y + region.h) / tile) - y }
}

export type PngEncoder = (image: ImageData) => Promise<Blob>

export async function buildMapLayerZip(image: ImageData, segmentation: Segmentation, options: SegmentOptions, encode: PngEncoder): Promise<Blob> {
  const { labels, regions } = segmentation
  if (!regions.length) throw new Error('no-regions')
  if (!Number.isInteger(options.tileSize) || options.tileSize < 1 || options.tileSize > 1024) throw new Error('tile-size')
  const { width, height } = image
  const mask = new Uint8Array(width * height)
  const maskImage = new ImageData(width, height)
  labels.forEach((id, p) => {
    if (!id) { maskImage.data.set([0, 0, 0, 255], p * 4); return }
    mask[p] = 1
    maskImage.data.set([255, 255, 255, 255], p * 4)
  })
  let background: ImageData
  if (options.fill === 'marker') {
    const [r, g, b] = hexColor(options.markerColor)
    background = new ImageData(new Uint8ClampedArray(image.data), width, height)
    mask.forEach((m, p) => { if (m) background.data.set([r, g, b, 255], p * 4) })
  } else background = inpaint(image, mask)
  const zip = new JSZip()
  zip.file('background.png', await encode(background))
  zip.file('mask.png', await encode(maskImage))
  const entries = []
  for (const region of regions) {
    const file = `obstacles/obstacle_${String(region.id).padStart(3, '0')}.png`
    zip.file(file, await encode(regionImage(image, labels, region)))
    entries.push({ id: region.id, file, x: region.x, y: region.y, width: region.w, height: region.h, area: region.area,
      ...(region.label ? { label: region.label } : {}), tiles: tileBounds(region, options.tileSize) })
  }
  zip.file('manifest.json', JSON.stringify({ format: 'frameronin-map-layers', version: 1, width, height, mode: options.mode,
    tileSize: options.tileSize, minRegion: options.minRegion, fill: options.fill, background: 'background.png', mask: 'mask.png', regions: entries }, null, 2))
  return zip.generateAsync({ type: 'blob' })
}
