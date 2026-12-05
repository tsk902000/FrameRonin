import JSZip from 'jszip'
import { defaultPlacement, gridCell, pickAsset, resolveTransform, round3, safeSlug, sourceFrameIndex } from './geometry'
import {
  GODOT_LAYERS, godotProjectFile, LAYER_COMPOSITE_SCRIPT, layerCompositeScene, layerSpriteFrames, previewScene,
  weaponCompositeScene, type GodotLayer, type LayerAnimation,
} from './godot'
import {
  ACTIONS_PROJECT_PATH, assetProjectPath, buildProjectJson, characterProjectPath, PROJECT_FILE, type ProjectMeta,
} from './project'
import {
  canvasPng, gridFrame, renderedSheet, renderSheets, sheetFrame, type LayerName, type RenderedSheets,
} from './render'
import type { ComposeInput, ResolvedAsset } from './types'
import { buildWeaponJson } from './weaponLibrary'

function pad(index: number): string {
  return String(index + 1).padStart(4, '0')
}

function zipBlob(zip: JSZip): Promise<Blob> {
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

/** Source files so a downloaded ZIP can be loaded again as a project. */
export function addProjectSources(zip: JSZip, input: ComposeInput, meta: ProjectMeta): void {
  zip.file(characterProjectPath(input.character.file), input.character.file)
  if (meta.actions) zip.file(ACTIONS_PROJECT_PATH, meta.actions.text)
  for (const item of input.weapons) zip.file(assetProjectPath('weapon', item.asset), item.asset.sheet.file)
  for (const item of input.effects) zip.file(assetProjectPath('effect', item.asset), item.asset.sheet.file)
  zip.file(PROJECT_FILE, buildProjectJson(input, meta))
}

/** Encodes one frame at a time, cut from the layer sheet, so only one frame canvas is alive. */
async function addFrames(zip: JSZip, rendered: RenderedSheets, layer: LayerName): Promise<void> {
  for (let i = 0; i < rendered.frameCount; i++) zip.file(`frames/${layer}/${layer}_${pad(i)}.png`, await canvasPng(sheetFrame(rendered, layer, i)))
}

function presentLayers(input: ComposeInput): GodotLayer[] {
  return GODOT_LAYERS.filter(layer => layer === 'character' || (layer === 'effect' ? input.effects.length > 0 : input.weapons.length > 0))
}

/** Per-layer sheets and per-frame layer PNGs (character, weapon, effect, occlusion) plus the composite. */
export async function buildLayersZip(input: ComposeInput, meta: ProjectMeta, columns: number): Promise<Blob> {
  const layers: LayerName[] = [...presentLayers(input), 'composite']
  const rendered = await renderSheets(input, columns, layers)
  const zip = new JSZip()
  for (const layer of layers) {
    zip.file(`${layer}_layer_sheet.png`, await canvasPng(renderedSheet(rendered, layer)))
    await addFrames(zip, rendered, layer)
  }
  addProjectSources(zip, input, meta)
  return zipBlob(zip)
}

export async function buildCompositeZip(input: ComposeInput, meta: ProjectMeta, columns: number): Promise<Blob> {
  const rendered = await renderSheets(input, columns, ['composite'])
  const zip = new JSZip()
  zip.file('composite_sheet.png', await canvasPng(renderedSheet(rendered, 'composite')))
  await addFrames(zip, rendered, 'composite')
  addProjectSources(zip, input, meta)
  return zipBlob(zip)
}

function animationOf(input: ComposeInput, meta: ProjectMeta, rendered: RenderedSheets): LayerAnimation {
  const clip = meta.actions?.clips.find(item => item.name === meta.actionName)
  return {
    action: (clip?.name ?? meta.actionName).trim() || 'sequence',
    fps: meta.fps,
    loop: clip?.loop ?? true,
    frameCount: input.frames.length,
    columns: rendered.columns,
    viewport: input.viewport,
  }
}

async function addWeaponScene(zip: JSZip, input: ComposeInput, frame: number): Promise<boolean> {
  const placement = input.placements[frame] ?? defaultPlacement()
  const picked = pickAsset(placement, input.weapons)
  if (!picked) return false
  const source = sourceFrameIndex(frame, picked.grid.frameCount, picked.asset.frameMode)
  const t = resolveTransform(placement, picked.grid.frameW, picked.grid.frameH)
  zip.file('weapon/weapon_frame.png', await canvasPng(gridFrame(picked.asset.sheet, picked.grid, source)))
  zip.file('weapon/WeaponComposite.tscn', weaponCompositeScene(t, 'res://weapon/weapon_frame.png'))
  return true
}

/**
 * Godot 4 project: one SpriteFrames per layer, a combined synced scene and the current frame's weapon scene.
 * Layer sheets gain columns when needed so each texture stays within MAX_SHEET_SIDE.
 */
export async function buildGodotZip(input: ComposeInput, meta: ProjectMeta, columns: number, currentFrame: number): Promise<Blob> {
  const layers = presentLayers(input)
  const rendered = await renderSheets(input, columns, layers)
  const zip = new JSZip()
  const anim = animationOf(input, meta, rendered)
  for (const layer of layers) {
    zip.file(`layers/${layer}.png`, await canvasPng(renderedSheet(rendered, layer)))
    zip.file(`layers/${layer}.tres`, layerSpriteFrames(anim, `res://layers/${layer}.png`))
  }
  zip.file('LayerComposite.tscn', layerCompositeScene(anim, layers))
  zip.file('layer_composite.gd', LAYER_COMPOSITE_SCRIPT)
  zip.file('preview.tscn', previewScene(input.viewport))
  zip.file('project.godot', godotProjectFile(`FrameRonin ${anim.action}`))
  await addWeaponScene(zip, input, currentFrame)
  addProjectSources(zip, input, meta)
  return zipBlob(zip)
}

function effectsJson(input: ComposeInput, meta: ProjectMeta): string {
  const frames = input.frames.map((_, i) => {
    const placement = input.effectPlacements[i] ?? defaultPlacement()
    const picked = pickAsset(placement, input.effects)
    if (!picked) return { index: i + 1, visible: false, assetId: null }
    const source = sourceFrameIndex(i, picked.grid.frameCount, picked.asset.frameMode)
    const t = resolveTransform(placement, picked.grid.frameW, picked.grid.frameH)
    return {
      index: i + 1, visible: true, assetId: picked.asset.id, sourceFrame: source + 1,
      sourceImage: `effects/${picked.asset.id}_${pad(source)}.png`, sheetSourceRect: gridCell(picked.grid, source),
      transform: { x: t.x, y: t.y, pivotX: t.pivotX, pivotY: t.pivotY, rotationDeg: round3(t.rotationDeg), scale: t.scale, opacity: round3(placement.opacity) },
    }
  })
  const action = meta.actionName.trim() || 'sequence'
  return JSON.stringify({
    schemaVersion: 1,
    type: 'ronin_one_image_weapon_effects',
    tool: 'frameronin-smart-layer-composer',
    generatedAt: new Date().toISOString(),
    assets: { weaponJsonPath: 'weapon.json', frameDirectory: 'effects' },
    effects: {
      sources: input.effects.map(item => ({ assetId: item.asset.id, name: item.asset.name, cols: item.grid.cols, rows: item.grid.rows, frameWidth: item.grid.frameW, frameHeight: item.grid.frameH, frameMode: item.asset.frameMode })),
      actions: { [action]: { fps: meta.fps, frames } },
    },
  }, null, 2)
}

/** A weapon library entry: the weapon sheet, weapon.json and (when present) effect frames with effects.json. */
export async function buildWeaponLibraryZip(input: ComposeInput, meta: ProjectMeta, weapon: ResolvedAsset): Promise<{ blob: Blob; folder: string }> {
  const folder = safeSlug(weapon.asset.name, 'weapon')
  const zip = new JSZip()
  const dir = zip.folder(folder) ?? zip
  const spritePath = `weapon.${(/\.([a-z0-9]{2,5})$/i.exec(weapon.asset.sheet.file.name)?.[1] ?? 'png').toLowerCase()}`
  const clip = meta.actions?.clips.find(item => item.name === meta.actionName)
  dir.file(spritePath, weapon.asset.sheet.file)
  dir.file('weapon.json', buildWeaponJson({ compose: input, weapon, actionName: meta.actionName, fps: meta.fps, loop: clip?.loop ?? true, spritePath }))
  if (input.effects.length) {
    for (const item of input.effects) {
      for (let i = 0; i < item.grid.frameCount; i++) dir.file(`effects/${item.asset.id}_${pad(i)}.png`, await canvasPng(gridFrame(item.asset.sheet, item.grid, i)))
    }
    dir.file('effects.json', effectsJson(input, meta))
  }
  return { blob: await zipBlob(zip), folder }
}
