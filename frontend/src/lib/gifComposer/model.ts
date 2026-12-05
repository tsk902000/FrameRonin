import { createGifWriter } from '../sequenceFrames'

/** Multi-layer GIF composition: layers on independent timelines drawn onto a fixed canvas. */

export const MAX_LAYERS = 16
export const MAX_SOURCE_FRAMES = 600
export const MAX_EXPORT_FRAMES = 1200
export const MAX_FRAME_SIDE = 4096
export const MAX_FRAME_PIXELS = 4 * 1024 * 1024
export const MAX_TOTAL_PIXELS = 24 * 1024 * 1024
export const MAX_FILE_BYTES = 30 * 1024 * 1024
export const MAX_EXPORT_PIXELS = 150 * 1024 * 1024
export const MIN_DURATION_MS = 20
export const MAX_DURATION_MS = 60_000

export type LayerSourceKind = 'gif' | 'sequence' | 'sheet'
export type LayerEnding = 'loop' | 'hold' | 'hide'

export interface ComposerFrame {
  canvas: HTMLCanvasElement
  /** Display time in milliseconds at 100% speed. */
  delay: number
  name: string
}

export interface ComposerLayer {
  id: string
  name: string
  kind: LayerSourceKind
  /** Layer box (largest frame); smaller frames are centred in it. */
  width: number
  height: number
  frames: ComposerFrame[]
  x: number
  y: number
  /** 1 = 100%. */
  scale: number
  rotation: number
  opacity: number
  /** Playback speed in percent. */
  speed: number
  /** Delay before the layer appears, in milliseconds. */
  start: number
  ending: LayerEnding
  visible: boolean
}

export interface ComposerSettings {
  width: number
  height: number
  fps: number
  /** Used when `followLongest` is off. */
  duration: number
  followLongest: boolean
  transparent: boolean
  background: string
  loop: boolean
}

export interface ExportTimeline {
  times: number[]
  delays: number[]
  duration: number
}

export function defaultSettings(): ComposerSettings {
  return { width: 512, height: 512, fps: 10, duration: 1000, followLongest: true, transparent: true, background: '#ffffff', loop: true }
}

export function newLayer(id: string, name: string, kind: LayerSourceKind, frames: ComposerFrame[]): ComposerLayer {
  const width = Math.max(1, ...frames.map(frame => frame.canvas.width))
  const height = Math.max(1, ...frames.map(frame => frame.canvas.height))
  return { id, name, kind, width, height, frames, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, speed: 100, start: 0, ending: 'loop', visible: true }
}

export function layerPixels(layer: Pick<ComposerLayer, 'frames'>): number {
  return layer.frames.reduce((sum, frame) => sum + frame.canvas.width * frame.canvas.height, 0)
}

/** One pass through the layer's frames, in milliseconds. */
export function layerDuration(layer: Pick<ComposerLayer, 'frames' | 'speed'>): number {
  return (layer.frames.reduce((sum, frame) => sum + frame.delay, 0) * 100) / Math.max(1, layer.speed)
}

/** Source frame shown at `time` (ms), or -1 when the layer is not shown. Visibility is not considered. */
export function frameAt(layer: ComposerLayer, time: number): number {
  if (time < layer.start || !layer.frames.length) return -1
  const total = layer.frames.reduce((sum, frame) => sum + frame.delay, 0)
  let local = ((time - layer.start) * layer.speed) / 100
  if (local >= total) {
    if (layer.ending === 'hide') return -1
    if (layer.ending === 'hold') return layer.frames.length - 1
    local %= total
  }
  let elapsed = 0
  for (let i = 0; i < layer.frames.length; i++) {
    elapsed += layer.frames[i].delay
    if (local < elapsed) return i
  }
  return layer.frames.length - 1
}

export function compositionDuration(layers: readonly ComposerLayer[], settings: ComposerSettings): number {
  if (!settings.followLongest) return settings.duration
  const ends = layers.filter(layer => layer.visible).map(layer => layer.start + layerDuration(layer))
  return Math.min(MAX_DURATION_MS, Math.max(100, ...ends))
}

