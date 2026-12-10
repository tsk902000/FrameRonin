import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { Lang } from '../../i18n/locales'

type Label = Readonly<Record<Lang, string>>

/** A second way into a tool, such as a preset version; it shows as its own button. */
export interface HomeVariant {
  label: string
  open: () => void
  /** Primary variants are filled buttons on the detailed tile. */
  primary?: boolean
  /** Tooltip content, usually a sample image. */
  sample?: ReactNode
}

/** One tool on the standard home. Tools without `open` are reached only through their variants. */
export interface HomeTool {
  key: string
  Icon: ComponentType<{ style?: CSSProperties; className?: string; 'aria-hidden'?: boolean }>
  title: string
  description?: string
  warning?: string
  badge?: string
  open?: () => void
  /** The tool opens in a dialog over the home page. */
  opensDialog?: boolean
  sample?: ReactNode
  variants?: readonly HomeVariant[]
  /** Extra controls with their own state, shown after the variants. */
  extra?: ReactNode
}

export type HomeGroupId = 'characters' | 'assets' | 'generate' | 'sheets' | 'images' | 'maps' | 'video' | 'labs'

export interface HomeGroup {
  id: HomeGroupId
  label: Label
  /** Tool keys in display order; every tool belongs to exactly one group. */
  keys: readonly string[]
}

export const HOME_GROUPS: readonly HomeGroup[] = [
  {
    id: 'characters', label: { en: 'Characters & animation', zh: '角色与动画', ja: 'キャラクター・アニメ' },
    keys: ['customActions', 'sampleLibrary', 'hd2d', 'starterCharacter', 'turnaround', 'actionPack', 'freeSequence', 'reskin', 'spriteEquipment',
      'effects', 'skeletalAnimator', 'aiPixelAnimals', 'nanobananaFullChar'],
  },
  {
    id: 'assets', label: { en: 'Weapons, objects, effects & backgrounds', zh: '武器、物件、特效与背景', ja: '武器・オブジェクト・エフェクト・背景' },
    keys: ['weaponStudio', 'objectStudio', 'effectStudio', 'backgroundStudio'],
  },
  {
    id: 'generate', label: { en: 'Image generation & presets', zh: '生图与预设', ja: '画像生成・プリセット' },
    keys: ['apiImage', 'freeImage', 'gemPixelPotpourri', 'uiIcons', 'cameraView', 'rpgMakerGen', 'gemCharacters', 'gemMonsters',
      'gemCharacterV23OT', 'gemScene', 'gemIllustration'],
  },
  {
    id: 'sheets', label: { en: 'Sprite sheets & frames', zh: '图集与序列帧', ja: 'スプライトシート・フレーム' },
    keys: ['video', 'spriteadjust', 'spritesheet', 'gif', 'gifLayers', 'roninPro'],
  },
  {
    id: 'images', label: { en: 'Image cleanup & editing', zh: '图片清理与编辑', ja: '画像の整理・編集' },
    keys: ['matte', 'image', 'pixelate', 'expandshrink', 'geminiwatermark', 'photoEditor', 'layerComposer', 'wawaji'],
  },
  {
    id: 'maps', label: { en: 'Maps & worlds', zh: '地图与世界', ja: 'マップ・ワールド' },
    keys: ['mapStitch', 'mapStitch2', 'mapLayers', 'tileMap', 'tileAdjust', 'terrainEditor', 'infiniteMap', 'scenePlayground'],
  },
  {
    id: 'video', label: { en: 'Video', zh: '视频', ja: '動画' },
    keys: ['wanVideo', 'videoTimeline', 'seedanceWatermark'],
  },
  {
    id: 'labs', label: { en: 'Games & labs', zh: '游戏与实验', ja: 'ゲーム・ラボ' },
    keys: ['fanAIWorld', 'sceneDraw', 'controlTest', 'modelChat', 'modelOptimizer', 'assetsAndSource'],
  },
]

/** Groups shown as detailed tiles until the visitor changes it. */
export const DEFAULT_OPEN_GROUPS: readonly HomeGroupId[] = ['characters', 'assets']

/** Tools whose title, description or variant names contain the query, in group order. */
export function searchHomeTools(tools: ReadonlyMap<string, HomeTool>, query: string): HomeTool[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return HOME_GROUPS.flatMap(group => group.keys)
    .map(key => tools.get(key))
    .filter((tool): tool is HomeTool => !!tool && [tool.title, tool.description ?? '', ...(tool.variants ?? []).map(v => v.label)]
      .some(text => text.toLowerCase().includes(needle)))
}
