import { decodeBoundedRaster } from './rasterDimensions'

export interface ImageCard {
  id: string
  parent: string | null
  name: string
  data: string
  width: number
  height: number
  /** The request text that produced a generated card, for "copy prompt". */
  prompt?: string
  /** Free position on the canvas board in board pixels; cards without one are placed in the auto grid. */
  x?: number
  y?: number
}

/** An uploaded reference image kept in the reference tray (not a card). */
export interface ReferenceImage {
  id: string
  name: string
  data: string
  width: number
  height: number
}

/** Uploaded references the tray keeps; the newest ones stay when more are added. */
export const MAX_UPLOADED_REFERENCES = 4
/** The local image agent bridge accepts at most three reference images per request. */
export const MAX_SENT_REFERENCES = 3
export const canvasPresets = ['custom', 'ui', 'character', 'map', 'items'] as const
export type CanvasPreset = typeof canvasPresets[number]
export const resolutionGoals = ['', '1K', '1.5K', '2K', '4K'] as const
export type ResolutionGoal = typeof resolutionGoals[number]
export const qualityGoals = ['', 'low', 'medium', 'high'] as const
export type QualityGoal = typeof qualityGoals[number]
export const aspectRatios = ['', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9', '9:21', '2:1', '1:2', '3:1', '1:3'] as const
export type AspectRatio = typeof aspectRatios[number]
export const drawCounts = [1, 2, 3, 4] as const
export interface HistoryEntry {
  id: string
  at: number
  prompt: string
  status: 'done' | 'failed'
  detail?: string
  cardId?: string
}
export interface ImageProject {
  aspect: AspectRatio
  draws: typeof drawCounts[number]
  preset: CanvasPreset
  artStyle: string
  avoid: string
  resolution: ResolutionGoal
  quality: QualityGoal
  transparent: boolean
  cards: ImageCard[]
  prompt: string
  content: string | null
  /** Cards used as style references, in the order they were chosen. */
  styles: string[]
  /** Uploaded reference images (up to MAX_UPLOADED_REFERENCES). */
  references: ReferenceImage[]
  history: HistoryEntry[]
}
export const emptyProject: ImageProject = { aspect: '', draws: 1, cards: [], prompt: '', content: null, styles: [], references: [], preset: 'custom', artStyle: '', avoid: '', resolution: '', quality: '', transparent: false, history: [] }
/** Saved canvas format; version 1 files (a single style card, no tray or positions) still load. */
export const PROJECT_FORMAT = 'spritebook-image-canvas/2'
const LEGACY_FORMAT = 'spritebook-image-canvas/1'
const MAX_POSITION = 1_000_000
const MiB = 1024 * 1024
const maxPixels = 16 * MiB
const maxFile = 12 * MiB
const maxData = 48 * MiB
/**
 * Total size of the uploaded references the tray keeps, as data URL text (about 21 MiB of image files, above the
 * 20 MiB of references one request may send). Saved canvases include them, so readProject allows for it.
 */
export const MAX_REFERENCE_DATA = 28 * MiB
/** Room in a saved canvas for everything besides image data (names, prompts, history), at up to 3 UTF-8 bytes a character. */
const maxMetadata = 8 * MiB
/** Room for a 10 × 10 item sheet split into separate cards. */
export const maxCards = 200
const maxHistory = 200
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
function includes<T extends string | number>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value)
}

function readHistory(value: unknown, ids: Set<string>): HistoryEntry[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > maxHistory) throw new Error('Invalid history')
  return value.map((entry: Record<string, unknown>) => {
    const valid = entry && typeof entry.id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(entry.id) &&
      typeof entry.at === 'number' && Number.isFinite(entry.at) && typeof entry.prompt === 'string' && entry.prompt.length <= 4000 &&
      (entry.status === 'done' || entry.status === 'failed') &&
      (entry.detail === undefined || (typeof entry.detail === 'string' && entry.detail.length <= 300)) &&
      (entry.cardId === undefined || (typeof entry.cardId === 'string' && ids.has(entry.cardId)))
    if (!valid) throw new Error('Invalid history')
    return { id: entry.id as string, at: entry.at as number, prompt: entry.prompt as string, status: entry.status as HistoryEntry['status'],
      detail: entry.detail as string | undefined, cardId: entry.cardId as string | undefined }
  })
}

