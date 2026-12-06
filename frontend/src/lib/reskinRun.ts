/** Builds Quick Reskin requests (pages, motion references, prompts) and archives finished draws. */
import JSZip from 'jszip'
import { packReskinSources, padReskinSource, reskinColors, unpackReskinPages, validateReskinOverlay, type ReskinColor, type ReskinPostOptions, type ReskinResult, type ReskinSource } from './reskin'
import { heldItemClause, modeClause, renderPlan, subjectClause, type RenderPlan, type ReskinSettings } from './reskinOptions'
import { coversAllRows, packPage, planPages, requestedSize, type ReskinPage } from './reskinPages'
import { sequenceArchive } from './sequenceFrames'
import { FrameDedupeError } from './frameDedupe'
import { planReskinDedupe, type ReskinRepeat } from './reskinDedupe'

/** The local image bridge accepts prompts up to this length. */
export const PROMPT_LIMIT = 4000

export interface ReskinAttachment { file: File; role: string }

export interface ReskinRequest {
  sources: ReskinSource[]
  settings: ReskinSettings
  appearance: string
  /** Appearance references in prompt order; the page's motion reference is always attached first. */
  references: ReskinAttachment[]
  color: 'transparent' | ReskinColor
  effect?: File
}

export interface PreparedReskin {
  /** Sources as sent (complex mode adds the frame margin). */
  sources: ReskinSource[]
  plan: RenderPlan
  pages: ReskinPage[]
  /** Motion reference per page. */
  packed: File[]
  prompts: string[]
  /** Frames sent blank because they repeat or mirror an earlier frame; rebuilt from the generated frames. */
  repeats: ReskinRepeat[]
  /** 'unavailable' means the browser could not check the frames, so the full sheet was sent. */
  dedupe: 'off' | 'applied' | 'unavailable'
}

export interface ReskinDraw {
  id: string
  /** Generated image per page, as received. */
  raws: File[]
  results: ReskinResult[]
  /** Results before edge cleanup, kept so the cleanup can be undone. */
  beforeCleanup?: ReskinResult[]
  notice: string
}

function backdropText(color: 'transparent' | ReskinColor): string {
  return color === 'transparent' ? 'transparent PNG'
    : `PNG with a uniform opaque ${color} (#${reskinColors[color].toString(16).padStart(6, '0')}) backdrop in every cell`
}

function layoutLines(sources: readonly ReskinSource[], page: ReskinPage): string[] {
  let y = 0
  return page.segments.map(segment => {
    const s = sources[segment.source]
    const rows = segment.rowEnd - segment.rowStart
    const frames = Math.max(0, Math.min(rows * s.columns, s.delays.length - segment.rowStart * s.columns))
    const line = `At x=0, y=${y}, use exactly ${s.columns} columns and ${rows} rows of ${s.width} × ${s.height} px cells, containing ${frames} frames in reading order.`
    y += rows * s.height
    return line
  })
}

function pagePrompt(request: ReskinRequest, prepared: Omit<PreparedReskin, 'prompts' | 'packed'>, index: number): string {
  const page = prepared.pages[index]
  const roles = ['original motion, grid and poses', ...request.references.map(ref => ref.role)]
  const size = requestedSize(page)
  const pageNote = prepared.pages.length > 1
    ? `This is page ${index + 1} of ${prepared.pages.length} of one larger sheet; keep the design identical across pages.` : ''
  const lines = ['Reskin the attached sprite sheet.', subjectClause(request.settings.subject),
    'Replacement appearance: ' + request.appearance.trim(),
    ...roles.map((role, i) => `Reference ${i + 1} is the ${role}.`), ...layoutLines(prepared.sources, page),
    'Preserve the exact source canvas proportions, frame order, occupied and empty cells, motion, direction and anchors. Keep the replacement character’s silhouette, costume, proportions and limited palette 100% consistent across every single frame, with crisp hard edges and zero bleed across cell boundaries.',
    prepared.repeats.length ? 'Some frame cells are intentionally empty because they repeat other frames and are filled in afterwards; leave those cells empty.' : '',
    heldItemClause(request.settings), modeClause(request.settings, prepared.plan.factor, page.block), pageNote,
    'Return ' + backdropText(request.color) + ' at exactly ' + size.width + ' × ' + size.height + ' pixels.']
  const prompt = lines.filter(Boolean).join('\n')
  if (prompt.length > PROMPT_LIMIT) throw new Error(`Prompt has ${prompt.length} characters (limit ${PROMPT_LIMIT}). Shorten the appearance or use fewer sources.`)
  return prompt
}

