/**
 * Original procedural mannequin source sheets for Quick Reskin's fixed presets. They reuse the hosted grid
 * geometries (Eight Attacks 6 × 12 at 384 × 768, Mine/Woodcut 480 × 300, Fishing/Gathering 3600 × 720 with a
 * separate effect layer, Full Action 11 × 19 at 1408 × 1368) but every pose, prop and effect is authored here.
 * Each sheet is reskinned in a compact grid of small cells; the stage is the hosted layout the frames return to.
 */
import type { Lang } from '../../i18n/locales'
import type { WeaponType } from '../customActions/catalog'
import { MOTIONS, type PoseKey } from '../customActions/motions'
import type { Facing } from '../customActions/poses'
import { TOOL_MOTIONS } from './toolMotions'

export type PresetProp = WeaponType | 'pickaxe' | 'rod'
export type PresetEffect = 'cast' | 'wait' | 'reel' | 'gather'
export const PRESET_IDS = ['eight-attacks', 'mine-woodcut', 'fishing-gathering', 'full-action'] as const
export type PresetId = typeof PRESET_IDS[number]

export interface PresetClip {
  /** Lowercase ASCII animation name used in exports. */
  id: string
  names: Record<Lang, string>
  keys: readonly PoseKey[]
  facing: Facing
  frames: number
  loop: boolean
  prop?: PresetProp
  /** Drawn on the separate stage effect layer for this row. */
  effect?: PresetEffect
}

export interface PresetStage {
  width: number
  height: number
  cellWidth: number
  cellHeight: number
  /** Top-left of the compact cell inside each stage cell. */
  offset: { x: number; y: number }
}

export interface MannequinPreset {
  id: PresetId
  names: Record<Lang, string>
  /** Compact grid that is reskinned (one clip per row). */
  cellWidth: number
  cellHeight: number
  columns: number
  clips: readonly PresetClip[]
  stage: PresetStage
  fps: number
}

type Row = [id: string, en: string, zh: string, ja: string, keys: readonly PoseKey[], facing: Facing, frames: number, loop: boolean, prop?: PresetProp, effect?: PresetEffect]

const clip = ([id, en, zh, ja, keys, facing, frames, loop, prop, effect]: Row): PresetClip =>
  ({ id, names: { en, zh, ja }, keys, facing, frames, loop, prop, effect })

const compactStage = (cellWidth: number, cellHeight: number, columns: number, rows: number): PresetStage =>
  ({ width: cellWidth * columns, height: cellHeight * rows, cellWidth, cellHeight, offset: { x: 0, y: 0 } })

const EIGHT_ATTACKS: Row[] = [
  ['sword_slash', 'Sword slash', '剑 · 横斩', '剣・横斬り', MOTIONS.slash, 'left', 6, false, 'sword'],
  ['axe_chop', 'Axe chop', '斧 · 下劈', '斧・振り下ろし', MOTIONS.chop, 'left', 6, false, 'axe'],
  ['spear_thrust', 'Spear thrust', '枪 · 突刺', '槍・突き', MOTIONS.thrust, 'left', 6, false, 'spear'],
  ['punch', 'Punch', '直拳', 'パンチ', MOTIONS.punch, 'left', 6, false],
  ['kick', 'Kick', '踢腿', 'キック', MOTIONS.kick, 'left', 6, false],
  ['rising_slash', 'Rising slash', '剑 · 上挑', '剣・斬り上げ', MOTIONS.uppercut, 'left', 6, false, 'sword'],
  ['spear_sweep', 'Spear sweep', '枪 · 横扫', '槍・薙ぎ払い', MOTIONS.sweep, 'left', 6, false, 'spear'],
  ['heavy_smash', 'Heavy smash', '斧 · 重砸', '斧・叩きつけ', MOTIONS.smash, 'left', 6, false, 'axe'],
  ['ready', 'Ready stance', '备战', '構え', MOTIONS.weaponIdle, 'left', 6, true, 'sword'],
  ['guard', 'Guard', '格挡', 'ガード', MOTIONS.block, 'left', 6, true, 'sword'],
  ['hurt', 'Hurt', '受击', '被弾', MOTIONS.hurt, 'left', 6, false],
  ['dash_strike', 'Dash strike', '冲刺斩', '踏み込み斬り', MOTIONS.dash, 'left', 6, false, 'sword'],
]

