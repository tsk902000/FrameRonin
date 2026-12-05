// Original procedural pixel sprites for built-in fanAIworld NPCs (20×40, three
// facings × four walk frames), plus loading of NPC library sprite sheets.
import { previewClipName, resolveClip, type NpcEntry, type NpcFrame } from '../../lib/npcLibrary'
import type { FanAccessory, FanLook } from '../../lib/fanAIWorld/types'

export const SPRITE_W = 20
export const SPRITE_H = 40
export type SpriteFacing = 'down' | 'up' | 'side'
export interface ProceduralSprite { down: HTMLCanvasElement[]; up: HTMLCanvasElement[]; side: HTMLCanvasElement[] }

type Rgb = [number, number, number]
const OUTLINE: Rgb = [26, 20, 16]
const BOOT: Rgb = [42, 29, 20]
const WOOD: Rgb = [122, 90, 50]
const STEEL: Rgb = [196, 200, 206]
const LEATHER: Rgb = [107, 74, 43]

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [128, 128, 128]
}

class Pixels {
  readonly data = new Uint8ClampedArray(SPRITE_W * SPRITE_H * 4)

  rect(x: number, y: number, w: number, h: number, c: Rgb): void {
    for (let yy = Math.max(0, y); yy < Math.min(SPRITE_H, y + h); yy++) {
      for (let xx = Math.max(0, x); xx < Math.min(SPRITE_W, x + w); xx++) {
        const i = (yy * SPRITE_W + xx) * 4
        this.data[i] = c[0]
        this.data[i + 1] = c[1]
        this.data[i + 2] = c[2]
        this.data[i + 3] = 255
      }
    }
  }

  /** Dark 1px outline around everything drawn so far. */
  outline(): void {
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < SPRITE_W && y < SPRITE_H && this.data[(y * SPRITE_W + x) * 4 + 3] === 255
    const edge: [number, number][] = []
    for (let y = 0; y < SPRITE_H; y++) {
      for (let x = 0; x < SPRITE_W; x++) {
        if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) edge.push([x, y])
      }
    }
    for (const [x, y] of edge) this.rect(x, y, 1, 1, OUTLINE)
  }
}

function drawLegs(p: Pixels, look: FanLook, facing: SpriteFacing, frame: number): void {
  const pants = rgb(look.bottom)
  if (facing === 'side') {
    const spread = frame === 1 ? 2 : frame === 3 ? -2 : 0
    p.rect(8 - spread, 28, 3, 9, pants)
    p.rect(10 + spread, 28, 3, 9, pants)
    p.rect(7 - spread, 37, 4, 2, BOOT)
    p.rect(10 + spread, 37, 4, 2, BOOT)
    return
  }
  const liftLeft = frame === 1 ? 1 : 0
  const liftRight = frame === 3 ? 1 : 0
  p.rect(6, 28, 3, 9 - liftLeft, pants)
  p.rect(11, 28, 3, 9 - liftRight, pants)
  p.rect(6, 37 - liftLeft, 3, 2, BOOT)
  p.rect(11, 37 - liftRight, 3, 2, BOOT)
}

function drawBody(p: Pixels, look: FanLook, facing: SpriteFacing, frame: number): void {
  const top = rgb(look.top)
  const skin = rgb(look.skin)
  const swing = frame === 1 ? 1 : frame === 3 ? -1 : 0
  if (facing === 'side') {
    p.rect(6, 16, 8, 13, top)
    p.rect(9 + swing, 17, 3, 8, top)
    p.rect(9 + swing, 25, 3, 2, skin)
  } else {
    p.rect(5, 16, 10, 13, top)
    p.rect(3, 17 - swing, 2, 8, top)
    p.rect(15, 17 + swing, 2, 8, top)
    p.rect(3, 25 - swing, 2, 2, skin)
    p.rect(15, 25 + swing, 2, 2, skin)
  }
  p.rect(facing === 'side' ? 6 : 5, 24, facing === 'side' ? 8 : 10, 1, rgb(look.accent))
}