function frameMargin(settings: ReskinSettings): number {
  return settings.mode === 'complex' && !settings.bigPixel ? settings.margin : 0
}

/** Plan the pages for the current settings without packing images (used to show the page count). */
export function previewPages(sources: ReskinSource[], settings: ReskinSettings): ReskinPage[] {
  const margin = frameMargin(settings)
  const padded = sources.map(s => ({ ...s, width: s.width + 2 * margin, height: s.height + 2 * margin }))
  const largest = Math.max(0, ...sources.map(s => Math.max(s.width, s.height)))
  return planPages(padded, renderPlan(settings, largest))
}

/** Sources with repeated frames cleared for sending; the browser refusing pixel access falls back to the full sheets. */
async function dedupeSources(sources: ReskinSource[], enabled: boolean): Promise<Pick<PreparedReskin, 'repeats' | 'dedupe'> & { send: ReskinSource[] }> {
  if (!enabled) return { send: sources, repeats: [], dedupe: 'off' }
  try {
    const plan = await planReskinDedupe(sources)
    return { send: sources.map((source, i) => ({ ...source, sheet: plan.sheets[i] })), repeats: plan.repeats, dedupe: 'applied' }
  } catch (cause) {
    if (cause instanceof FrameDedupeError) return { send: sources, repeats: [], dedupe: 'unavailable' }
    throw cause
  }
}

export async function prepareReskin(request: ReskinRequest): Promise<PreparedReskin> {
  const sources = await Promise.all(request.sources.map(s => padReskinSource(s, frameMargin(request.settings))))
  const largest = Math.max(...request.sources.map(s => Math.max(s.width, s.height)))
  const plan = renderPlan(request.settings, largest)
  const pages = planPages(sources, plan)
  if (!pages.length) throw new Error('No sources')
  const single = pages.length === 1 && coversAllRows(pages[0], sources)
  if (request.effect) {
    if (!single || plan.factor !== 1 || plan.smooth || plan.bigPixel) throw new Error('Effect overlay works with single-page pixel reskins only.')
    await validateReskinOverlay(request.effect, pages[0].width, pages[0].height)
  }
  const { send, repeats, dedupe } = await dedupeSources(sources, request.settings.dedupeFrames === true)
  const packed = single ? [(await packReskinSources(send)).file] : await Promise.all(pages.map((page, i) => packPage(send, page, i)))
  const base = { sources, plan, pages, repeats, dedupe }
  return { ...base, packed, prompts: pages.map((_, i) => pagePrompt(request, base, i)) }
}

function noticeFor(prepared: PreparedReskin, generated: { width: number; height: number }[], label: string): string {
  return generated.map((size, i) => {
    const page = prepared.pages[i]
    if (size.width === page.outWidth && size.height === page.outHeight) return ''
    const prefix = prepared.pages.length > 1 ? `${i + 1}/${prepared.pages.length} ` : ''
    return `${label}: ${prefix}${size.width} × ${size.height} → ${page.outWidth} × ${page.outHeight} px`
  }).filter(Boolean).join(' · ')
}

/** Turn the generated page images of one draw into per-source results. */
export async function processDraw(raws: File[], prepared: PreparedReskin, post: Omit<ReskinPostOptions, 'aa'>, resizeLabel: string): Promise<ReskinDraw> {
  const { results, generated } = await unpackReskinPages(raws, prepared.pages, prepared.sources, prepared.plan, { ...post, repeats: prepared.repeats })
  return { id: crypto.randomUUID(), raws, results, notice: noticeFor(prepared, generated, resizeLabel) }
}

function folderName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 64) || 'sequence'
}

async function addDraw(zip: JSZip, draw: ReskinDraw, prefix: string) {
  for (const [i, result] of draw.results.entries()) {
    const archive = await JSZip.loadAsync(await sequenceArchive(result.frames, result.source.columns, result.source.gifLoopCount))
    const folder = zip.folder(`${prefix}${String(i + 1).padStart(2, '0')}-${folderName(result.source.file.name)}`)!
    for (const [name, entry] of Object.entries(archive.files)) if (!entry.dir) folder.file(name, await entry.async('blob'))
  }
  draw.raws.forEach((raw, i) => zip.file(`${prefix}original-${i + 1}.png`, raw))
}

/** ZIP with every source of each draw (frames, atlas and timing) plus the generated originals. */
export async function drawsArchive(draws: readonly ReskinDraw[]): Promise<Blob> {
  const zip = new JSZip()
  for (const [i, draw] of draws.entries()) await addDraw(zip, draw, draws.length > 1 ? `draw-${String(i + 1).padStart(2, '0')}/` : '')
  return zip.generateAsync({ type: 'blob' })
}