const MINE_WOODCUT: Row[] = [
  ['mine_down', 'Mine · down', '挖矿 · 朝下', '採掘・下向き', TOOL_MOTIONS.mine, 'down', 8, true, 'pickaxe'],
  ['mine_left', 'Mine · left', '挖矿 · 朝左', '採掘・左向き', TOOL_MOTIONS.mine, 'left', 8, true, 'pickaxe'],
  ['mine_up', 'Mine · up', '挖矿 · 朝上', '採掘・上向き', TOOL_MOTIONS.mine, 'up', 8, true, 'pickaxe'],
  ['woodcut_down', 'Woodcut · down', '砍树 · 朝下', '伐採・下向き', TOOL_MOTIONS.woodcut, 'down', 8, true, 'axe'],
  ['woodcut_left', 'Woodcut · left', '砍树 · 朝左', '伐採・左向き', TOOL_MOTIONS.woodcut, 'left', 8, true, 'axe'],
  ['woodcut_up', 'Woodcut · up', '砍树 · 朝上', '伐採・上向き', TOOL_MOTIONS.woodcut, 'up', 8, true, 'axe'],
]

const FISHING_GATHERING: Row[] = [
  ['fish_cast', 'Cast line', '抛竿', '竿を投げる', TOOL_MOTIONS.fishCast, 'left', 10, false, 'rod', 'cast'],
  ['fish_wait', 'Wait for a bite', '等待咬钩', '当たり待ち', TOOL_MOTIONS.fishWait, 'left', 10, true, 'rod', 'wait'],
  ['fish_reel', 'Reel in a catch', '收竿', '釣り上げる', TOOL_MOTIONS.fishReel, 'left', 10, false, 'rod', 'reel'],
  ['gather', 'Gather a herb', '采集', '採集', TOOL_MOTIONS.gather, 'left', 10, false, undefined, 'gather'],
]

const FULL_ACTION: Row[] = [
  ['idle_down', 'Idle · down', '待机 · 朝下', '待機・下向き', MOTIONS.idle, 'down', 6, true],
  ['walk_down', 'Walk · down', '行走 · 朝下', '歩行・下向き', MOTIONS.walk, 'down', 8, true],
  ['walk_left', 'Walk · left', '行走 · 朝左', '歩行・左向き', MOTIONS.walk, 'left', 8, true],
  ['walk_up', 'Walk · up', '行走 · 朝上', '歩行・上向き', MOTIONS.walk, 'up', 8, true],
  ['run_down', 'Run · down', '奔跑 · 朝下', '走り・下向き', MOTIONS.run, 'down', 8, true],
  ['run_left', 'Run · left', '奔跑 · 朝左', '走り・左向き', MOTIONS.run, 'left', 8, true],
  ['run_up', 'Run · up', '奔跑 · 朝上', '走り・上向き', MOTIONS.run, 'up', 8, true],
  ['jump', 'Jump', '跳跃', 'ジャンプ', MOTIONS.jump, 'left', 8, false],
  ['hurt', 'Hurt', '受伤', '被ダメージ', MOTIONS.hurt, 'left', 4, false],
  ['death', 'Death', '倒地', '倒れる', MOTIONS.death, 'left', 8, false],
  ['slash', 'Sword slash', '剑 · 横斩', '剣・横斬り', MOTIONS.slash, 'left', 8, false, 'sword'],
  ['thrust', 'Spear thrust', '枪 · 突刺', '槍・突き', MOTIONS.thrust, 'left', 8, false, 'spear'],
  ['shoot', 'Bow shot', '弓 · 射击', '弓・射撃', MOTIONS.shoot, 'left', 8, false, 'bow'],
  ['cast', 'Staff cast', '法杖 · 施法', '杖・詠唱', MOTIONS.castForward, 'left', 8, false, 'staff'],
  ['guard', 'Guard', '格挡', 'ガード', MOTIONS.block, 'left', 4, true, 'sword'],
  ['roll', 'Roll', '翻滚', '回避ロール', MOTIONS.roll, 'left', 8, false],
  ['pick_up', 'Pick up', '拾取', '拾う', MOTIONS.pick, 'left', 6, false],
  ['sit', 'Sit', '坐下', '座る', MOTIONS.sit, 'down', 4, false],
  ['victory', 'Victory', '胜利', '勝利', MOTIONS.victory, 'down', 8, false],
]

