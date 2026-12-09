import type { Lang } from '../../i18n/locales'
import { cleanName } from '../customActions/result'
import { createRecordStore, type RecordStore } from '../localRecordStore'
import { defaultBlocking, readBlocking, type Blocking } from './collision'
import { defaultHit } from './hits'
import { rowBox } from './plan'
import type { StudioRow } from './selection'
import { ANCHOR, VIEWS } from './settings'
import { MAX_ENTRY_FRAMES, MAX_TILES, STUDIO_KINDS, type StudioKind } from './types'

/** One entry of a result: a row of the sheet. */
export interface ResultRow {
  id: string
  category: string
  names: Record<Lang, string>
  slug: string
  frames: number
  loop: boolean
  /** The frames are separate designs of the same thing instead of steps in time. */
  designs: boolean
  /** Pixel size of the sprite's box inside its cell. */
  box: readonly [width: number, height: number]
  tiles?: readonly [width: number, height: number]
  /** Map objects only: what the object's shape does to characters and where it is drawn among them. */
  blocking?: Blocking
  /** Effects only: whether the effect has a hit area. */
  hit?: boolean
  /** Weapons only: grips placed by hand, one per frame (null keeps the detected grip), in the sprite's pixels. */
  grips?: (readonly [x: number, y: number] | null)[]
  /** Cell of the entry's first frame in the sheet, counted left to right, top to bottom; its other frames follow. */
  at: number
}

/** A finished run: one sheet of square cells on transparency, holding every frame of every entry. */
export interface StudioResult {
  id: string
  kind: StudioKind
  createdAt: number
  name: string
  cell: number
  /** Cells per line of the sheet. */
  columns: number
  fps: number
  /** The view the sheet was drawn in: one of VIEWS[kind]. */
  view?: string
  rows: ResultRow[]
  sheet: File
}

export interface Rect { x: number; y: number; w: number; h: number }

export const DEFAULT_FPS: Readonly<Record<StudioKind, number>> = { weapon: 6, object: 6, effect: 12 }
/** Designs are separate sprites, so previews and engines step through them slowly instead of at the animation speed. */
export const DESIGN_FPS = 1
export const MAX_RECENT = 12
const MAX_BYTES = 80 * 1024 * 1024
const MAX_ROWS = 200
const MAX_CELL = 1024
const MAX_COLUMNS = 64
const MAX_CELLS = MAX_ROWS * MAX_ENTRY_FRAMES
const MAX_TEXT = 80
const SLUG = /^[a-z0-9_]{1,80}$/

/** `starts` gives every row's first cell in the sheet (see sheetGrid); `view` sets the default collision of map objects. */
export function resultRows(kind: StudioKind, rows: readonly StudioRow[], unit: number, relative: boolean, starts: readonly number[], view: string): ResultRow[] {
  return rows.map((row, index) => ({
    id: row.id, category: row.category, names: row.names, slug: row.slug, frames: row.frames, loop: row.loop, designs: row.designs,
    box: rowBox(kind, row, unit, relative), tiles: row.tiles, at: starts[index]!,
    ...(kind === 'object' && row.tiles ? { blocking: defaultBlocking(row, view) } : {}),
    ...(kind === 'effect' ? { hit: defaultHit(row.category) } : {}),
  }))
}

/** Whether every frame of the result lies inside a sheet of this size, with each entry's frames on one line. */
export function fitsSheet(result: StudioResult, width: number, height: number): boolean {
  return result.rows.every(row => {
    const last = frameRect(result, row, row.frames - 1)
    return row.at % result.columns + row.frames <= result.columns && last.x + last.w <= width && last.y + last.h <= height
  })
}

/** Where one frame's sprite box lies in the result sheet: centred in its cell, or standing on the bottom edge for objects. */
export function frameRect(result: Pick<StudioResult, 'kind' | 'cell' | 'columns'>, row: ResultRow, frame: number): Rect {
  const [w, h] = row.box
  const { cell, columns } = result
  const at = row.at + frame
  return {
    x: (at % columns) * cell + Math.round((cell - w) / 2), w, h,
    y: Math.floor(at / columns) * cell + (ANCHOR[result.kind] === 'bottom' ? cell - h : Math.round((cell - h) / 2)),
  }
}

function whole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT
}

function readPair(value: unknown, max: number): readonly [number, number] | null {
  return Array.isArray(value) && value.length === 2 && whole(value[0], 1, max) && whole(value[1], 1, max) ? [value[0], value[1]] : null
}

