import { decodeBoundedRaster } from './rasterDimensions'
import { checkCanvasSize, posePair, sequenceAtlas, type SequenceFrame } from './sequenceFrames'
import { MAX_AGENT_REFERENCES, MAX_REFERENCE_BYTES } from './templateReferences'

export const MAX_AUXILIARY_REFERENCES = 3
export const AUXILIARY_NOTE_LIMIT = 200
const LABEL_HEIGHT = 16
const TILE_GAP = 8

export interface AuxiliaryReference {
  id: string
  file: File
  note: string
}

export type ReferenceKind = 'primary' | 'start' | 'end' | 'auxiliary' | 'motion'

export interface AgentReference {
  kind: ReferenceKind
  role: string
  file: File
  /** Extra sentences that follow the "Reference N is …" note. */
  detail?: string
}

interface Tile {
  label: string
  role: string
  file: File
}

function auxiliaryRole(note: string): string {
  const text = note.trim().slice(0, AUXILIARY_NOTE_LIMIT)
  return text || 'an additional appearance reference for the same subject'
}

function toPng(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob
    ? resolve(new File([blob], name, { type: 'image/png' }))
    : reject(new Error('PNG export failed'))), 'image/png'))
}

/** Lays images out left to right at their original pixel size, each under a "Picture N" caption. */
export async function labelledSheet(tiles: readonly Tile[], name: string): Promise<File> {
  const images: ImageBitmap[] = []
  try {
    for (const tile of tiles) images.push(await decodeBoundedRaster(tile.file, MAX_REFERENCE_BYTES, 32_000_000))
    const width = images.reduce((sum, image) => sum + image.width, 0) + TILE_GAP * (images.length - 1)
    const height = LABEL_HEIGHT + Math.max(...images.map((image) => image.height))
    checkCanvasSize(width, height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.font = '12px sans-serif'
    ctx.textBaseline = 'middle'
    let x = 0
    images.forEach((image, index) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x, 0, image.width, LABEL_HEIGHT)
      ctx.fillStyle = '#000000'
      ctx.fillText(tiles[index].label, x + 2, LABEL_HEIGHT / 2, Math.max(1, image.width - 4))
      ctx.drawImage(image, x, LABEL_HEIGHT)
      x += image.width + TILE_GAP
    })
    return await toPng(canvas, name)
  } finally {
    images.forEach((image) => image.close())
  }
}

function sheetRole(tiles: readonly Tile[]): string {
  const parts = tiles.map((tile, index) => `"${tile.label}"${index === 0 ? ' (left)' : ''} is ${tile.role}`)
  return 'a labelled sheet of extra references, left to right: ' + parts.join('; ')
}

function auxiliaryRefs(auxiliary: readonly AuxiliaryReference[]): AgentReference[] {
  return auxiliary.slice(0, MAX_AUXILIARY_REFERENCES)
    .map((entry) => ({ kind: 'auxiliary', role: auxiliaryRole(entry.note), file: entry.file }))
}

/** Replaces the auxiliary references (and optionally the main image) with one labelled sheet. */
async function packAuxiliary(refs: readonly AgentReference[], extras: readonly AgentReference[], includePrimary: boolean) {
  const primary = includePrimary ? refs.find((ref) => ref.kind === 'primary') : undefined
  const tiles: Tile[] = [
    ...(primary ? [{ label: 'Picture 1', role: primary.role, file: primary.file }] : []),
    ...extras.map((ref, index) => ({ label: `Picture ${index + 2}`, role: ref.role, file: ref.file })),
  ]
  const sheet: AgentReference = {
    kind: 'auxiliary',
    role: sheetRole(tiles),
    file: await labelledSheet(tiles, 'labelled-references.png'),
  }
  const kept = refs.filter((ref) => ref.kind !== 'auxiliary' && ref !== primary)
  const motionAt = kept.findIndex((ref) => ref.kind === 'motion')
  return motionAt < 0 ? [...kept, sheet] : [...kept.slice(0, motionAt), sheet, ...kept.slice(motionAt)]
}

async function pairEndpoints(refs: readonly AgentReference[]): Promise<AgentReference[]> {
  const start = refs.find((ref) => ref.kind === 'start')!
  const end = refs.find((ref) => ref.kind === 'end')!
  const pair: AgentReference = {
    kind: 'start',
    role: 'the first pose on the left and the last pose on the right',
    file: await posePair(start.file, end.file),
  }
  return refs.flatMap((ref) => (ref === start ? [pair] : ref === end ? [] : [ref]))
}

/**
 * Orders references as main image(s), auxiliary images, then the motion guide, and packs them into
 * at most three files: extras share one labelled sheet, endpoints share one pose pair, and as a last
 * resort the main image joins the labelled sheet.
 */
export async function assembleReferences(
  main: readonly AgentReference[],
  auxiliary: readonly AuxiliaryReference[],
  motion?: AgentReference,
): Promise<AgentReference[]> {
  const extras = auxiliaryRefs(auxiliary)
  let refs: AgentReference[] = [...main, ...extras, ...(motion ? [motion] : [])]
  const has = (kind: ReferenceKind) => refs.some((ref) => ref.kind === kind)
  if (refs.length > MAX_AGENT_REFERENCES && extras.length > 1) refs = await packAuxiliary(refs, extras, false)
  if (refs.length > MAX_AGENT_REFERENCES && has('start') && has('end')) refs = await pairEndpoints(refs)
  if (refs.length > MAX_AGENT_REFERENCES && has('primary') && extras.length) refs = await packAuxiliary(refs, extras, true)
  if (refs.length > MAX_AGENT_REFERENCES) throw new Error('Too many reference images for one request')
  return refs
}

/** Packs motion frames into a row-major guide atlas with their timing. */
export async function motionGuideReference(frames: readonly SequenceFrame[]): Promise<AgentReference> {
  const atlas = await sequenceAtlas([...frames])
  const timing = frames.length <= 128
    ? 'Frame durations in milliseconds: ' + frames.map((frame) => frame.delay).join(', ') + '.'
    : 'Total motion duration in milliseconds: ' + frames.reduce((sum, frame) => sum + frame.delay, 0) + '.'
  return {
    kind: 'motion',
    role: `a motion guide with ${frames.length} poses in reading order, ${Math.ceil(Math.sqrt(frames.length))} columns`,
    detail: `${timing} Follow its movement.`,
    file: new File([atlas], 'motion-reference.png', { type: 'image/png' }),
  }
}

export function referenceNotes(refs: readonly AgentReference[]): string[] {
  return refs.map((ref, index) => `Reference ${index + 1} is ${ref.role}.` + (ref.detail ? ' ' + ref.detail : ''))
}