function drawHead(p: Pixels, look: FanLook, facing: SpriteFacing): void {
  const skin = rgb(look.skin)
  const hair = rgb(look.hair)
  p.rect(6, 5, 8, 10, skin)
  p.rect(5, 3, 10, 4, hair)
  if (look.hairStyle === 1) { p.rect(5, 6, 2, 7, hair); p.rect(13, 6, 2, 7, hair) }
  if (look.hairStyle === 2) p.rect(8, 1, 4, 2, hair)
  if (facing === 'up') { p.rect(6, 5, 8, 9, hair); return }
  if (facing === 'side') {
    p.rect(11, 5, 3, 8, hair)
    p.rect(7, 9, 1, 2, OUTLINE)
    return
  }
  p.rect(8, 9, 1, 2, OUTLINE)
  p.rect(11, 9, 1, 2, OUTLINE)
}

function drawAccessory(p: Pixels, look: FanLook, facing: SpriteFacing, kind: FanAccessory): void {
  const accent = rgb(look.accent)
  const top = rgb(look.top)
  const back = facing === 'up'
  switch (kind) {
    case 'hat': p.rect(3, 4, 14, 1, accent); p.rect(6, 0, 8, 4, accent); return
    case 'hood':
      p.rect(4, 2, 12, 3, top); p.rect(4, 4, 2, 11, top); p.rect(14, 4, 2, 11, top)
      if (back) p.rect(6, 5, 8, 9, top)
      return
    case 'helmet': p.rect(5, 2, 10, 5, STEEL); if (!back && facing !== 'side') p.rect(9, 7, 2, 3, STEEL); return
    case 'apron': if (!back) p.rect(7, 18, 6, 12, accent); return
    case 'satchel': p.rect(13, 22, 4, 5, LEATHER); p.rect(6, 17, 1, 1, LEATHER); return
    case 'staff': p.rect(17, 6, 1, 33, WOOD); p.rect(16, 3, 3, 3, accent); return
    case 'axe': p.rect(17, 14, 1, 16, WOOD); p.rect(15, 14, 4, 5, STEEL); return
    case 'bow': p.rect(18, 12, 1, 20, WOOD); p.rect(17, 12, 1, 2, WOOD); p.rect(17, 30, 1, 2, WOOD); return
    case 'cane': p.rect(16, 24, 1, 15, WOOD); return
    case 'lute': p.rect(back ? 7 : 1, 20, 6, 7, [176, 122, 60]); return
    default:
  }
}

function frameCanvas(look: FanLook, facing: SpriteFacing, frame: number): HTMLCanvasElement {
  const p = new Pixels()
  drawLegs(p, look, facing, frame)
  drawBody(p, look, facing, frame)
  drawHead(p, look, facing)
  drawAccessory(p, look, facing, look.accessory)
  p.outline()
  const canvas = document.createElement('canvas')
  canvas.width = SPRITE_W
  canvas.height = SPRITE_H
  canvas.getContext('2d')?.putImageData(new ImageData(p.data, SPRITE_W, SPRITE_H), 0, 0)
  return canvas
}

const cache = new Map<string, ProceduralSprite>()

export function proceduralSprite(look: FanLook): ProceduralSprite {
  const key = JSON.stringify(look)
  const known = cache.get(key)
  if (known) return known
  const frames = (facing: SpriteFacing) => [0, 1, 2, 3].map(frame => frameCanvas(look, facing, frame))
  const sprite = { down: frames('down'), up: frames('up'), side: frames('side') }
  if (cache.size > 256) cache.clear()
  cache.set(key, sprite)
  return sprite
}

export interface LibrarySprite { image: ImageBitmap; walk: NpcFrame[]; idle: NpcFrame[]; fps: number; pivot: { x: number; y: number } }

/** Decodes a library sheet and picks its walk and idle clips. */
export async function loadLibrarySprite(entry: NpcEntry, sprite: Blob): Promise<LibrarySprite> {
  const image = await createImageBitmap(sprite)
  const walk = entry.clips[resolveClip(entry, 'walk')] ?? entry.clips[previewClipName(entry)]
  const idle = entry.clips[resolveClip(entry, 'idle')] ?? walk
  if (!walk || !idle || !walk.frames.length || !idle.frames.length) {
    image.close()
    throw new Error(`${entry.id}: no playable clip`)
  }
  return { image, walk: walk.frames, idle: idle.frames, fps: walk.fps, pivot: entry.pivot }
}
