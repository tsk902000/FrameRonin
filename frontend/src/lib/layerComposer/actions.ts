import type { ActionClip, CharacterActions, FrameRef, PixelRect } from './types'

/**
 * Character action JSON. Three shapes are understood:
 *  - FrameRonin motion data (`version: 1`, `image`, `animations[{ name, fps, loop, frames[{ x, y, width, height }] }]`)
 *  - Aseprite sheets (`frames` with `frame: { x, y, w, h }`, optional `meta.frameTags[{ name, from, to }]`)
 *  - grid descriptions (`columns`/`rows`/`frameWidth`/`fps` with `animations`, `actions` or `clips`
 *    as a name → spec map or a list of `{ name, ...spec }`; a spec is a list of indices or rects,
 *    `{ frames | indices: [...] }`, `{ row, from, to }` or `{ from, to }`).
 */

export const MAX_ACTION_JSON_BYTES = 2 * 1024 * 1024
const MAX_CLIPS = 512
const MAX_TOTAL_FRAMES = 8192

type Json = Record<string, unknown>

function obj(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function posInt(value: unknown): number | undefined {
  const n = num(value)
  return n !== undefined && Math.round(n) > 0 ? Math.round(n) : undefined
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 128) : undefined
}

function rectOf(value: Json | null): PixelRect | null {
  if (!value) return null
  const x = num(value.x)
  const y = num(value.y)
  const w = num(value.w) ?? num(value.width)
  const h = num(value.h) ?? num(value.height)
  if (x === undefined || y === undefined || w === undefined || h === undefined) return null
  const rect = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
  return rect.w > 0 && rect.h > 0 && rect.x >= 0 && rect.y >= 0 ? rect : null
}

function range(from: number, to: number): number[] {
  const a = Math.round(from)
  const b = Math.round(to)
  const step = a <= b ? 1 : -1
  const out: number[] = []
  for (let i = a; step > 0 ? i <= b : i >= b; i += step) {
    out.push(i)
    if (out.length > MAX_TOTAL_FRAMES) break
  }
  return out
}

/** 0-based unless flagged, or unless no 0 appears and the largest index equals the grid size. */
function indexRefs(indices: number[], total: number | undefined, oneBased?: boolean): FrameRef[] {
  const rounded = indices.map(i => Math.round(i))
  const shift = oneBased ?? (!rounded.includes(0) && total !== undefined && rounded.some(i => i === total))
  return rounded
    .map(i => (shift ? i - 1 : i))
    .filter(i => i >= 0 && (total === undefined || i < total))
    .map(index => ({ kind: 'grid' as const, index }))
}

function listRefs(list: unknown[], total: number | undefined, oneBased?: boolean): FrameRef[] {
  const rects: FrameRef[] = []
  const indices: number[] = []
  for (const entry of list) {
    if (typeof entry === 'number') { indices.push(entry); continue }
    const item = obj(entry)
    const rect = rectOf(obj(item?.frame) ?? item)
    if (rect) { rects.push({ kind: 'rect', rect }); continue }
    const index = num(item?.frame) ?? num(item?.index)
    if (index !== undefined) indices.push(index)
  }
  return [...rects, ...indexRefs(indices, total, oneBased)]
}

function specRefs(spec: unknown, columns: number | undefined, total: number | undefined): FrameRef[] {
  if (Array.isArray(spec)) return listRefs(spec, total)
  const value = obj(spec)
  if (!value) return []
  const oneBased = value.oneBased === true || value.base === 1 || value.indexBase === 1 ? true : undefined
  for (const key of ['frames', 'indices', 'frameIndices', 'rects', 'regions']) {
    if (Array.isArray(value[key])) return listRefs(value[key] as unknown[], total, oneBased)
  }
  const rect = rectOf(value)
  if (rect) return [{ kind: 'rect', rect }]
  const from = num(value.from) ?? num(value.start)
  const to = num(value.to) ?? num(value.end)
  const row = num(value.row)
  if (from !== undefined && to !== undefined) {
    if (row !== undefined && columns) return indexRefs(range(from, to).map(c => Math.round(row) * columns + c), total, false)
    return indexRefs(range(from, to), total, oneBased)
  }
  const single = num(value.frame) ?? num(value.index)
  return single === undefined ? [] : indexRefs([single], total, oneBased)
}

function clipFrom(name: string, spec: unknown, columns: number | undefined, total: number | undefined, fps: number | undefined): ActionClip | null {
  const frames = specRefs(spec, columns, total)
  if (!frames.length) return null
  const value = obj(spec)
  const loop = typeof value?.loop === 'boolean' ? value.loop : undefined
  return { name, frames, fps: posInt(value?.fps) ?? posInt(value?.frameRate) ?? fps, loop }
}

