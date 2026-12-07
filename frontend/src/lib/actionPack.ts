import JSZip from 'jszip'
import type { ImageAgent } from '../api'
import { readSequenceSheet, sequenceAtlas, sequenceGif } from './sequenceFrames'
import { rasterDimensions } from './rasterDimensions'

export const cells = { front: 7, back: 1, left: 3, frontLeft: 6, backLeft: 0, right: 5, frontRight: 8, backRight: 2 } as const
export type Direction = keyof typeof cells
export const mirrors: Partial<Record<Direction, Direction>> = { right: 'left', frontRight: 'frontLeft', backRight: 'backLeft' }
export const directions = Object.keys(cells) as Direction[]
export const actions = ['walk', 'run', 'idle', 'attack'] as const
export type Action = typeof actions[number]
export interface PackJob {
  action: Action
  direction: Direction
  status: 'pending' | 'running' | 'failed' | 'done'
  detail?: string
  sheet?: File
  frameSide?: number
  rejectedSheet?: File
}
export interface SpinSelection {
  refs: Partial<Record<Direction, File>>
  metadata: { source: string; grid?: { columns: number; rows: number }; frames: Partial<Record<Direction, { frame: number; durationMs: number; width: number; height: number }>> }
}
export interface Pack {
  spin?: SpinSelection['metadata']
  id: string
  revision: string
  provider: ImageAgent
  refs: Partial<Record<Direction, File>>
  jobs: PackJob[]
  delay: number
  /** Per-action motion direction; packs saved before this field use the defaults. */
  prompts?: Partial<Record<Action, string>>
}

export const ACTION_PROMPT_LIMIT = 1000
const defaultPrompts: Record<Action, string> = {
  walk: 'Build a seamless walking loop with alternating steps and a natural arm swing.',
  run: 'Build a seamless running loop with a clear airborne phase and forward lean.',
  idle: 'Build a subtle seamless idle loop with breathing and small weight shifts.',
  attack: 'Show anticipation, strike, follow-through and recovery in one attack.',
}

export function defaultActionPrompt(action: Action): string {
  return defaultPrompts[action]
}

/** The editable motion instruction for one action, falling back to the default when empty. */
export function actionPrompt(prompts: Pack['prompts'], action: Action): string {
  const text = prompts?.[action]?.trim().slice(0, ACTION_PROMPT_LIMIT)
  return text || defaultPrompts[action]
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed'))))
}

// Remove an opaque flat border backdrop reachable from the perimeter (supports near-white and colored flat backdrops).
function cleanCell(canvas: HTMLCanvasElement, width: number, height: number) {
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  if (!data.some((value, index) => index % 4 === 3 && value < 255)) {
    // Sample the four corners to identify the backdrop color (falls back to pure white if corners disagree).
    const corners = [0, width - 1, (height - 1) * width, (height - 1) * width + width - 1]
    const samples = corners.map(idx => [data[idx * 4]!, data[idx * 4 + 1]!, data[idx * 4 + 2]!] as const)
    let bg: readonly [number, number, number] = [255, 255, 255]
    for (const candidate of samples) {
      const matches = samples.filter(s => Math.abs(s[0] - candidate[0]) + Math.abs(s[1] - candidate[1]) + Math.abs(s[2] - candidate[2]) <= 24).length
      if (matches >= 3) { bg = candidate; break }
    }
    const nearBg = (p: number) =>
      Math.abs(data[p]! - bg[0]) + Math.abs(data[p + 1]! - bg[1]) + Math.abs(data[p + 2]! - bg[2]) <= 36
    const queue = new Uint32Array(width * height)
    let read = 0, write = 0
    function visit(i: number) {
      const p = 4 * i
      if (data[p + 3] && nearBg(p)) {
        data.fill(0, p, p + 4)
        queue[write++] = i
      }
    }
    for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x) }
    for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1) }
    while (read < write) {
      const i = queue[read++]
      if (i % width) visit(i - 1)
      if (i % width < width - 1) visit(i + 1)
      if (i >= width) visit(i - width)
      if (i < width * (height - 1)) visit(i + width)
    }
    ctx.putImageData(pixels, 0, 0)
  }
  if (!data.some((value, index) => index % 4 === 3 && value > 0)) throw new Error('Empty sprite cell')
  return width === canvas.width && height === canvas.height ? data : ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

// Match readSequenceSheet's integer boundaries, excluding its transparent right/bottom padding.
function cellSpan(total: number, count: number, index: number) {
  return Math.floor((index + 1) * total / count) - Math.floor(index * total / count)
}

const maxJobPixels = 6_000_000
export function requestedCellSide(referenceSide: number, action: Action) {
  const count = action === 'attack' ? 24 : 36
  const maxSide = Math.floor(Math.sqrt(maxJobPixels / count) / 64) * 64
  return Math.min(referenceSide, maxSide)
}

