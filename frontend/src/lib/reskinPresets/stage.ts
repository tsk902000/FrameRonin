/**
 * Puts compact preset frames (the original mannequin or a reskin result) back into the preset's stage layout
 * and adds the separate effect layer, then packs character, effect and composite sheets with a clip map.
 */
import JSZip from 'jszip'
import { drawStageEffects } from './effects'
import { compactSize, hasEffects, presetRows, type MannequinPreset } from './presets'
import { newCanvas, renderCompactSheet } from './render'

export const STAGE_SIDE_LIMIT = 16384
export const STAGE_PIXEL_LIMIT = 32_000_000
export const PRESET_CLIPS_FORMAT = 'spritebook-mannequin-preset'

export interface StageLayers {
  character: HTMLCanvasElement
  effect: HTMLCanvasElement | null
  composite: HTMLCanvasElement
  factor: number
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  return ctx
}

/** Top-left (1× stage pixels) where frame `index` of the compact grid, in reading order, is placed. */
export function stageOrigin(preset: MannequinPreset, index: number): { x: number; y: number } {
  const column = index % preset.columns, row = Math.floor(index / preset.columns)
  return { x: column * preset.stage.cellWidth + preset.stage.offset.x, y: row * preset.stage.cellHeight + preset.stage.offset.y }
}

export function checkStageSize(preset: MannequinPreset, factor: number): void {
  const width = Math.round(preset.stage.width * factor), height = Math.round(preset.stage.height * factor)
  if (!(factor > 0) || Math.max(width, height) > STAGE_SIDE_LIMIT || width * height > STAGE_PIXEL_LIMIT) {
    throw new Error(`Stage sheet ${width} × ${height} px exceeds ${STAGE_SIDE_LIMIT} px / 32 MP. Choose a smaller reskin scale.`)
  }
}

/** Effect layer at `factor`, drawn at 1× and enlarged with nearest-neighbour sampling so it stays hard-edged. */
function effectLayer(preset: MannequinPreset, factor: number): HTMLCanvasElement | null {
  if (!hasEffects(preset)) return null
  const base = newCanvas(preset.stage.width, preset.stage.height)
  drawStageEffects(context(base), preset)
  if (factor === 1) return base
  const scaled = newCanvas(Math.round(preset.stage.width * factor), Math.round(preset.stage.height * factor))
  context(scaled).drawImage(base, 0, 0, scaled.width, scaled.height)
  return scaled
}

/**
 * Compose the stage. `frames` are compact cells in reading order, each `(cell + 2 × margin) × factor` pixels
 * (Complex → HD adds a margin around every source cell).
 */
export function stageLayers(preset: MannequinPreset, frames: readonly CanvasImageSource[], factor: number, margin = 0): StageLayers {
  checkStageSize(preset, factor)
  const limit = preset.columns * presetRows(preset)
  if (frames.length > limit) throw new Error(`Expected at most ${limit} frames, got ${frames.length}`)
  const character = newCanvas(Math.round(preset.stage.width * factor), Math.round(preset.stage.height * factor))
  const ctx = context(character)
  frames.forEach((frame, index) => {
    const { x, y } = stageOrigin(preset, index)
    ctx.drawImage(frame, Math.round((x - margin) * factor), Math.round((y - margin) * factor))
  })
  const effect = effectLayer(preset, factor)
  const composite = newCanvas(character.width, character.height)
  const out = context(composite)
  out.drawImage(character, 0, 0)
  if (effect) out.drawImage(effect, 0, 0)
  return { character, effect, composite, factor }
}

/** Split the compact sheet into per-cell canvases in reading order. */
export function sliceCompact(preset: MannequinPreset, sheet: CanvasImageSource): HTMLCanvasElement[] {
  return Array.from({ length: preset.columns * presetRows(preset) }, (_, index) => {
    const cell = newCanvas(preset.cellWidth, preset.cellHeight)
    context(cell).drawImage(sheet, -(index % preset.columns) * preset.cellWidth, -Math.floor(index / preset.columns) * preset.cellHeight)
    return cell
  })
}

export interface PresetClipMap {
  format: string
  version: 1
  preset: string
  fps: number
  scale: number
  compact: { width: number; height: number; cellWidth: number; cellHeight: number; columns: number; rows: number }
  stage: { width: number; height: number; cellWidth: number; cellHeight: number; offset: { x: number; y: number }; effectLayer: boolean }
  clips: { name: string; label: string; row: number; frames: number; loop: boolean; facing: string; prop: string | null }[]
}

export function presetClipMap(preset: MannequinPreset, scale = 1): PresetClipMap {
  const size = compactSize(preset)
  const s = (value: number) => Math.round(value * scale)
  return {
    format: PRESET_CLIPS_FORMAT, version: 1, preset: preset.id, fps: preset.fps, scale,
    compact: { width: s(size.width), height: s(size.height), cellWidth: s(preset.cellWidth), cellHeight: s(preset.cellHeight), columns: preset.columns, rows: presetRows(preset) },
    stage: { width: s(preset.stage.width), height: s(preset.stage.height), cellWidth: s(preset.stage.cellWidth), cellHeight: s(preset.stage.cellHeight),
      offset: { x: s(preset.stage.offset.x), y: s(preset.stage.offset.y) }, effectLayer: hasEffects(preset) },
    clips: preset.clips.map((clip, row) => ({ name: clip.id, label: clip.names.en, row, frames: clip.frames, loop: clip.loop, facing: clip.facing, prop: clip.prop ?? null })),
  }
}

function pngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}

/** ZIP of stage character, effect and composite sheets plus the clip map. */
export async function stageZip(preset: MannequinPreset, layers: StageLayers, compact?: HTMLCanvasElement): Promise<Blob> {
  const zip = new JSZip()
  const base = preset.id
  if (compact) zip.file(`${base}-compact.png`, await pngBlob(compact))
  zip.file(`${base}-stage-character.png`, await pngBlob(layers.character))
  if (layers.effect) zip.file(`${base}-stage-effect.png`, await pngBlob(layers.effect))
  zip.file(`${base}-stage.png`, await pngBlob(layers.composite))
  zip.file(`${base}-clips.json`, JSON.stringify(presetClipMap(preset, layers.factor), null, 2))
  return zip.generateAsync({ type: 'blob' })
}

/** The original mannequin source: compact sheet, stage layers and clip map. */
export async function presetSourceZip(preset: MannequinPreset): Promise<Blob> {
  const compact = renderCompactSheet(preset)
  return stageZip(preset, stageLayers(preset, sliceCompact(preset, compact), 1), compact)
}
