import { decodeBoundedRaster } from './rasterDimensions'

export interface ImageCard {
  id: string
  parent: string | null
  name: string
  data: string
  width: number
  height: number
}
export type CanvasPreset = 'custom' | 'ui' | 'character'
export type ResolutionGoal = '' | '1K' | '4K'
export const aspectRatios = ['', '1:1', '16:9', '9:16', '4:3', '3:4'] as const
export const drawCounts = [1, 2, 3, 4] as const
export interface ImageProject {
  aspect: typeof aspectRatios[number]
  draws: typeof drawCounts[number]
  preset: CanvasPreset
  artStyle: string
  avoid: string
  resolution: ResolutionGoal
  transparent: boolean
  cards: ImageCard[]
  prompt: string
  content: string | null
  style: string | null
}
export const emptyProject: ImageProject = { aspect: '', draws: 1, cards: [], prompt: '', content: null, style: null, preset: 'custom', artStyle: '', avoid: '', resolution: '', transparent: false }
const MiB = 1024 * 1024
const maxPixels = 16 * MiB
const maxFile = 12 * MiB
const maxData = 48 * MiB
const maxCards = 64
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp']

export function checkCapacity(cards: ImageCard[], additional = 0) {
  if (cards.length + additional > maxCards || cards.reduce((n, c) => n + c.data.length, 0) > maxData ||
      cards.reduce((n, c) => n + c.width * c.height, 0) > 48 * MiB) throw new Error('Canvas capacity exceeded')
}
export function asFile(card: Pick<ImageCard, 'data' | 'name'>) {
  const [header, payload] = card.data.split(',')
  if (!imageTypes.some(type => header === 'data:' + type + ';base64') || !payload || payload.length > Math.ceil(maxFile / 3) * 4) throw new Error('Unsupported image')
  const bytes = Uint8Array.from(atob(payload), c => c.charCodeAt(0))
  return new File([bytes], card.name, { type: header.slice(5, -7) })
}

export async function importCard(file: File, parent: string | null = null): Promise<ImageCard> {
  if (!imageTypes.includes(file.type)) throw new Error('Expected PNG, JPEG or WebP')
  const bitmap = await decodeBoundedRaster(file, maxFile, maxPixels)
  const { width, height } = bitmap
  bitmap.close()
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
  return { id: crypto.randomUUID(), parent, name: file.name.slice(0, 200), data, width, height }
}
export async function readProject(file: File): Promise<ImageProject> {
  if (file.size > maxData + MiB) throw new Error('Project too large')
  const project = JSON.parse(await file.text())
  if (project?.format !== 'frameronin-image-canvas/1' || !Array.isArray(project.cards) || project.cards.length > maxCards ||
      typeof project.prompt !== 'string' || project.prompt.length > 8000) throw new Error('Invalid project')
  const { draws = 1, aspect = '', preset = 'custom', artStyle = '', avoid = '', resolution = '', transparent = false } = project
  if (!drawCounts.includes(draws) || !aspectRatios.includes(aspect) || !['custom', 'ui', 'character'].includes(preset) || !['', '1K', '4K'].includes(resolution)
    || typeof transparent !== 'boolean' || [artStyle, avoid].some(text => typeof text !== 'string' || text.length > 1200))
    throw new Error('Invalid creative settings')
  const cards: ImageCard[] = []
  const ids = new Set<string>()
  for (const c of project.cards) {
    if (!c || typeof c.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(c.id) || ids.has(c.id) ||
        (c.parent !== null && !ids.has(c.parent)) || typeof c.name !== 'string' || !c.name || c.name.length > 200 ||
        typeof c.data !== 'string' || c.data.split(',').length !== 2) throw new Error('Invalid card')
    const bitmap = await decodeBoundedRaster(asFile(c), maxFile, maxPixels)
    const { width, height } = bitmap
    bitmap.close()
    cards.push({ id: c.id, parent: c.parent, data: c.data, name: c.name, width, height })
    checkCapacity(cards)
    ids.add(c.id)
  }
  for (const ref of [project.content, project.style]) if (ref !== null && !ids.has(ref)) throw new Error('Invalid reference')
  return { cards, draws, aspect, content: project.content, style: project.style, prompt: project.prompt, preset, artStyle, avoid, resolution, transparent }
}


export type NodeKind = 'crop' | 'resize' | 'perfectPixel' | 'colorQuantize' | 'matteContiguous' | 'matteGlobal' | 'padExpand' | 'evenSplitStrip' | 'mergeStrip' | 'pngToJpg' | 'toPng' | 'matteRegion'

export const edgeNames = ['left', 'top', 'right', 'bottom'] as const
export type Edges = Record<typeof edgeNames[number], number>
export const zeroEdges: Edges = { left: 0, right: 0, top: 0, bottom: 0 }

interface NodeOptions {
  region?: { x: number; y: number; w: number; h: number }
  crop?: Edges
  padding?: Edges
  splitCols?: number
  splitRows?: number
  mergeCols?: number
  frameCount?: number
  quality?: number
  matte?: Partial<Record<'matteRegion' | 'matteContiguous' | 'matteGlobal', { tolerance: number; feather: number }>>
  feather?: number
  margin: number
  width: number
  height: number
  colors: number
  tolerance: number
}