function validPosition(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_POSITION)
}

async function decodedSize(data: string, name: string): Promise<{ width: number; height: number }> {
  const bitmap = await decodeBoundedRaster(asFile({ data, name }), maxFile, maxPixels)
  const { width, height } = bitmap
  bitmap.close()
  return { width, height }
}

async function readCards(list: unknown[]): Promise<ImageCard[]> {
  const cards: ImageCard[] = []
  const ids = new Set<string>()
  for (const c of list as Record<string, unknown>[]) {
    if (!c || typeof c.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(c.id) || ids.has(c.id) ||
        (c.parent !== null && (typeof c.parent !== 'string' || !ids.has(c.parent))) || typeof c.name !== 'string' || !c.name || c.name.length > 200 ||
        typeof c.data !== 'string' || c.data.split(',').length !== 2 || !validPosition(c.x) || !validPosition(c.y) ||
        (c.prompt !== undefined && (typeof c.prompt !== 'string' || c.prompt.length > 4000))) throw new Error('Invalid card')
    const { width, height } = await decodedSize(c.data, c.name)
    const position = typeof c.x === 'number' && typeof c.y === 'number' ? { x: Math.round(c.x), y: Math.round(c.y) } : {}
    cards.push({ id: c.id, parent: c.parent as string | null, data: c.data, name: c.name, width, height, ...(typeof c.prompt === 'string' ? { prompt: c.prompt } : {}), ...position })
    checkCapacity(cards)
    ids.add(c.id)
  }
  return cards
}

async function readReferences(value: unknown): Promise<ReferenceImage[]> {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_UPLOADED_REFERENCES) throw new Error('Invalid references')
  const references: ReferenceImage[] = []
  let total = 0
  for (const item of value as Record<string, unknown>[]) {
    if (!item || typeof item.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(item.id) || typeof item.name !== 'string' || !item.name
        || item.name.length > 200 || typeof item.data !== 'string' || item.data.split(',').length !== 2) throw new Error('Invalid references')
    total += item.data.length
    if (total > MAX_REFERENCE_DATA) throw new Error('Invalid references')
    references.push({ id: item.id, name: item.name, data: item.data, ...(await decodedSize(item.data, item.name)) })
  }
  return references
}

/** Style card ids: version 2 keeps a list, version 1 a single id (or null). */
function readStyles(project: Record<string, unknown>, ids: Set<string>): string[] {
  const raw = project.format === LEGACY_FORMAT ? (project.style === null || project.style === undefined ? [] : [project.style]) : project.styles ?? []
  if (!Array.isArray(raw) || raw.length > maxCards || raw.some(id => typeof id !== 'string' || !ids.has(id))) throw new Error('Invalid reference')
  return [...new Set(raw as string[])]
}

/** Adds uploaded references, keeping the newest ones that fit the tray's count and total size limits. */
export function keepReferences(current: readonly ReferenceImage[], added: readonly ReferenceImage[]): ReferenceImage[] {
  const all = [...current, ...added]
  let start = all.length
  let total = 0
  while (start > 0 && all.length - start < MAX_UPLOADED_REFERENCES && total + all[start - 1].data.length <= MAX_REFERENCE_DATA) {
    start -= 1
    total += all[start].data.length
  }
  return all.slice(start)
}

