import { CATALOG_BY_ID, clampFrames, weaponTypeOf } from './catalog'
import type { AtlasRow } from './jobs'
import { defaultVariantId, variantById } from './weapons'

export interface WeaponAdjust { dx: number; dy: number; rot: number; scale: number }

export interface WeaponConfig {
  enabled: boolean
  /** Per action: weapon variant ID, or null for an empty hand. */
  assignments: Record<string, string | null>
  adjust: Record<string, WeaponAdjust>
  /** Per action and frame: manual grip position in cell pixels. */
  frameGrips: Record<string, Record<number, [number, number]>>
  handRadius: number
  /** Additional appearances exported to the Godot weapon switcher. */
  extras: string[]
}

export interface CustomResult {
  id: string
  createdAt: number
  name: string
  cell: number
  fps: number
  rows: AtlasRow[]
  /** Character (back) layer. */
  atlas: File
  maxPlusOne?: File
  /** Composite PNG edited in the page; PNG and composite exports use it, the layered project keeps the original layers. */
  composite?: File
  weapon: WeaponConfig
}

export const NO_ADJUST: WeaponAdjust = { dx: 0, dy: 0, rot: 0, scale: 1 }
export const MAX_EXTRA_VARIANTS = 11
export const MAX_RESULT_NAME = 80

/**
 * Single-line display name: control characters (line breaks, tabs, C1 controls) become spaces,
 * whitespace runs collapse and the text is trimmed to `max` characters. Godot derives the
 * user-data folder from config/name, and a control character there crashes the project on launch.
 */
export function cleanName(text: string, max = MAX_RESULT_NAME): string {
  return text.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
}

export function defaultWeaponConfig(rows: readonly AtlasRow[], enabled: boolean, cell: number): WeaponConfig {
  const assignments = Object.fromEntries(rows.map(row => {
    const action = CATALOG_BY_ID.get(row.id)
    const type = action && weaponTypeOf(action)
    return [row.id, type ? defaultVariantId(type) : null]
  }))
  return { enabled, assignments, adjust: {}, frameGrips: {}, handRadius: Math.max(2, Math.round(cell * 0.06)), extras: [] }
}

function finite(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

function readAdjust(value: unknown): WeaponAdjust {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return { dx: finite(item.dx, -256, 256, 0), dy: finite(item.dy, -256, 256, 0), rot: finite(item.rot, -180, 180, 0), scale: finite(item.scale, 0.25, 3, 1) }
}

function readFrameGrips(value: unknown, rows: readonly AtlasRow[], cell: number): WeaponConfig['frameGrips'] {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return Object.fromEntries(rows.flatMap(row => {
    const frames = source[row.id]
    if (!frames || typeof frames !== 'object') return []
    const entries = Object.entries(frames as Record<string, unknown>).flatMap(([frame, point]) => {
      const index = Number(frame)
      if (!Number.isInteger(index) || index < 0 || index >= row.frames || !Array.isArray(point) || point.length !== 2) return []
      return [[index, [finite(point[0], 0, cell, cell / 2), finite(point[1], 0, cell, cell / 2)]]]
    })
    return entries.length ? [[row.id, Object.fromEntries(entries)]] : []
  }))
}

/** Validates a stored weapon configuration against the result's rows. */
export function readWeaponConfig(value: unknown, rows: readonly AtlasRow[], cell: number): WeaponConfig {
  const fallback = defaultWeaponConfig(rows, false, cell)
  if (!value || typeof value !== 'object') return fallback
  const item = value as Record<string, unknown>
  const assignments = item.assignments && typeof item.assignments === 'object' ? item.assignments as Record<string, unknown> : {}
  const adjust = item.adjust && typeof item.adjust === 'object' ? item.adjust as Record<string, unknown> : {}
  return {
    enabled: item.enabled === true,
    assignments: Object.fromEntries(rows.map(row => {
      const id = assignments[row.id]
      return [row.id, id === null ? null : typeof id === 'string' && variantById(id) ? id : fallback.assignments[row.id]]
    })),
    adjust: Object.fromEntries(rows.filter(row => row.id in adjust).map(row => [row.id, readAdjust(adjust[row.id])])),
    frameGrips: readFrameGrips(item.frameGrips, rows, cell),
    handRadius: finite(item.handRadius, 0, Math.round(cell / 4), fallback.handRadius),
    extras: Array.isArray(item.extras) ? item.extras.filter((id): id is string => typeof id === 'string' && !!variantById(id)).slice(0, MAX_EXTRA_VARIANTS) : [],
  }
}

export function readRows(value: unknown): AtlasRow[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 128) return null
  const rows: AtlasRow[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const { id, frames } = item as Record<string, unknown>
    if (typeof id !== 'string' || !CATALOG_BY_ID.has(id) || typeof frames !== 'number' || rows.some(row => row.id === id)) return null
    rows.push({ id, frames: clampFrames(frames) })
  }
  return rows
}
