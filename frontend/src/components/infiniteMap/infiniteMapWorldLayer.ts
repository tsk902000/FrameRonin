/**
 * @fileoverview 无限地图的可选「世界层」接口：让 fanAIworld 等模式在不复制场景的前提下，
 * 每帧读取地形/玩家/野怪/小镇，并把自己的精灵加入深度排序、在后处理后叠加 HUD。
 */
import type { MonsterInst } from './infiniteMapMonsters'

export type InfiniteMapTerrainKind = 'land' | 'mountain' | 'water'
export type InfiniteMapParticleKind = 'snow' | 'petal' | 'leaf'

/** One frame of world state handed to the layer (positions are world XZ units). */
export interface InfiniteMapFrame {
  now: number
  dt: number
  tileWorld: number
  editMode: boolean
  player: Readonly<{ x: number; z: number }>
  monsters: readonly MonsterInst[]
  /** Town anchor plus half extents of the fenced footprint. */
  town: Readonly<{ x: number; z: number; halfX: number; halfZ: number }>
  huts: readonly { x: number; z: number }[]
  particles: InfiniteMapParticleKind
  isWalkable(wx: number, wz: number): boolean
  hasTree(tix: number, tiz: number): boolean
  terrainAt(wx: number, wz: number): InfiniteMapTerrainKind
  /** The monster was killed: it respawns far from the player so the swarm keeps its size. */
  defeatMonster(monster: MonsterInst): void
}

/** Feet position on the display canvas; `scale` 1 = the player's sprite size; `depth` matches the scene's sort keys. */
export interface InfiniteMapProjected { x: number; y: number; scale: number; depth: number }

export interface InfiniteMapView {
  topdown: boolean
  width: number
  height: number
  project(wx: number, wz: number): InfiniteMapProjected | null
}

export interface InfiniteMapWorldLayer {
  /** True while the player must not move (feigning death, eliminated...). */
  isPlayerFrozen?(): boolean
  /** Hides procedural trees that the layer has removed (chopped). */
  isTreeHidden?(tix: number, tiz: number): boolean
  update(frame: InfiniteMapFrame): void
  collectSprites?(ctx: CanvasRenderingContext2D, view: InfiniteMapView, push: (depth: number, draw: () => void) => void): void
  drawOverlay?(ctx: CanvasRenderingContext2D, view: InfiniteMapView): void
}

/** Input types that never take typed text: game keys keep working while one of them has focus. */
const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image'])

/**
 * True while focus is on a control that consumes typed letters (text fields, text areas,
 * native selects with type-ahead, contentEditable). Movement and action keys ignore those
 * keystrokes; checkboxes, radios, sliders and buttons do not block them.
 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  return el.tagName === 'INPUT' && !NON_TEXT_INPUT_TYPES.has((el as HTMLInputElement).type)
}
