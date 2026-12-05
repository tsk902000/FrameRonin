import { checkCanvasSize, type SequenceFrame } from './sequenceFrames'

/** RGBA copy of a frame canvas. */
export function frameImage(frame: SequenceFrame): ImageData {
  const { width, height } = frame.canvas
  return frame.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height)
}

export function imageCanvas(image: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas
}

/** New frames whose pixels come from `transform`; order, delays and source indices are kept. */
export function mapFramePixels(frames: readonly SequenceFrame[], transform: (image: ImageData, index: number) => ImageData): SequenceFrame[] {
  return frames.map((frame, index) => ({ ...frame, canvas: imageCanvas(transform(frameImage(frame), index)), edited: true }))
}

/** Same as mapFramePixels, but every image is prepared together (shared palettes, global statistics). */
export function mapAllFramePixels(frames: readonly SequenceFrame[], transform: (images: ImageData[]) => ImageData[]): SequenceFrame[] {
  const images = transform(frames.map(frameImage))
  if (images.length !== frames.length) throw new Error('Frame count changed')
  return frames.map((frame, index) => ({ ...frame, canvas: imageCanvas(images[index]!), edited: true }))
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png'))
}

/**
 * Rebuilds the source grid (columns × rows) from edited frames, each written back to its source cell,
 * so an archived result can be reopened with the same frame mapping.
 */
export async function editedSheetFile(frames: readonly SequenceFrame[], columns: number, rows: number, name: string): Promise<File> {
  if (!frames.length) throw new Error('No frames')
  const width = Math.max(...frames.map(frame => frame.canvas.width))
  const height = Math.max(...frames.map(frame => frame.canvas.height))
  checkCanvasSize(width * columns, height * rows)
  const sheet = document.createElement('canvas')
  sheet.width = width * columns
  sheet.height = height * rows
  const context = sheet.getContext('2d')!
  for (const frame of frames) {
    const cell = frame.sourceIndex
    if (cell === undefined || cell < 0 || cell >= columns * rows) throw new Error('Frame without a source cell')
    context.drawImage(frame.canvas, (cell % columns) * width, Math.floor(cell / columns) * height)
  }
  const blob = await canvasBlob(sheet)
  return new File([blob], name.replace(/\.[^.]+$/, '') + '-edited.png', { type: 'image/png' })
}

/** Nearest-neighbour resize used when a rebuilt frame must keep the current frame size. */
export function resizeNearest(image: ImageData, width: number, height: number): ImageData {
  if (image.width === width && image.height === height) return image
  const out = new Uint32Array(width * height)
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height)
  for (let y = 0; y < height; y++) {
    const row = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / height)) * image.width
    for (let x = 0; x < width; x++) out[y * width + x] = src[row + Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / width))]!
  }
  return new ImageData(new Uint8ClampedArray(out.buffer), width, height)
}
