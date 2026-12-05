// Tool model shared by the Terrain Editor and its tool panel.
import type { Brush } from '../lib/terrain'
import { PAINT_BRUSHES, type PaintBrush, type Rgb } from '../lib/terrainPaint'
import type { PlantBrushKind } from '../lib/terrainPlants'

/** Sculpt and paint brushes, the plant (vegetation and props) brush and the region rectangle. */
export type TerrainTool = Brush | PaintBrush | 'plant' | 'region'
export const SCULPT_BRUSHES: readonly Brush[] = ['raise', 'lower', 'smooth', 'flatten']

export function isPaintTool(tool: TerrainTool): tool is PaintBrush {
  return (PAINT_BRUSHES as readonly string[]).includes(tool)
}

export interface ToolSettings {
  tool: TerrainTool
  radius: number
  strength: number
  target: number
  slot: number
  /** Tint colour as #rrggbb. */
  color: string
  erase: boolean
  /** What the plant brush places (or erases). */
  plantKind: PlantBrushKind
  /** Plants per 100 m² the plant brush settles at. */
  plantDensity: number
}

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'raise', radius: 5, strength: 20, target: 50, slot: 3, color: '#b0503c', erase: false, plantKind: 'mixed', plantDensity: 3,
}

export const hexToRgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) || 0) as Rgb
export const rgbToHex = (rgb: readonly number[]): string => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