export const MANNEQUIN_PRESETS: Record<PresetId, MannequinPreset> = {
  'eight-attacks': {
    id: 'eight-attacks', names: { en: 'Eight attacks (6 × 12)', zh: '一图八项攻击（6 × 12）', ja: '8種の攻撃（6 × 12）' },
    cellWidth: 64, cellHeight: 64, columns: 6, clips: EIGHT_ATTACKS.map(clip), stage: compactStage(64, 64, 6, 12), fps: 10,
  },
  'mine-woodcut': {
    id: 'mine-woodcut', names: { en: 'Mining & woodcutting (8 × 6)', zh: '一图挖矿砍树（8 × 6）', ja: '採掘・伐採（8 × 6）' },
    cellWidth: 60, cellHeight: 50, columns: 8, clips: MINE_WOODCUT.map(clip), stage: compactStage(60, 50, 8, 6), fps: 10,
  },
  'fishing-gathering': {
    id: 'fishing-gathering', names: { en: 'Fishing & gathering (3600 × 720 + effects)', zh: '一图钓鱼采集（3600 × 720 + 特效层）', ja: '釣り・採集（3600 × 720 + エフェクト）' },
    cellWidth: 64, cellHeight: 64, columns: 10, clips: FISHING_GATHERING.map(clip),
    stage: { width: 3600, height: 720, cellWidth: 360, cellHeight: 180, offset: { x: 272, y: 104 } }, fps: 10,
  },
  'full-action': {
    id: 'full-action', names: { en: 'Full action set (11 × 19)', zh: '一图全动作（11 × 19）', ja: '全アクション（11 × 19）' },
    cellWidth: 64, cellHeight: 64, columns: 11, clips: FULL_ACTION.map(clip),
    stage: { width: 1408, height: 1368, cellWidth: 128, cellHeight: 72, offset: { x: 32, y: 8 } }, fps: 8,
  },
}

export function presetRows(preset: MannequinPreset): number {
  return preset.clips.length
}

export function compactSize(preset: MannequinPreset): { width: number; height: number } {
  return { width: preset.cellWidth * preset.columns, height: preset.cellHeight * presetRows(preset) }
}

/** True when the hosted layout uses larger cells than the compact reskin grid (frames return to a stage). */
export function hasStage(preset: MannequinPreset): boolean {
  return preset.stage.cellWidth !== preset.cellWidth || preset.stage.cellHeight !== preset.cellHeight
}

export function hasEffects(preset: MannequinPreset): boolean {
  return preset.clips.some(item => item.effect)
}

export function presetFileName(id: PresetId): string {
  return `mannequin-${id}.png`
}

export function presetByFileName(name: string): MannequinPreset | null {
  return PRESET_IDS.map(id => MANNEQUIN_PRESETS[id]).find(preset => presetFileName(preset.id) === name) ?? null
}

export function frameCount(preset: MannequinPreset): number {
  return preset.clips.reduce((sum, item) => sum + item.frames, 0)
}