/** Grips placed by hand: one entry per frame, each inside the sprite box or null; undefined when none is set. */
function readGrips(value: unknown, frames: number, box: readonly [number, number]): ResultRow['grips'] {
  if (!Array.isArray(value) || value.length !== frames) return undefined
  const grips = value.map(item => Array.isArray(item) && item.length === 2 && whole(item[0], 0, box[0]) && whole(item[1], 0, box[1])
    ? [item[0], item[1]] as const : null)
  return grips.some(Boolean) ? grips : undefined
}

function readRow(value: unknown, cell: number, kind: StudioKind): ResultRow | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const names = item.names && typeof item.names === 'object' ? item.names as Record<string, unknown> : {}
  const box = readPair(item.box, cell)
  const tiles = item.tiles === undefined ? undefined : readPair(item.tiles, MAX_TILES)
  if (!text(item.id) || !text(item.category) || typeof item.slug !== 'string' || !SLUG.test(item.slug) || !box || tiles === null
    || !whole(item.frames, 1, MAX_ENTRY_FRAMES) || !whole(item.at, 0, MAX_CELLS) || !text(names.en) || !text(names.zh) || !text(names.ja)) return null
  return {
    id: item.id, category: item.category, names: { en: names.en, zh: names.zh, ja: names.ja }, slug: item.slug, frames: item.frames,
    loop: item.loop === true, designs: item.designs === true, box, tiles, at: item.at,
    ...(tiles ? { blocking: readBlocking(item.blocking, { id: item.id, category: item.category, tiles }) } : {}),
    ...(kind === 'effect' ? { hit: typeof item.hit === 'boolean' ? item.hit : defaultHit(item.category) } : {}),
    ...(kind === 'weapon' && readGrips(item.grips, item.frames, box) ? { grips: readGrips(item.grips, item.frames, box) } : {}),
  }
}

/** Validates a stored result; null when it is not one. */
function readResult(value: unknown): StudioResult | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const kind = STUDIO_KINDS.find(candidate => candidate === item.kind)
  if (!kind || typeof item.id !== 'string' || typeof item.createdAt !== 'number' || typeof item.name !== 'string' || !whole(item.cell, 8, MAX_CELL)
    || !whole(item.columns, 1, MAX_COLUMNS) || !(item.sheet instanceof Blob) || !Array.isArray(item.rows) || !item.rows.length
    || item.rows.length > MAX_ROWS) return null
  const cell = item.cell
  const rows = item.rows.map(row => readRow(row, cell, kind))
  // Export names double as file and animation names, so they must be unique.
  if (rows.includes(null) || new Set(rows.map(row => row?.slug)).size !== rows.length) return null
  return {
    id: item.id, kind, createdAt: item.createdAt, name: cleanName(item.name) || kind, cell, columns: item.columns,
    fps: whole(item.fps, 1, 30) ? item.fps : DEFAULT_FPS[kind], rows: rows as ResultRow[],
    view: VIEWS[kind].find(option => option === item.view) ?? VIEWS[kind][0],
    sheet: item.sheet instanceof File ? item.sheet : new File([item.sheet], `${kind}-studio-sheet.png`, { type: 'image/png' }),
  }
}

const stores = new Map<StudioKind, RecordStore<StudioResult>>()

/** Each studio keeps its own recent results, so one studio's results never push out another's. */
function recentStore(kind: StudioKind): RecordStore<StudioResult> {
  let store = stores.get(kind)
  if (!store) {
    store = createRecordStore<StudioResult>(`spritebook-${kind}-studio`, {
      // Stored records are not validated yet when the store sizes them, so a broken one counts as empty.
      maxItems: MAX_RECENT, maxBytes: MAX_BYTES, sizeOf: result => result.sheet instanceof Blob ? result.sheet.size : 0,
    })
    stores.set(kind, store)
  }
  return store
}

export async function listRecent(kind: StudioKind): Promise<StudioResult[]> {
  const stored: unknown[] = await recentStore(kind).list()
  return stored.map(readResult).filter((result): result is StudioResult => result?.kind === kind)
}

export function saveRecent(result: StudioResult): Promise<void> {
  return recentStore(result.kind).put(result)
}

export function removeRecent(kind: StudioKind, id: string): Promise<void> {
  return recentStore(kind).remove(id)
}
