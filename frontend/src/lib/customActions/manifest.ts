import type { Lang } from '../../i18n/locales'
import { maxMotionData } from '../maxMotion'
import { CATALOG_VERSION, viewOf, weaponTypeOf } from './catalog'
import { catalogAction } from './jobs'
import { GROUND_LINE, type Facing, type GuideView } from './poses'
import type { CustomResult } from './result'
import { variantById } from './weapons'

export interface ClipFrame { x: number; y: number; w: number; h: number }
/** The way a row is drawn, as the exports spell it: one of the three straight views, or a three-quarter view between two of them. */
export type ClipView = 'down' | 'left' | 'up' | 'down_left' | 'up_left'
const CLIP_VIEWS: Record<GuideView, ClipView> = { down: 'down', left: 'left', up: 'up', downLeft: 'down_left', upLeft: 'up_left' }

/** One action of a sheet. `facing` is the four-way side the row belongs to; `view` is the way it is drawn. */
export interface Clip { id: string; name: string; label: string; fps: number; loop: boolean; facing: Facing; view: ClipView; frames: ClipFrame[] }

export const MAX_PLUS_ONE_SIZE = { width: 384, height: 832 } as const
export const MAX_PLUS_ONE_PIVOT = { x: 32, y: 64 } as const

export function resultPivot(cell: number): { x: number; y: number } {
  return { x: Math.round(cell / 2), y: Math.round(cell * GROUND_LINE) }
}

export function resultClips(result: CustomResult, lang: Lang): Clip[] {
  return result.rows.map((row, index) => {
    const action = catalogAction(row.id)
    return {
      id: row.id, name: action.slug, label: action.names[lang], fps: result.fps, loop: action.loop, facing: action.facing, view: CLIP_VIEWS[viewOf(action)],
      frames: Array.from({ length: row.frames }, (_, frame) => ({ x: frame * result.cell, y: index * result.cell, w: result.cell, h: result.cell })),
    }
  })
}

function maxFacing(name: string): Facing {
  return name.includes('朝左') ? 'left' : name.includes('朝上') ? 'up' : 'down'
}

/** Clips of the standard Max+1 sheet, using the shared local Max layout table. */
export function maxPlusOneClips(): Clip[] {
  return maxMotionData(MAX_PLUS_ONE_SIZE.width, MAX_PLUS_ONE_SIZE.height).animations.map(clip => ({
    id: clip.name, name: clip.name, label: `Max+1 · ${clip.label}`, fps: clip.fps, loop: clip.loop, facing: maxFacing(clip.name), view: maxFacing(clip.name),
    frames: clip.frames.map(frame => ({ x: frame.x, y: frame.y, w: frame.width, h: frame.height })),
  }))
}

/** Where each file listed in actions.json lives inside the exported archive. */
export interface ManifestLayout {
  image: { file: string; width: number; height: number }
  /** Separate layer images, back to front. Empty when the archive has none. */
  layers: string[]
  /** Per weapon appearance (variant ID): its layer image, when the archive keeps one per appearance. */
  weapons?: Record<string, string>
  /** Path of the Max+1 sheet, used only when the result has one. */
  maxPlusOne: string
}

/** Writes actions.json: frame rectangles, timing, facing, view and weapon assignment for every action. */
export function buildManifest(result: CustomResult, lang: Lang, layout: ManifestLayout): string {
  const actions = resultClips(result, lang).map((clip, row) => {
    const action = catalogAction(clip.id)
    const variant = result.weapon.enabled ? variantById(result.weapon.assignments[clip.id]) : undefined
    return {
      id: clip.id, name: clip.name, label: clip.label, category: action.category, facing: clip.facing, view: clip.view, loop: clip.loop, row,
      fps: clip.fps, weaponType: variant?.type ?? weaponTypeOf(action) ?? null, weapon: variant?.id ?? null,
      frames: clip.frames.map(frame => ({ ...frame, durationMs: Math.round(1000 / clip.fps) })),
    }
  })
  return JSON.stringify({
    format: 'spritebook-custom-actions', version: 1, catalogVersion: CATALOG_VERSION,
    image: layout.image, cell: result.cell, pivot: resultPivot(result.cell), fps: result.fps,
    layers: layout.layers, weapons: layout.weapons,
    maxPlusOne: result.maxPlusOne ? { file: layout.maxPlusOne, ...MAX_PLUS_ONE_SIZE, pivot: MAX_PLUS_ONE_PIVOT } : null,
    actions,
  }, null, 2)
}