function bounded(value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Invalid processing parameter')
  return value
}

function pngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG encoding failed'))))
}

export async function processCard(source: ImageCard, nodes: NodeKind[], opts: NodeOptions) {
  const { createWorkflowNode, runWorkflowOnBlob } = await import('./roninProWorkflow')
  let input = asFile(source)
  let { width, height } = source
  for (const kind of nodes) {
    if (kind === 'matteRegion') {
      const r = opts.region ?? { x: 0, y: 0, w: width, h: height }
      const x = bounded(r.x, 0, width - 1), y = bounded(r.y, 0, height - 1)
      const w = bounded(r.w, 1, width - x), h = bounded(r.h, 1, height - y)
      const whole = document.createElement('canvas')
      whole.width = width
      whole.height = height
      const ctx = whole.getContext('2d')!
      const bitmap = await createImageBitmap(input)
      try { ctx.drawImage(bitmap, 0, 0) } finally { bitmap.close() }
      const roi = document.createElement('canvas')
      roi.width = w
      roi.height = h
      roi.getContext('2d')!.drawImage(whole, x, y, w, h, 0, 0, w, h)
      const n = createWorkflowNode('matteContiguous')
      Object.assign(n.params, { tolerance: bounded(opts.matte?.[kind]?.tolerance ?? opts.tolerance, 0, 255), feather: bounded(opts.matte?.[kind]?.feather ?? opts.feather ?? 0, 0, 100) })
      const cut = await createImageBitmap(await runWorkflowOnBlob(await pngBlob(roi), [n]))
      try { ctx.clearRect(x,y,w,h); ctx.drawImage(cut,x,y) } finally { cut.close() }
      input = new File([await pngBlob(whole)], 'result.png', { type: 'image/png' })
      continue
    }
    if (kind === 'toPng') {
      const image = await createImageBitmap(input)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      try { canvas.getContext('2d')!.drawImage(image, 0, 0) } finally { image.close() }
      const png = await pngBlob(canvas)
      input = new File([png], 'result.png', { type: 'image/png' })
      continue
    }
    const node = createWorkflowNode(kind)
    if (kind === 'crop') {
      const edges = opts.crop ?? { left: opts.margin, right: opts.margin, top: opts.margin, bottom: opts.margin }
      for (const key of edgeNames) node.params[key] = bounded(edges[key], 0, 16384)
      if (edges.left + edges.right >= width || edges.top + edges.bottom >= height) throw new Error('Crop exceeds the source dimensions')
    }
    if (kind === 'padExpand') {
      const p = opts.padding ?? zeroEdges
      for (const key of edgeNames) node.params['pad' + key[0].toUpperCase() + key.slice(1)] = bounded(p[key], 0, 8192)
      if ((width + p.left + p.right) * (height + p.top + p.bottom) > maxPixels) throw new Error('Invalid output dimensions')
    }
    if (kind === 'evenSplitStrip') {
      const cols = bounded(opts.splitCols ?? 4, 1, width), rows = bounded(opts.splitRows ?? 4, 1, height)
      if (width % cols || height % rows || width * rows > 16384) throw new Error('Invalid split grid')
      Object.assign(node.params, { evenCols: cols, evenRows: rows })
    }
    if (kind === 'mergeStrip') {
      const count = bounded(opts.frameCount ?? 16, 1, width)
      const cols = bounded(opts.mergeCols ?? 4, 1, count)
      if (width % count || (width / count * cols) * (height * Math.ceil(count / cols)) > maxPixels) throw new Error('Invalid merge grid')
      Object.assign(node.params, { frameCount: count, mergeCols: cols })
    }
    if (kind === 'pngToJpg') node.params.jpgQuality = bounded(opts.quality ?? 85, 1, 100)
    if (kind === 'resize') {
      const w = bounded(opts.width, 1, 8192)
      const h = bounded(opts.height, 1, 8192)
      if (w * h > maxPixels) throw new Error('Invalid output dimensions')
      Object.assign(node.params, { w, h })
    }
    if (kind === 'colorQuantize') node.params.qColors = bounded(opts.colors, 2, 256)
    if (kind === 'matteContiguous' || kind === 'matteGlobal') Object.assign(node.params, { tolerance: bounded(opts.matte?.[kind]?.tolerance ?? opts.tolerance, 0, 255), feather: bounded(opts.matte?.[kind]?.feather ?? opts.feather ?? 0, 0, 100) })
    const blob = await runWorkflowOnBlob(input, [node])
    input = new File([blob], 'result', { type: blob.type })
    const bitmap = await decodeBoundedRaster(input, maxFile, maxPixels)
    width = bitmap.width
    height = bitmap.height
    bitmap.close()
  }
  const name = source.name.replace(/\.[^.]+$/, '').slice(0, 130) + '-' + nodes.join('-') + (input.type === 'image/jpeg' ? '.jpg' : '.png')
  return importCard(new File([input], name, { type: input.type }), source.id)
}
