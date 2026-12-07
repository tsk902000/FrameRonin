import {
  clampCoord, clampInt, clampNumber, clampPosition, defaultPlacement, frameRefRect, makeId, pickAsset, POSITION_LIMIT,
  resolveTransform, round3, SCALE_MAX, SCALE_MIN, sourceFrameIndex,
} from './geometry'
import type {
  BrushStroke, CharacterActions, ComposeInput, OcclusionRect, Placement, ResolvedAsset, SheetAsset,
} from './types'

/** `layer_composer.json`: the editable project and the per-frame parameters for game engines. */
export const PROJECT_FORMAT = 'spritebook-layer-composer'
export const PROJECT_FILE = 'layer_composer.json'
const COMPATIBLE_TOOLS = new Set(['spritebook-smart-layer-composer', 'roninProLayerComposer'])
/** Same range as the rotation field of the transform panel. */
const ROTATION_LIMIT = 360

type Json = Record<string, unknown>

export interface ProjectMeta {
  cols: number
  rows: number
  actions: CharacterActions | null
  actionName: string
  outputCols: number
  fps: number
}

function extension(name: string, fallback: string): string {
  return (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? fallback).toLowerCase()
}

export function characterProjectPath(file: File): string {
  return `project/character.${extension(file.name, 'png')}`
}

export const ACTIONS_PROJECT_PATH = 'project/character_actions.json'

export function assetProjectPath(kind: 'weapon' | 'effect', asset: SheetAsset): string {
  return `project/${kind}s/${asset.id}.${extension(asset.sheet.file.name, 'png')}`
}

function assetDoc(kind: 'weapon' | 'effect', item: ResolvedAsset) {
  return {
    id: item.asset.id,
    name: item.asset.name,
    fileName: item.asset.sheet.file.name,
    projectFile: assetProjectPath(kind, item.asset),
    sheetWidth: item.asset.sheet.width,
    sheetHeight: item.asset.sheet.height,
    cols: item.grid.cols,
    rows: item.grid.rows,
    frameWidth: item.grid.frameW,
    frameHeight: item.grid.frameH,
    frameCount: item.grid.frameCount,
    frameMode: item.asset.frameMode,
  }
}

function transformDoc(p: Placement, item: ResolvedAsset, index: number, withOpacity: boolean) {
  const t = resolveTransform(p, item.grid.frameW, item.grid.frameH)
  const frame = sourceFrameIndex(index, item.grid.frameCount, item.asset.frameMode)
  return {
    visible: true,
    assetId: item.asset.id,
    frame: frame + 1,
    x: t.x,
    y: t.y,
    pivot: { x: t.pivotX, y: t.pivotY },
    rotationDeg: round3(t.rotationDeg),
    scale: t.scale,
    ...(withOpacity ? { opacity: round3(clampNumber(p.opacity, 0, 1)) } : {}),
  }
}

function occlusionDoc(p: Placement) {
  return {
    occlusionBehind: p.behind,
    occlusionRects: p.rects.map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) })),
    occlusionBrushStrokes: p.strokes.map(s => ({ size: Math.round(s.size), points: s.points.map(pt => ({ x: Math.round(pt.x), y: Math.round(pt.y) })) })),
  }
}

function frameDoc(input: ComposeInput, index: number) {
  const ref = input.frames[index]
  const placement = input.placements[index] ?? defaultPlacement()
  const effectPlacement = input.effectPlacements[index] ?? defaultPlacement()
  const weapon = pickAsset(placement, input.weapons)
  const effect = pickAsset(effectPlacement, input.effects)
  return {
    index: index + 1,
    characterSourceType: ref.kind,
    characterFrame: ref.kind === 'grid' ? ref.index + 1 : null,
    sourceRect: frameRefRect(ref, input.characterGrid),
    weapon: weapon ? transformDoc(placement, weapon, index, false) : { visible: false, assetId: null },
    effect: effect ? transformDoc(effectPlacement, effect, index, true) : { visible: false, assetId: null },
    ...occlusionDoc(placement),
  }
}

/** Serialises the whole composition; the same file reloads the project and drives engine imports. */
export function buildProjectJson(input: ComposeInput, meta: ProjectMeta): string {
  const clip = meta.actions?.clips.find(item => item.name === meta.actionName) ?? null
  const cols = Math.max(1, Math.min(meta.outputCols, input.frames.length))
  const { originX, originY, width, height, padding } = input.viewport
  const doc = {
    format: PROJECT_FORMAT,
    version: 1,
    tool: 'spritebook-smart-layer-composer',
    generatedAt: new Date().toISOString(),
    character: {
      fileName: input.character.file.name,
      projectFile: characterProjectPath(input.character.file),
      sheetWidth: input.character.width,
      sheetHeight: input.character.height,
      cols: meta.cols,
      rows: meta.rows,
      frameWidth: input.frameW,
      frameHeight: input.frameH,
      selectedFrameCount: input.frames.length,
      animationJsonFileName: meta.actions?.fileName ?? null,
      animationJsonProjectFile: meta.actions ? ACTIONS_PROJECT_PATH : null,
      selectedAnimation: clip ? { name: clip.name, frameCount: clip.frames.length, fps: meta.fps, loop: clip.loop ?? true } : null,
    },
    weapons: input.weapons.map(item => assetDoc('weapon', item)),
    effects: input.effects.map(item => assetDoc('effect', item)),
    output: {
      cols,
      rows: Math.ceil(input.frames.length / cols),
      fps: meta.fps,
      frameWidth: width,
      frameHeight: height,
      sourceFrameWidth: input.frameW,
      sourceFrameHeight: input.frameH,
      viewport: { originX, originY, offsetX: -originX, offsetY: -originY, padding },
      layerOrder: ['character', 'weapon', 'effect', 'occlusion'],
    },
    frames: input.frames.map((_, i) => frameDoc(input, i)),
  }
  return JSON.stringify(doc, null, 2)
}