/** Validates a saved canvas (all fields untrusted); files from before quality/history existed still load. */
export async function readProject(file: File): Promise<ImageProject> {
  if (file.size > maxData + MAX_REFERENCE_DATA + maxMetadata) throw new Error('Project too large')
  const project = JSON.parse(await file.text())
  if ((project?.format !== PROJECT_FORMAT && project?.format !== LEGACY_FORMAT) || !Array.isArray(project.cards) || project.cards.length > maxCards ||
      typeof project.prompt !== 'string' || project.prompt.length > 8000) throw new Error('Invalid project')
  const { draws = 1, aspect = '', preset = 'custom', artStyle = '', avoid = '', resolution = '', quality = '', transparent = false } = project
  if (!includes(drawCounts, draws) || !includes(aspectRatios, aspect) || !includes(canvasPresets, preset) || !includes(resolutionGoals, resolution)
    || !includes(qualityGoals, quality) || typeof transparent !== 'boolean' || [artStyle, avoid].some(text => typeof text !== 'string' || text.length > 1200))
    throw new Error('Invalid creative settings')
  const cards = await readCards(project.cards)
  const ids = new Set(cards.map(card => card.id))
  const content = project.content ?? null
  if (content !== null && !ids.has(content)) throw new Error('Invalid reference')
  const styles = readStyles(project, ids)
  const references = await readReferences(project.references)
  const history = readHistory(project.history, ids)
  return { cards, draws, aspect, content, styles, references, prompt: project.prompt, preset, artStyle, avoid, resolution, quality, transparent, history }
}

/** Removes a card, re-linking its children to its own parent and clearing references to it. */
export function removeCard(project: ImageProject, id: string): ImageProject {
  const card = project.cards.find(item => item.id === id)
  if (!card) return project
  return {
    ...project,
    cards: project.cards.filter(item => item.id !== id).map(item => item.parent === id ? { ...item, parent: card.parent } : item),
    content: project.content === id ? null : project.content,
    styles: project.styles.filter(style => style !== id),
    history: project.history.map(entry => entry.cardId === id ? { ...entry, cardId: undefined } : entry),
  }
}

/** Orders cards so every card is followed by its branches (depth first), keeping sibling order. */
export function lineageOrder(cards: readonly ImageCard[]): ImageCard[] {
  const children = new Map<string | null, ImageCard[]>()
  for (const card of cards) children.set(card.parent, [...(children.get(card.parent) ?? []), card])
  const ordered: ImageCard[] = []
  const visit = (parent: string | null) => {
    for (const card of children.get(parent) ?? []) {
      ordered.push(card)
      visit(card.id)
    }
  }
  visit(null)
  return ordered.length === cards.length ? ordered : [...cards]
}

export function withoutFailedHistory(project: ImageProject): ImageProject {
  return { ...project, history: project.history.filter(entry => entry.status !== 'failed') }
}

export function serializeProject(project: ImageProject): string {
  return JSON.stringify({ format: PROJECT_FORMAT, ...project })
}

/** Downloads a dropped image link (http(s), blob or data URL) as a validated PNG/JPEG/WebP file. */
export async function fetchImageLink(raw: string): Promise<File> {
  const url = raw.split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith('#')) ?? ''
  if (!/^(https?:\/\/|blob:|data:image\/)/i.test(url) || url.length > maxData) throw new Error('Unsupported image link')
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error('Unsupported image link')
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > maxFile) throw new Error('Image exceeds the file size limit')
  const blob = await response.blob()
  if (!imageTypes.includes(blob.type) || blob.size > maxFile) throw new Error('Unsupported image link')
  const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
  const path = /^https?:/i.test(url) ? new URL(url).pathname.split('/').filter(Boolean).pop() ?? '' : ''
  let decoded = path
  try { decoded = decodeURIComponent(path) } catch { /* keep the raw segment */ }
  const base = decoded.replace(/[^\w.-]+/g, '_').replace(/\.[^.]*$/, '').slice(0, 100) || 'linked-image'
  return new File([blob], `${base}.${extension}`, { type: blob.type })
}

/** Appends a history record, keeping the newest entries within the saved-file limit. */
export function withHistory(history: readonly HistoryEntry[], entry: Omit<HistoryEntry, 'id' | 'at'>): HistoryEntry[] {
  const record: HistoryEntry = { ...entry, id: crypto.randomUUID(), at: Date.now(), prompt: entry.prompt.slice(0, 4000), detail: entry.detail?.slice(0, 300) }
  return [...history, record].slice(-maxHistory)
}

