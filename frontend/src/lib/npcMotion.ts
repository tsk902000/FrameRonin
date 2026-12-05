export interface MotionFrame {
  x: number
  y: number
  width: number
  height: number
  duration: number // seconds, independent of the animation's nominal FPS
}
export interface MotionClip {
  name: string
  label: string
  fps: number
  loop: boolean
  frames: MotionFrame[]
}
export interface MotionData {
  version: 1
  image: { file: string; width: number; height: number }
  pivot: { x: number; y: number }
  animations: MotionClip[]
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected an object')
  return value as Record<string, unknown>
}
function number(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw Error('Invalid frame dimensions or timing')
  }
  return value
}
function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || Array.from(value).some(char => char.charCodeAt(0) < 32)) throw Error('Invalid animation name')
  return value
}

// The NPC2000 service uses pixel rectangles and durations in seconds. Keep the
// imported File separately so even fields a future service adds survive export.
export function readMotionData(value: unknown, width: number, height: number): MotionData {
  const data = record(value)
  if (data.version !== 1) throw Error('Unsupported animation metadata version')
  const image = record(data.image)
  if (image.width !== width || image.height !== height) throw Error('Metadata dimensions differ from PNG')
  const pivot = record(data.pivot)
  const names = new Set<string>()
  let total = 0
  if (!Array.isArray(data.animations) || !data.animations.length || data.animations.length > 1000) throw Error('Invalid animations')
  const animations = data.animations.map((entry: unknown) => {
    const clip = record(entry)
    const id = name(clip.name)
    if (names.has(id)) throw Error('Duplicate animation name')
    names.add(id)
    if (typeof clip.loop !== 'boolean' || !Array.isArray(clip.frames) || !clip.frames.length) throw Error('Invalid animation')
    total += clip.frames.length
    if (total > 16384) throw Error('Too many frames')
    const frames = clip.frames.map((entry: unknown) => {
      const f = record(entry)
      const x = number(f.x, 0, width - 1, true)
      const y = number(f.y, 0, height - 1, true)
      return { x, y, width: number(f.width, 1, width - x, true), height: number(f.height, 1, height - y, true),
        duration: number(f.duration, Number.EPSILON, 3600) }
    })
    return { name: id, label: name(clip.label), fps: number(clip.fps, Number.EPSILON, 1000), loop: clip.loop, frames }
  })
  return { version: 1, image: { width, height, file: 'character.png' },
    pivot: { x: number(pivot.x, 0, 16384), y: number(pivot.y, 0, 16384) }, animations }
}

export function gridMotionData(width: number, height: number, columns: number, rows: number, clips: Map<string, number[]>, fps: number): MotionData {
  const animations = Array.from(clips, ([name, cells]) => ({
    name, label: name, fps, loop: true,
    frames: cells.map(cell => {
      const column = cell % columns
      const row = Math.floor(cell / columns)
      const x = Math.floor(column * width / columns)
      const y = Math.floor(row * height / rows)
      return { x, y, width: Math.floor((column + 1) * width / columns) - x, height: Math.floor((row + 1) * height / rows) - y, duration: 1 / fps }
    }),
  }))
  return { version: 1, image: { width, height, file: 'character.png' }, pivot: { x: 0, y: 0 }, animations }
}