function obj(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function readProjectDocument(raw: string): Json {
  if (raw.length > 8 * 1024 * 1024) throw new Error('PROJECT_TOO_LARGE')
  const doc = obj(JSON.parse(raw))
  const tool = typeof doc?.tool === 'string' ? doc.tool : ''
  if (!doc || (doc.format !== PROJECT_FORMAT && !COMPATIBLE_TOOLS.has(tool))) throw new Error('INVALID_PROJECT')
  if (!obj(doc.character)) throw new Error('NO_CHARACTER')
  return doc
}

export interface TransformPatch {
  x?: number
  y?: number
  pivotX?: number
  pivotY?: number
  rotation?: number
  scale?: number
  opacity?: number
  visible?: boolean
  assetId?: string | null
}

/** Reads `frames[i].weapon` / `frames[i].effect` transforms (pivot as `{x,y}`, rotation in degrees). */
export function transformPatch(frame: unknown, key: 'weapon' | 'effect'): TransformPatch | null {
  const value = obj(obj(frame)?.[key])
  if (!value) return null
  const pivot = obj(value.pivot)
  const scalePercent = num(value.scalePercent)
  const patch: TransformPatch = {
    x: num(value.x),
    y: num(value.y),
    pivotX: num(pivot?.x) ?? num(value.pivotX),
    pivotY: num(pivot?.y) ?? num(value.pivotY),
    rotation: num(value.rotationDeg) ?? num(value.rotation),
    scale: num(value.scale) ?? (scalePercent === undefined ? undefined : scalePercent / 100),
    opacity: num(value.opacity),
    visible: typeof value.visible === 'boolean' ? value.visible : undefined,
    assetId: typeof value.assetId === 'string' ? value.assetId : value.assetId === null ? null : undefined,
  }
  return Object.values(patch).every(item => item === undefined) ? null : patch
}

function pick<T>(value: T | undefined, fallback: T): T {
  return value === undefined ? fallback : value
}

/** Applies a loaded transform; positions and pivots are clamped like the editor fields. */
export function applyPatch(p: Placement, patch: TransformPatch | null): Placement {
  if (!patch) return p
  const hidden = patch.visible === false || patch.assetId === null
  return clampPosition({
    ...p,
    x: pick(patch.x, p.x),
    y: pick(patch.y, p.y),
    pivotX: pick(patch.pivotX, p.pivotX),
    pivotY: pick(patch.pivotY, p.pivotY),
    rotation: round3(clampNumber(pick(patch.rotation, p.rotation), -ROTATION_LIMIT, ROTATION_LIMIT)),
    scale: round3(clampNumber(pick(patch.scale, p.scale), SCALE_MIN, SCALE_MAX)),
    opacity: round3(clampNumber(pick(patch.opacity, p.opacity), 0, 1)),
    visible: hidden ? false : pick(patch.visible, p.visible),
    assetId: typeof patch.assetId === 'string' ? patch.assetId : p.assetId,
  })
}

function readRects(value: unknown): OcclusionRect[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 256).flatMap(entry => {
    const r = obj(entry)
    const x = num(r?.x), y = num(r?.y), w = num(r?.w) ?? num(r?.width), h = num(r?.h) ?? num(r?.height)
    if (x === undefined || y === undefined || !w || !h || w <= 0 || h <= 0) return []
    return [{ id: makeId('rect'), x: clampCoord(x), y: clampCoord(y), w: clampInt(w, 1, POSITION_LIMIT), h: clampInt(h, 1, POSITION_LIMIT) }]
  })
}

function readStrokes(value: unknown): BrushStroke[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 1024).flatMap(entry => {
    const s = obj(entry)
    if (!s || !Array.isArray(s.points)) return []
    const points = s.points.slice(0, 4096).flatMap(point => {
      const x = num(obj(point)?.x), y = num(obj(point)?.y)
      return x === undefined || y === undefined ? [] : [{ x: clampCoord(x), y: clampCoord(y) }]
    })
    return points.length ? [{ id: makeId('stroke'), size: clampInt(num(s.size) ?? 8, 1, 256), points }] : []
  })
}

/** Placements for every frame of a loaded project document. */
export function readPlacements(doc: Json): { placements: Placement[]; effectPlacements: Placement[] } {
  const frames = Array.isArray(doc.frames) ? doc.frames.slice(0, 2048) : []
  const placements = frames.map(frame => {
    const base = applyPatch(defaultPlacement(), transformPatch(frame, 'weapon'))
    const value = obj(frame)
    return { ...base, behind: value?.occlusionBehind === true, rects: readRects(value?.occlusionRects), strokes: readStrokes(value?.occlusionBrushStrokes) }
  })
  const effectPlacements = frames.map(frame => applyPatch(defaultPlacement(), transformPatch(frame, 'effect')))
  return { placements, effectPlacements }
}

/** "Load weapon placement JSON": per-frame weapon transforms from any layer_composer.json-like file. */
export function readWeaponTransforms(raw: string): (TransformPatch | null)[] {
  if (raw.length > 8 * 1024 * 1024) throw new Error('JSON_TOO_LARGE')
  const doc = obj(JSON.parse(raw))
  if (!doc || !Array.isArray(doc.frames)) throw new Error('NO_FRAMES')
  const patches = doc.frames.slice(0, 2048).map(frame => transformPatch(frame, 'weapon'))
  if (!patches.some(Boolean)) throw new Error('NO_WEAPON_TRANSFORMS')
  return patches
}
