import { decodeBoundedRaster } from './rasterDimensions'

export interface ImageCard {
  id: string
  parent: string | null
  name: string
  data: string
  width: number
  height: number
}
export interface ImageProject {
  cards: ImageCard[]
  prompt: string
  content: string | null
  style: string | null
}
export const emptyProject: ImageProject = { cards: [], prompt: '', content: null, style: null }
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
  return { cards, content: project.content, style: project.style, prompt: project.prompt }
}


export type NodeKind = 'crop' | 'resize' | 'perfectPixel' | 'colorQuantize' | 'matteContiguous'

interface NodeOptions {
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

export async function processCard(source: ImageCard, nodes: NodeKind[], opts: NodeOptions) {
  const { createWorkflowNode, runWorkflowOnBlob } = await import('./roninProWorkflow')
  let input = asFile(source)
  let { width, height } = source
  for (const kind of nodes) {
    const node = createWorkflowNode(kind)
    if (kind === 'crop') {
      const margin = bounded(opts.margin, 0, Math.floor((Math.min(width, height) - 1) / 2))
      Object.assign(node.params, { left: margin, right: margin, top: margin, bottom: margin })
    }
    if (kind === 'resize') {
      const w = bounded(opts.width, 1, 8192)
      const h = bounded(opts.height, 1, 8192)
      if (w * h > maxPixels) throw new Error('Invalid output dimensions')
      Object.assign(node.params, { w, h })
    }
    if (kind === 'colorQuantize') node.params.qColors = bounded(opts.colors, 2, 256)
    if (kind === 'matteContiguous') Object.assign(node.params, { tolerance: bounded(opts.tolerance, 0, 255), feather: 0 })
    const blob = await runWorkflowOnBlob(input, [node])
    input = new File([blob], 'result.png', { type: 'image/png' })
    const bitmap = await decodeBoundedRaster(input, maxFile, maxPixels)
    width = bitmap.width
    height = bitmap.height
    bitmap.close()
  }
  const name = source.name.replace(/\.[^.]+$/, '').slice(0, 130) + '-' + nodes.join('-') + '.png'
  return importCard(new File([input], name, { type: 'image/png' }), source.id)
}
