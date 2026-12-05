import type { EditorDoc } from '../../../lib/fineEditor/document'

/** Per-ImageData canvases so unchanged layers are uploaded once and composited with drawImage. */
const layerCanvases = new WeakMap<ImageData, HTMLCanvasElement>()

function canvasFor(pixels: ImageData): HTMLCanvasElement {
  const cached = layerCanvases.get(pixels)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = pixels.width
  canvas.height = pixels.height
  canvas.getContext('2d')?.putImageData(pixels, 0, 0)
  layerCanvases.set(pixels, canvas)
  return canvas
}

export interface LiveLayer {
  layerId: string
  pixels: ImageData
}

let liveCanvas: HTMLCanvasElement | null = null

/** Draws the visible layers bottom → top; `live` replaces the active layer while a stroke is in progress. */
export function drawDoc(target: HTMLCanvasElement, doc: EditorDoc, live: LiveLayer | null): void {
  if (target.width !== doc.width) target.width = doc.width
  if (target.height !== doc.height) target.height = doc.height
  const ctx = target.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, doc.width, doc.height)
  for (const layer of doc.layers) {
    if (!layer.visible) continue
    if (live && live.layerId === layer.id) {
      liveCanvas ??= document.createElement('canvas')
      liveCanvas.width = live.pixels.width
      liveCanvas.height = live.pixels.height
      liveCanvas.getContext('2d')?.putImageData(live.pixels, 0, 0)
      ctx.drawImage(liveCanvas, 0, 0)
    } else ctx.drawImage(canvasFor(layer.pixels), 0, 0)
  }
}
