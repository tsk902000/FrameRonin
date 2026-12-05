/** Quick Reskin glue: preset sheets as reskin sources, and recognising preset results for the stage export. */
import { prepareReskinSource, type ReskinResult, type ReskinSource } from '../reskin'
import { presetByFileName, presetFileName, presetRows, type MannequinPreset } from './presets'
import { canvasPng, renderCompactSheet } from './render'

/** Render the compact mannequin sheet and prepare it as a grid source that keeps every cell (empty ones included). */
export async function presetReskinSource(preset: MannequinPreset, remainingFrames: number, maxCell: number): Promise<ReskinSource> {
  if (preset.cellWidth > maxCell || preset.cellHeight > maxCell) {
    throw new Error(`${preset.names.en}: ${preset.cellWidth} × ${preset.cellHeight} px cells exceed ${maxCell} px`)
  }
  const file = await canvasPng(renderCompactSheet(preset), presetFileName(preset.id))
  const source = await prepareReskinSource(file, preset.columns, presetRows(preset), remainingFrames, undefined, maxCell)
  return { ...source, delays: source.delays.map(() => Math.round(1000 / preset.fps)) }
}

export interface PresetResult {
  preset: MannequinPreset
  /** Output pixels per source pixel. */
  factor: number
  /** Transparent margin (source pixels) that Complex → HD added around each cell. */
  margin: number
}

/** The preset a reskin result came from, with its scale and margin, or null for other sources. */
export function presetResult(result: ReskinResult): PresetResult | null {
  const preset = presetByFileName(result.source.file.name)
  if (!preset || result.source.columns !== preset.columns || result.source.rows !== presetRows(preset)) return null
  const margin = (result.source.width - preset.cellWidth) / 2
  const frame = result.frames[0]?.canvas
  if (!frame || margin < 0 || !Number.isInteger(margin)) return null
  const factor = frame.width / result.source.width
  return factor > 0 ? { preset, factor, margin } : null
}
