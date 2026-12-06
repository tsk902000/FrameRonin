import { downloadPublicFile } from './downloadPublicFile'
import { type ApiTemplate, type GuideRegion, type LayoutGuideSpec, templatePublisherSamples } from './templateCatalog'
import type { LayoutSource, ReferencePlan } from './templateSettings'

/** Publisher sample sheets live on the publisher's site and are fetched on demand, never bundled. */
export const PUBLISHER_BASE_URL = 'https://frameronin.com/'
export const MAX_AGENT_REFERENCES = 3
export const MAX_REFERENCE_BYTES = 20 * 1024 * 1024
const MAX_SAMPLE_BYTES = 4 * 1024 * 1024
const GUIDE_MIN_CELL = 64

export interface PreparedReferences {
  files: File[]
  plan: ReferencePlan
  /** Set when the publisher sample could not be used and the local guide replaced it. */
  fallback: boolean
}

const SAMPLE_TIMEOUT_MS = 30_000
const sampleCache = new Map<string, Promise<File>>()

export function publisherAssetUrl(path: string): string {
  return PUBLISHER_BASE_URL + path.split('/').map(encodeURIComponent).join('/')
}

async function fetchSample(name: string): Promise<File> {
  const signal = AbortSignal.timeout(SAMPLE_TIMEOUT_MS)
  const file = await downloadPublicFile(publisherAssetUrl(`base/${name}`), signal, MAX_SAMPLE_BYTES, name, 'image/png')
  const bitmap = await createImageBitmap(file)
  bitmap.close()
  return file
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/** Downloads one publisher sample, sharing successful downloads for this page session. */
export function loadPublisherSample(name: string, signal: AbortSignal): Promise<File> {
  let pending = sampleCache.get(name)
  if (!pending) {
    pending = fetchSample(name)
    sampleCache.set(name, pending)
    pending.catch(() => sampleCache.delete(name))
  }
  return abortable(pending, signal)
}

function guideRegions(spec: LayoutGuideSpec): GuideRegion[] {
  if (spec.regions?.length) return [...spec.regions]
  return Array.from({ length: spec.cols * spec.rows }, (_, index) => ({
    col: index % spec.cols, row: Math.floor(index / spec.cols), cols: 1, rows: 1, label: String(index + 1),
  }))
}

function drawPoseMarker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const unit = Math.min(w, h)
  const centerX = x + w / 2
  const foot = y + h * 0.9
  const headR = unit * 0.11
  ctx.fillStyle = '#d9d9d9'
  ctx.beginPath()
  ctx.arc(centerX, foot - h * 0.62, headR, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(centerX - unit * 0.14, foot - h * 0.5, unit * 0.28, h * 0.5)
  ctx.strokeStyle = '#8c8c8c'
  ctx.beginPath()
  ctx.moveTo(x + w * 0.15, foot)
  ctx.lineTo(x + w * 0.85, foot)
  ctx.stroke()
}

/** Draws the original FrameRonin layout guide: outlined frames, pose markers, a baseline and row captions. */
export async function drawLayoutGuide(spec: LayoutGuideSpec, name: string): Promise<File> {
  const scale = Math.max(1, Math.ceil(GUIDE_MIN_CELL / Math.min(spec.cellW, spec.cellH)))
  const cw = spec.cellW * scale
  const ch = spec.cellH * scale
  const canvas = document.createElement('canvas')
  canvas.width = spec.cols * cw
  canvas.height = spec.rows * ch
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable for the layout guide.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineWidth = Math.max(1, scale / 2)
  ctx.font = `${Math.max(10, Math.round(Math.min(cw, ch) * 0.16))}px sans-serif`
  for (const region of guideRegions(spec)) {
    const x = region.col * cw
    const y = region.row * ch
    const w = region.cols * cw
    const h = region.rows * ch
    drawPoseMarker(ctx, x, y, w, h)
    ctx.strokeStyle = '#4a4a4a'
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2)
    ctx.fillStyle = '#4a4a4a'
    ctx.fillText(region.label, x + 4, y + Math.max(12, ch * 0.18))
  }
  spec.rowLabels?.forEach((label, row) => {
    ctx.fillStyle = '#b55233'
    ctx.fillText(label, 4, row * ch + ch - 6)
  })
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Layout guide export failed.')), 'image/png'))
  return new File([blob], name, { type: 'image/png' })
}

/** Packs several layout images side by side so a family of samples uses one reference slot. */
export async function packReferences(files: readonly File[], name: string): Promise<File> {
  const bitmaps = await Promise.all(files.map(file => createImageBitmap(file)))
  try {
    const gap = 8
    const height = Math.max(...bitmaps.map(b => b.height))
    const width = bitmaps.reduce((sum, b) => sum + b.width, 0) + gap * (bitmaps.length - 1)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable for packing references.')
    ctx.imageSmoothingEnabled = false
    let x = 0
    for (const bitmap of bitmaps) {
      ctx.drawImage(bitmap, x, 0)
      x += bitmap.width + gap
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Reference packing failed.')), 'image/png'))
    return new File([blob], name, { type: 'image/png' })
  } finally {
    bitmaps.forEach(bitmap => bitmap.close())
  }
}

async function layoutFiles(template: ApiTemplate, variant: string, source: LayoutSource, signal: AbortSignal) {
  const samples = templatePublisherSamples(template, variant)
  if (source === 'publisher' && samples.length) {
    try {
      const files = await Promise.all(samples.map(name => loadPublisherSample(name, signal)))
      return { files, kind: 'publisher' as const, fallback: false }
    } catch (error) {
      signal.throwIfAborted()
      if (!template.guide) throw error
    }
  }
  if (source !== 'none' && template.guide) {
    const files = [await drawLayoutGuide(template.guide, `${template.id}-layout-guide.png`)]
    return { files, kind: 'local' as const, fallback: source === 'publisher' && samples.length > 0 }
  }
  return { files: [] as File[], kind: 'none' as const, fallback: false }
}

/**
 * Orders references as layout images first and the user's character last. When the bridge's
 * three-image limit would be exceeded, the layout images are packed into one atlas.
 */
export async function prepareTemplateReferences(
  template: ApiTemplate, variant: string, source: LayoutSource, role: File | undefined, signal: AbortSignal, importedLayout?: File,
): Promise<PreparedReferences> {
  if (template.promptOnly) return { files: [], plan: { layoutCount: 0, layoutKind: 'none', packed: false, hasRole: false }, fallback: false }
  const layout = importedLayout ? { files: [importedLayout], kind: 'imported' as const, fallback: false }
    : await layoutFiles(template, variant, source, signal)
  const roleFile = template.noRoleImage ? undefined : role
  const slots = MAX_AGENT_REFERENCES - (roleFile ? 1 : 0)
  const packed = layout.files.length > slots
  const layoutRefs = packed ? [await packReferences(layout.files, `${template.id}-samples.png`)] : layout.files
  const files = roleFile ? [...layoutRefs, roleFile] : layoutRefs
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REFERENCE_BYTES) {
    throw new Error('The reference images exceed 20 MiB together. Choose a smaller character image.')
  }
  return {
    files,
    plan: { layoutCount: layoutRefs.length, layoutKind: layout.kind, packed, hasRole: Boolean(roleFile) },
    fallback: layout.fallback,
  }
}
