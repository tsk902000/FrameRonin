import { canvasFile, context2d, newCanvas } from '../spriteCanvas'
import { sheetAspect, type ParallaxSettings } from './prompt'
import type { LayerSpec } from './types'

const GUIDE_WIDTH = 768
const BACKDROP = '#8a8a8a'
/** Share of a standing layer's height that its outline rises and falls by. */
const RELIEF = 0.35
/** Shapes of a floating layer shown across the strip. */
const FLOATERS = 4

function luminance(hex: string): number {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return (((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114) / 255
}

/** An outline height from 0 to 1 along the strip (`t` from 0 to 1) that ends where it starts, as a repeating layer must. */
function relief(t: number, index: number): number {
  const phase = index * 2.3
  return 0.5 + 0.3 * Math.sin(Math.PI * 2 * 3 * t + phase) + 0.2 * Math.sin(Math.PI * 2 * 5 * t + phase * 2)
}

/**
 * Layout guide sent as Reference 1: the sheet's strips, with a grey shape in each showing how much of the strip its
 * layer covers. A backdrop fills its strip, a standing layer rises from the bottom edge to its height, and a floating
 * layer hangs in the middle. It has no lines or borders a model could copy.
 */
export async function renderParallaxGuide(layers: readonly LayerSpec[], settings: ParallaxSettings): Promise<File> {
  const [across, down] = sheetAspect(layers.length)
  const strip = Math.round(GUIDE_WIDTH * down / across / layers.length)
  const canvas = newCanvas(GUIDE_WIDTH, strip * layers.length)
  const ctx = context2d(canvas)
  const shape = luminance(settings.background) > 0.5 ? '#555555' : '#aaaaaa'
  layers.forEach((layer, index) => {
    const top = index * strip
    ctx.fillStyle = layer.kind === 'fill' ? BACKDROP : settings.background
    ctx.fillRect(0, top, GUIDE_WIDTH, strip)
    if (layer.kind === 'fill') return
    ctx.fillStyle = shape
    if (layer.kind === 'float') {
      for (let k = 0; k < FLOATERS; k++) {
        ctx.beginPath()
        ctx.ellipse(GUIDE_WIDTH * (k + 0.5) / FLOATERS, top + strip * (0.5 + 0.08 * Math.sin(k * 2.1 + index)), GUIDE_WIDTH / FLOATERS * 0.32, strip * 0.16, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      return
    }
    ctx.beginPath()
    ctx.moveTo(0, top + strip)
    for (let x = 0; x <= GUIDE_WIDTH; x += 4) ctx.lineTo(x, top + strip * (1 - layer.rise * (1 - RELIEF + RELIEF * relief(x / GUIDE_WIDTH, index))))
    ctx.lineTo(GUIDE_WIDTH, top + strip)
    ctx.closePath()
    ctx.fill()
  })
  return canvasFile(canvas, `layout-guide-${layers.length}-strips.png`)
}
