import { automaticGrid, reduceCells } from './workflowPixelGrid'
import type { SequenceFrame } from './sequenceFrames'

export type SequenceGrid = 'off' | 'auto' | 'manual'
export const defaultSequenceOutput = { grid: 'off' as SequenceGrid, cell: 2, aa: false }

// Smooth diagonal stair steps without softening straight horizontal or vertical edges.
function smoothCorners(input: ImageData) {
  const { width, height, data } = input
  const output = new ImageData(new Uint8ClampedArray(data), width, height)
  const colors = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const center = y * width + x
      const up = center - width, down = center + width, left = center - 1, right = center + 1
      if (colors[up] === colors[down] || colors[left] === colors[right]) continue
      const adjacent = [up, right, down, left]
      for (let i = 0; i < 4; i++) {
        const a = adjacent[i], b = adjacent[(i + 1) % 4]
        if (colors[a] !== colors[b] || colors[a] === colors[center]) continue
        const original = center * 4, neighbor = a * 4
        const alpha = 3 * data[original + 3] + data[neighbor + 3]
        for (let channel = 0; channel < 3; channel++)
          output.data[original + channel] = alpha ? (3 * data[original + channel] * data[original + 3] + data[neighbor + channel] * data[neighbor + 3]) / alpha : 0
        output.data[original + 3] = alpha / 4
        break
      }
    }
  }
  return output
}

export function sequenceOutput(frames: SequenceFrame[], grid: SequenceGrid, cellSize: number, aa: boolean) {
  if (!frames.length || (grid === 'off' && !aa)) return frames
  function pixels(canvas: HTMLCanvasElement) {
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  }
  // One sampling scale for the whole animation keeps frame dimensions and anchors consistent.
  const size = grid === 'auto' ? automaticGrid(pixels(frames[0].canvas), 16) : grid === 'manual' ? cellSize : 1
  return frames.map(frame => {
    const cells = reduceCells(pixels(frame.canvas), size)
    const result = aa ? smoothCorners(cells) : cells
    const canvas = document.createElement('canvas')
    canvas.width = result.width
    canvas.height = result.height
    canvas.getContext('2d')!.putImageData(result, 0, 0)
    return { ...frame, canvas }
  })
}
