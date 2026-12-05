import type { MotionData } from './npcMotion'

import standard from '../../../skills/frameronin-local/assets/hd2d/max-layouts.json'

function sequences(width: number, height: number) {
  const layout = Object.values(standard.layouts).find(item => item.width === width && item.height === height)
  if (!layout) throw new Error('Expected a complete Max+1 or Max+2 atlas')
  return layout.clips
}

export function maxMotionPrompt(width: number, height: number) {
  const positions = sequences(width, height).map(({ name, row, column, count }) =>
    `row ${row + 1}, columns ${column + 1}–${column + count}: ${name}`)
  return ['Use this standard Max animation layout (1-based grid coordinates; leave unlisted cells empty).', ...positions].join('\n')
}

export function maxMotionData(width: number, height: number): MotionData {
  return {
    version: 1, image: { file: 'character.png', width, height }, pivot: standard.pivot,
    animations: sequences(width, height).map(({ name, row, column, count }) => ({
      label: name, name, fps: standard.fps, loop: count > 1,
      frames: Array.from({ length: count }, (_, i) => ({
        x: (column + i) * standard.cellSize, y: row * standard.cellSize, width: standard.cellSize, height: standard.cellSize, duration: 1 / standard.fps,
      })),
    })),
  }
}