/** Output frame times quantised to GIF centiseconds; a last frame shorter than 20 ms is dropped. */
export function exportTimeline(duration: number, fps: number): ExportTimeline {
  if (!Number.isFinite(duration) || duration < MIN_DURATION_MS || duration > MAX_DURATION_MS || !Number.isFinite(fps) || fps < 1 || fps > 50) {
    throw new Error('DURATION_OR_FPS')
  }
  const total = Math.round(duration / 10) * 10
  const count = Math.ceil((total * fps) / 1000)
  if (count > MAX_EXPORT_FRAMES) throw new Error('TOO_MANY_FRAMES')
  const times = Array.from({ length: count }, (_, i) => Math.round((i * 1000) / fps / 10) * 10)
  if (times.length > 1 && total - times[times.length - 1] < 20) times.pop()
  return { times, delays: times.map((time, i) => (times[i + 1] ?? total) - time), duration: total }
}

/** Draws the composition at `time`; `layers[0]` is the top layer. */
export function drawComposition(canvas: HTMLCanvasElement, layers: readonly ComposerLayer[], settings: ComposerSettings, time: number): void {
  if (canvas.width !== settings.width) canvas.width = settings.width
  if (canvas.height !== settings.height) canvas.height = settings.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!settings.transparent) {
    ctx.fillStyle = settings.background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingEnabled = false
  for (const layer of [...layers].reverse()) {
    const index = layer.visible ? frameAt(layer, time) : -1
    if (index < 0) continue
    const image = layer.frames[index].canvas
    // Rotate and scale about the layer box centre; whole-pixel offsets keep unrotated pixel art crisp.
    const left = -layer.width / 2 + Math.floor((layer.width - image.width) / 2)
    const top = -layer.height / 2 + Math.floor((layer.height - image.height) / 2)
    ctx.save()
    ctx.globalAlpha = Math.min(1, Math.max(0, layer.opacity))
    ctx.translate(layer.x + (layer.width * layer.scale) / 2, layer.y + (layer.height * layer.scale) / 2)
    ctx.rotate((layer.rotation * Math.PI) / 180)
    ctx.scale(layer.scale, layer.scale)
    ctx.drawImage(image, left, top)
    ctx.restore()
  }
}

export function checkCanvas(width: number, height: number): void {
  if (![width, height].every(value => Number.isInteger(value) && value > 0 && value <= MAX_FRAME_SIDE) || width * height > MAX_FRAME_PIXELS) {
    throw new Error('CANVAS_TOO_LARGE')
  }
}

export interface ComposeProgress {
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

/** Renders every output frame into a streaming GIF encoder. */
export async function composeGif(layers: readonly ComposerLayer[], settings: ComposerSettings, options: ComposeProgress = {}): Promise<Blob> {
  if (!layers.some(layer => layer.visible)) throw new Error('NO_VISIBLE_LAYER')
  checkCanvas(settings.width, settings.height)
  const timeline = exportTimeline(compositionDuration(layers, settings), settings.fps)
  if (settings.width * settings.height * timeline.times.length > MAX_EXPORT_PIXELS) throw new Error('EXPORT_TOO_LARGE')
  const canvas = document.createElement('canvas')
  const writer = createGifWriter(settings.loop ? 0 : -1)
  for (const [i, time] of timeline.times.entries()) {
    options.signal?.throwIfAborted()
    drawComposition(canvas, layers, settings, time)
    writer.add(canvas, timeline.delays[i])
    if (i % 8 === 7) {
      options.onProgress?.(Math.round(((i + 1) * 100) / timeline.times.length))
      await new Promise(resolve => setTimeout(resolve, 0))
    }
  }
  options.onProgress?.(100)
  return writer.finish()
}

/** Canvas size and offset that contain every visible layer (rotation included). */
export function fitBounds(layers: readonly ComposerLayer[]): { width: number; height: number; dx: number; dy: number } | null {
  const visible = layers.filter(layer => layer.visible)
  if (!visible.length) return null
  const points = visible.flatMap(layer => {
    const w = layer.width * layer.scale
    const h = layer.height * layer.scale
    const cx = layer.x + w / 2
    const cy = layer.y + h / 2
    const rad = (layer.rotation * Math.PI) / 180
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => ({
      x: cx + px * Math.cos(rad) - py * Math.sin(rad),
      y: cy + px * Math.sin(rad) + py * Math.cos(rad),
    }))
  })
  const minX = Math.floor(Math.min(...points.map(p => p.x)))
  const minY = Math.floor(Math.min(...points.map(p => p.y)))
  const width = Math.min(MAX_FRAME_SIDE, Math.max(1, Math.ceil(Math.max(...points.map(p => p.x))) - minX))
  const height = Math.min(MAX_FRAME_SIDE, Math.max(1, Math.ceil(Math.max(...points.map(p => p.y))) - minY))
  return { width, height, dx: -minX, dy: -minY }
}