function clipsFrom(source: unknown, columns: number | undefined, total: number | undefined, fps: number | undefined): ActionClip[] {
  if (Array.isArray(source)) {
    return source.flatMap((entry, i) => {
      const value = obj(entry)
      const name = text(value?.name) ?? text(value?.id) ?? text(value?.key) ?? `action_${i + 1}`
      const clip = value ? clipFrom(name, value, columns, total, fps) : null
      return clip ? [clip] : []
    })
  }
  const map = obj(source)
  if (!map) return []
  return Object.entries(map).flatMap(([name, spec]) => {
    const clip = clipFrom(name.slice(0, 128), spec, columns, total, fps)
    return clip ? [clip] : []
  })
}

function motionDataClips(root: Json): ActionClip[] | null {
  if (root.version !== 1 || !obj(root.image) || !Array.isArray(root.animations)) return null
  return root.animations.flatMap(entry => {
    const clip = obj(entry)
    const name = text(clip?.name)
    if (!clip || !name || !Array.isArray(clip.frames)) return []
    const frames = clip.frames.flatMap(frame => {
      const rect = rectOf(obj(frame))
      return rect ? [{ kind: 'rect' as const, rect }] : []
    })
    return frames.length ? [{ name, frames, fps: posInt(clip.fps), loop: typeof clip.loop === 'boolean' ? clip.loop : undefined }] : []
  })
}

function asepriteClips(root: Json): ActionClip[] | null {
  const meta = obj(root.meta)
  const list = Array.isArray(root.frames) ? root.frames : obj(root.frames) ? Object.values(obj(root.frames) as Json) : null
  if (!list || !meta || !list.every(entry => obj(obj(entry)?.frame))) return null
  const rects = list.map(entry => rectOf(obj(obj(entry)?.frame)))
  const all = rects.flatMap(rect => (rect ? [{ kind: 'rect' as const, rect }] : []))
  const tags = Array.isArray(meta.frameTags) ? meta.frameTags : []
  const clips = tags.flatMap(tag => {
    const value = obj(tag)
    const name = text(value?.name)
    const from = num(value?.from)
    const to = num(value?.to)
    if (!name || from === undefined || to === undefined) return []
    const frames = range(from, to).flatMap(i => (rects[i] ? [{ kind: 'rect' as const, rect: rects[i] as PixelRect }] : []))
    return frames.length ? [{ name, frames, loop: true }] : []
  })
  return clips.length ? clips : all.length ? [{ name: 'all', frames: all, loop: true }] : []
}

function gridDescription(root: Json) {
  const sheet = obj(root.spritesheet) ?? obj(root.spriteSheet) ?? obj(root.sheet) ?? root
  const columns = posInt(sheet.columns) ?? posInt(sheet.cols)
  const rows = posInt(sheet.rows)
  return {
    sheet,
    columns,
    rows,
    frameWidth: posInt(sheet.frameWidth) ?? posInt(sheet.frameW),
    frameHeight: posInt(sheet.frameHeight) ?? posInt(sheet.frameH),
    fps: posInt(sheet.fps) ?? posInt(sheet.defaultFps) ?? posInt(root.fps),
    total: columns && rows ? columns * rows : undefined,
  }
}

function uniqueClips(clips: ActionClip[]): ActionClip[] {
  const seen = new Set<string>()
  let total = 0
  const out: ActionClip[] = []
  for (const clip of clips) {
    if (seen.has(clip.name) || out.length >= MAX_CLIPS) continue
    total += clip.frames.length
    if (total > MAX_TOTAL_FRAMES) break
    seen.add(clip.name)
    out.push(clip)
  }
  return out
}

/** Parses character action JSON. Throws when no usable action is found. */
export function parseCharacterActions(raw: string, fileName: string): CharacterActions {
  if (raw.length > MAX_ACTION_JSON_BYTES) throw new Error('JSON_TOO_LARGE')
  const root = obj(JSON.parse(raw))
  if (!root) throw new Error('INVALID_JSON')
  const motion = motionDataClips(root)
  if (motion?.length) return { fileName, text: raw, fps: motion[0]?.fps, clips: uniqueClips(motion) }
  const aseprite = asepriteClips(root)
  if (aseprite?.length) return { fileName, text: raw, clips: uniqueClips(aseprite) }
  const grid = gridDescription(root)
  const sources = [grid.sheet.animations, grid.sheet.actions, grid.sheet.clips, root.animations, root.actions, root.clips]
  const clips = uniqueClips(sources.flatMap(source => clipsFrom(source, grid.columns, grid.total, grid.fps)))
  if (!clips.length) throw new Error('NO_ACTIONS')
  const { columns, rows, frameWidth, frameHeight, fps } = grid
  return { fileName, text: raw, columns, rows, frameWidth, frameHeight, fps, clips }
}

const ATTACK_PATTERN = /攻击|斩|劈|挥|刺|射|施法|attack|atk|slash|swing|stab|shoot|cast|hit/i

/** The first attack-like action (weapons are usually placed on attacks), else the first action. */
export function preferredAction(clips: readonly ActionClip[]): string {
  return clips.find(clip => ATTACK_PATTERN.test(clip.name))?.name ?? clips[0]?.name ?? ''
}
