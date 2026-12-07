import { defaultPlacement, frameRefRect, gridCell, pickAsset, resolveTransform, round3, safeSlug, sourceFrameIndex } from './geometry'
import type { ComposeInput, ResolvedAsset } from './types'

/**
 * `weapon.json` of a weapon library entry: one weapon sheet with per-action, per-frame
 * transforms and occlusion. The field layout matches the hosted one-image weapon format
 * so that libraries from both tools can be merged.
 */
export const WEAPON_TYPE = 'ronin_one_image_weapon'
export const MAX_MERGE_FILES = 64
export const MAX_WEAPON_JSON_BYTES = 4 * 1024 * 1024

type Json = Record<string, unknown>

export interface WeaponLibraryInput {
  compose: ComposeInput
  weapon: ResolvedAsset
  actionName: string
  fps: number
  loop: boolean
  spritePath: string
}

function frameEntry(input: WeaponLibraryInput, index: number) {
  const { compose, weapon } = input
  const placement = compose.placements[index] ?? defaultPlacement()
  const visible = pickAsset(placement, compose.weapons)?.asset.id === weapon.asset.id
  const source = sourceFrameIndex(index, weapon.grid.frameCount, weapon.asset.frameMode)
  const t = resolveTransform(placement, weapon.grid.frameW, weapon.grid.frameH)
  const characterRect = frameRefRect(compose.frames[index], compose.characterGrid)
  return {
    index: index + 1,
    visible,
    characterSourceRect: characterRect,
    sourceFrame: visible ? source + 1 : null,
    sourceRect: visible ? gridCell(weapon.grid, source) : null,
    transform: visible ? { x: t.x, y: t.y, pivotX: t.pivotX, pivotY: t.pivotY, rotationDeg: round3(t.rotationDeg), scale: t.scale } : null,
    occlusionBehind: placement.behind,
    occlusionRects: placement.rects.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h })),
    occlusionBrushStrokes: placement.strokes.map(s => ({ size: s.size, points: s.points.map(p => ({ x: p.x, y: p.y })) })),
  }
}

export function buildWeaponJson(input: WeaponLibraryInput): string {
  const { weapon } = input
  const action = input.actionName.trim() || 'sequence'
  const doc = {
    schemaVersion: 1,
    type: WEAPON_TYPE,
    tool: 'spritebook-smart-layer-composer',
    generatedAt: new Date().toISOString(),
    meta: { id: safeSlug(weapon.asset.name, 'weapon'), displayName: weapon.asset.name, category: 'weapon' },
    assets: { spritePath: input.spritePath, sourceFileName: weapon.asset.sheet.file.name },
    weapon: {
      frameMode: weapon.asset.frameMode,
      source: {
        sheetWidth: weapon.asset.sheet.width,
        sheetHeight: weapon.asset.sheet.height,
        cols: weapon.grid.cols,
        rows: weapon.grid.rows,
        frameWidth: weapon.grid.frameW,
        frameHeight: weapon.grid.frameH,
        frameCount: weapon.grid.frameCount,
      },
      actions: {
        [action]: { fps: input.fps, loop: input.loop, frames: input.compose.frames.map((_, i) => frameEntry(input, i)) },
      },
    },
  }
  return JSON.stringify(doc, null, 2)
}

function obj(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

export interface WeaponJsonFile {
  fileName: string
  text: string
}

export interface MergedWeaponJson {
  json: string
  actionCount: number
  duplicates: string[]
}

function actionsOf(file: WeaponJsonFile): { doc: Json; actions: Json } {
  if (file.text.length > MAX_WEAPON_JSON_BYTES) throw new Error(`JSON_TOO_LARGE:${file.fileName}`)
  let parsed: unknown
  try {
    parsed = JSON.parse(file.text)
  } catch {
    throw new Error(`INVALID_JSON:${file.fileName}`)
  }
  const doc = obj(parsed)
  const actions = obj(obj(doc?.weapon)?.actions)
  if (!doc || !actions || !Object.keys(actions).length) throw new Error(`NO_ACTIONS:${file.fileName}`)
  return { doc, actions }
}

/** Merges weapon.json files in order; later files replace actions with the same name. */
export function mergeWeaponJson(files: readonly WeaponJsonFile[]): MergedWeaponJson {
  if (files.length < 2) throw new Error('NEED_TWO_FILES')
  if (files.length > MAX_MERGE_FILES) throw new Error('TOO_MANY_FILES')
  const parsed = files.map(actionsOf)
  const merged: Json = {}
  const duplicates = new Set<string>()
  for (const { actions } of parsed) {
    for (const [name, action] of Object.entries(actions)) {
      if (Object.prototype.hasOwnProperty.call(merged, name)) duplicates.add(name)
      merged[name] = action
    }
  }
  const first = parsed[0].doc
  const weapon = obj(first.weapon) ?? {}
  const assets = obj(first.assets) ?? {}
  const ext = obj(first.ext) ?? {}
  const doc = {
    ...first,
    schemaVersion: 1,
    type: WEAPON_TYPE,
    generatedAt: new Date().toISOString(),
    assets: { ...assets, spritePath: typeof assets.spritePath === 'string' && assets.spritePath ? assets.spritePath : 'weapon.png' },
    weapon: { ...weapon, actions: merged },
    ext: { ...ext, mergedActionCount: Object.keys(merged).length, mergedFrom: files.map((file, i) => ({ fileName: file.fileName, actions: Object.keys(parsed[i].actions) })) },
  }
  return { json: JSON.stringify(doc, null, 2), actionCount: Object.keys(merged).length, duplicates: [...duplicates] }
}