const longEdge: Record<Exclude<ResolutionGoal, ''>, number> = { '1K': 1024, '1.5K': 1536, '2K': 2048, '4K': 4096 }

/** Approximate pixel size for a resolution and aspect goal, rounded to multiples of 16. */
export function goalPixels(resolution: ResolutionGoal, aspect: AspectRatio): [number, number] | null {
  if (!resolution) return null
  const [w, h] = aspect ? aspect.split(':').map(Number) : [1, 1]
  const scale = longEdge[resolution] / Math.max(w, h)
  const round16 = (value: number) => Math.max(16, Math.round(value / 16) * 16)
  return [round16(w * scale), round16(h * scale)]
}

const qualityWording: Record<Exclude<QualityGoal, ''>, string> = {
  low: 'Quality goal: quick draft. Simple shapes and flat shading are fine.',
  medium: 'Quality goal: standard. Clean forms with a moderate amount of detail.',
  high: 'Quality goal: high. Refined detail, crisp edges and careful, consistent lighting.',
}

export interface GenerationRequest {
  prompt: string
  references: Pick<ImageCard, 'data' | 'name'>[]
  /** References left out because the bridge accepts only MAX_SENT_REFERENCES. */
  dropped: number
}

type ReferenceRole = 'content' | 'style' | 'upload'

function numbered(first: number, count: number): string {
  return count === 1 ? `reference image ${first}` : `reference images ${first}–${first + count - 1}`
}

const ROLE_WORDING: Record<ReferenceRole, (images: string) => string> = {
  content: images => `Use ${images} for content.`,
  style: images => `Use ${images} for style.`,
  upload: images => `Use ${images} as additional references for the subject and its details.`,
}

/** Content card first, then style cards, then uploaded references, capped at the bridge's reference limit. */
function chooseReferences(project: ImageProject): { sent: { ref: Pick<ImageCard, 'data' | 'name'>; role: ReferenceRole }[]; dropped: number } {
  const byId = (id: string) => project.cards.find(card => card.id === id)
  const content = project.content ? byId(project.content) : undefined
  const candidates = [
    ...(content ? [{ ref: content, role: 'content' as const }] : []),
    ...project.styles.map(byId).filter((card): card is ImageCard => !!card).map(ref => ({ ref, role: 'style' as const })),
    ...project.references.map(ref => ({ ref, role: 'upload' as const })),
  ]
  return { sent: candidates.slice(0, MAX_SENT_REFERENCES), dropped: Math.max(0, candidates.length - MAX_SENT_REFERENCES) }
}

/** Builds the agent request from the description, creative goals and the content/style reference cards. */
export function buildGenerationPrompt(project: ImageProject): GenerationRequest {
  const instructions = [project.prompt]
  if (project.artStyle.trim()) instructions.push('Art direction: ' + project.artStyle.trim())
  if (project.avoid.trim()) instructions.push('Avoid: ' + project.avoid.trim())
  const pixels = goalPixels(project.resolution, project.aspect)
  if (project.resolution && pixels) instructions.push(`Requested resolution: ${project.resolution} (about ${pixels[0]} × ${pixels[1]} px).`)
  if (project.aspect) instructions.push('Requested aspect ratio: ' + project.aspect + '.')
  if (project.quality) instructions.push(qualityWording[project.quality])
  if (project.transparent) instructions.push('Return a PNG with transparent background pixels in its alpha channel.')
  const { sent, dropped } = chooseReferences(project)
  for (const role of ['content', 'style', 'upload'] as const) {
    const first = sent.findIndex(item => item.role === role)
    const count = sent.filter(item => item.role === role).length
    if (count) instructions.push(ROLE_WORDING[role](numbered(first + 1, count)))
  }
  return { prompt: instructions.join('\n'), references: sent.map(item => item.ref), dropped }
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
