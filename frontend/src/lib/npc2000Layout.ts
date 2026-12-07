import layout from '../../../skills/spritebook-local/assets/hd2d/full-action-2000.json'
import { OCTOPATH_HD2D_SHEET_STYLE } from './hd2dStyle'
import type { MotionData } from './npcMotion'
import { MANNEQUIN_PRESETS } from './reskinPresets/presets'
import { canvasPng, renderCompactSheet } from './reskinPresets/render'

/** The fixed, original Full Action 2000 layout shared with `render.py --workflow npc2000`. */
export const NPC2000_LAYOUT = layout
export const NPC2000_GUIDE_NAME = 'full-action-2000-guide.png'
/** Results within this relative aspect difference of the layout get its animation data automatically. */
const ASPECT_TOLERANCE = 0.03

/** Row-by-row instructions for the agent; `guide` says the last reference is the mannequin pose guide. */
export function npc2000Prompt(guide: boolean): string {
  const { columns, rows, cellSize, clips } = NPC2000_LAYOUT
  const lines = [
    `Create an HD-2D full-action character atlas: exactly ${columns} columns and ${rows} rows of equal square cells (${columns * cellSize}×${rows * cellSize} px at ${cellSize} px per cell). One action per row, frames left to right from column 1 in time order. Use these 1-based row and column ranges and leave unlisted cells empty. Keep identity, scale and footing consistent, with every complete pose inside its own cell.`,
    OCTOPATH_HD2D_SHEET_STYLE,
    ...clips.map(clip => `Row ${clip.row + 1}, columns 1–${clip.count}: ${clip.prompt}.`),
  ]
  if (guide) lines.push('The last reference is a mannequin pose guide in this exact layout. Match its poses and cell positions, but draw the referenced character, not the mannequin.')
  return lines.join('\n')
}

function span(index: number, count: number, total: number): [number, number] {
  const start = Math.floor(index * total / count)
  return [start, Math.floor((index + 1) * total / count) - start]
}

/** True when a sheet can carry the layout's cells (at least one pixel per cell). */
export function fitsNpc2000(width: number, height: number): boolean {
  return width >= NPC2000_LAYOUT.columns && height >= NPC2000_LAYOUT.rows
}

/** True when a sheet has the layout's proportions, so its cells line up with the fixed rows and columns. */
export function matchesNpc2000(width: number, height: number): boolean {
  const target = NPC2000_LAYOUT.columns / NPC2000_LAYOUT.rows
  return fitsNpc2000(width, height) && Math.abs(width / height - target) / target <= ASPECT_TOLERANCE
}

/** animation-data.json for a sheet of any size: cells split like the CLI, durations and pivot from the layout. */
export function npc2000MotionData(width: number, height: number): MotionData {
  const { columns, rows, cellSize, fps, pivot, clips } = NPC2000_LAYOUT
  if (!fitsNpc2000(width, height)) throw new Error(`The sheet must be at least ${columns} × ${rows} px`)
  const animations = clips.map(clip => {
    const [y, cellHeight] = span(clip.row, rows, height)
    const hold = 'holdLast' in clip ? clip.holdLast : undefined
    return {
      name: clip.name, label: clip.label, fps, loop: clip.loop,
      frames: Array.from({ length: clip.count }, (_, column) => {
        const [x, cellWidth] = span(column, columns, width)
        return { x, y, width: cellWidth, height: cellHeight, duration: column === clip.count - 1 && hold ? hold : 1 / fps }
      }),
    }
  })
  const [, firstWidth] = span(0, columns, width)
  const [, firstHeight] = span(0, rows, height)
  return {
    version: 1, image: { file: 'result.png', width, height },
    pivot: { x: Math.floor(pivot.x * firstWidth / cellSize), y: Math.floor(pivot.y * firstHeight / cellSize) }, animations,
  }
}

/** The original mannequin pose guide drawn from the 'full-action' preset (704 × 1216, transparent). */
export function npc2000Guide(): Promise<File> {
  return canvasPng(renderCompactSheet(MANNEQUIN_PRESETS['full-action']), NPC2000_GUIDE_NAME)
}