export async function splitTurnaround(sheet: File, independent: boolean) {
  if (sheet.size > 32 * 1024 * 1024) throw new Error('Maximum PNG size is 32 MiB.')
  const {width, height} = rasterDimensions(await sheet.arrayBuffer(), sheet.type)
  if ((width !== height && (width % 3 || height % 3)) || Math.max(width, height) > 3072) throw new Error('Expected a square or evenly divisible 3×3 turnaround, maximum 3072 px.')
  const frames = await readSequenceSheet(sheet, 3, 3)
  const refs: Pack['refs'] = {}
  for (const direction of directions.filter(d => independent || !mirrors[d])) {
    const index = cells[direction]
    const cell = frames[index].canvas
    cleanCell(cell, cellSpan(width, 3, index % 3), cellSpan(height, 3, Math.floor(index / 3)))
    const ref = document.createElement('canvas')
    const side = Math.ceil((Math.max(cell.width, cell.height) + 16) / 64) * 64
    ref.width = ref.height = side
    ref.getContext('2d')!.drawImage(cell, Math.floor((side - cell.width) / 2), Math.floor((side - cell.height) / 2))
    refs[direction] = new File([await png(ref)], direction + '.png', {type: 'image/png'})
  }
  return refs
}

export async function readJob(sheet: File, action: Action) {
  const rows = action === 'attack' ? 4 : 6
  if (sheet.size > 32 * 1024 * 1024) throw new Error('Maximum PNG size is 32 MiB.')
  const {width, height} = rasterDimensions(await sheet.arrayBuffer(), sheet.type)
  if (width * rows !== height * 6 || width < 6 || width * height > maxJobPixels) throw new Error('Expected an atlas under 6 MP with a 6:' + rows + ' aspect ratio.')
  const frames = await readSequenceSheet(sheet, 6, rows)
  const cleanFrame = (index: number) => cleanCell(frames[index].canvas, cellSpan(width, 6, index % 6), cellSpan(height, rows, Math.floor(index / 6)))
  const first = cleanFrame(0)
  let moving = false
  for (let index = 1; index < frames.length; index++) {
    const pixels = cleanFrame(index)
    if (!moving) moving = pixels.some((channel, i) => channel !== first[i])
  }
  if (!moving) throw new Error('All animation frames are identical.')
  return frames
}

export function outputDirections(pack: Pack, source: Direction) {
  return directions.filter(direction => direction === source || (!pack.spin && !pack.refs[direction] && mirrors[direction] === source))
}

export async function packArchive(pack: Pack, onlyDirection?: Direction) {
  const archive = new JSZip()
  const animations = []
  let totalBytes = 0
  function addFile(folder: JSZip, name: string, blob: Blob) {
    totalBytes += blob.size
    if (totalBytes > 256 * 1024 * 1024) throw new Error('Export exceeds 256 MiB. Select one action and one output direction.')
    folder.file(name, blob)
  }
  for (const job of pack.jobs) {
    if (!job.sheet) continue
    const outputs = outputDirections(pack, job.direction).filter(d => !onlyDirection || onlyDirection === d)
    if (!outputs.length) continue
    const frames = await readJob(job.sheet, job.action)
    for (const direction of outputs) {
      const mirrored = direction !== job.direction
      const output = frames.map(({canvas}) => {
        if (!mirrored) return {canvas, delay: pack.delay}
        const copy = canvas.cloneNode(false) as HTMLCanvasElement
        const ctx = copy.getContext('2d')!
        ctx.translate(copy.width, 0)
        ctx.scale(-1, 1)
        ctx.drawImage(canvas, 0, 0)
        return {canvas: copy, delay: pack.delay}
      })
      const path = job.action + '/' + direction
      const folder = archive.folder(path)!
      const timing = []
      for (const [i, frame] of output.entries()) {
        const file = 'frame_' + String(i + 1).padStart(4, '0') + '.png'
        addFile(folder, file, await png(frame.canvas))
        timing.push({ file, durationMs: frame.delay })
      }
      const loop = job.action !== 'attack'
      addFile(folder, 'atlas.png', await sequenceAtlas(output, 6))
      addFile(folder, 'animation.gif', sequenceGif(output, loop ? 0 : -1))
      const animation = {action: job.action, direction, source: job.direction, mirrored, loop, columns: 6, rows: output.length / 6,
        width: output[0].canvas.width, height: output[0].canvas.height, frames: timing}
      folder.file('animation.json', JSON.stringify(animation, null, 2))
      animations.push(path + '/animation.json')
    }
  }
  archive.file('manifest.json', JSON.stringify({id: pack.id, spin: pack.spin, animations, jobs: pack.jobs.map(({action, direction, status, detail}) => ({action, direction, status, detail}))}, null, 2))
  return archive.generateAsync({type: 'blob'})
}

export async function packCheckpoint(value?: Pack | null): Promise<Pack | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('spritebook-action-pack', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('packs')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('packs', value === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('packs')
      const request = value === undefined ? store.get('current') : value === null ? store.delete('current') : store.put(value, 'current')
      tx.oncomplete = () => resolve(value === undefined ? request.result : undefined)
      tx.onabort = () => reject(tx.error ?? new Error('Could not save action pack'))
    })
  } finally { db.close() }
}
