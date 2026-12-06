import type { ComponentType } from 'react'
import {
  AppstoreOutlined,
  BorderInnerOutlined,
  ClearOutlined,
  ClusterOutlined,
  ColumnWidthOutlined,
  ControlOutlined,
  ExperimentOutlined,
  ExpandOutlined,
  FileGifOutlined,
  ForkOutlined,
  GiftOutlined,
  GlobalOutlined,
  MergeCellsOutlined,
  ScissorOutlined,
  SoundOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import type { Lang } from '../i18n/locales'
import type { AppMode } from './ModeSelector'

export type RoninProLabel = Readonly<Record<Lang, string>>

export interface RoninProEntry {
  id: string
  Icon: ComponentType<{ style?: React.CSSProperties }>
  titleKey?: string
  descKey?: string
  title?: RoninProLabel
  desc?: RoninProLabel
}

export type RoninProNavigation = { mode: Exclude<AppMode, null>; feature?: string }

/** Order follows the hosted RoninPro grid; local-only tools sit next to their closest neighbours. */
export const RONIN_FEATURE_ENTRIES: readonly RoninProEntry[] = [
  { id: 'gifComposer', Icon: FileGifOutlined,
    title: { zh: 'GIF 合成器', en: 'GIF Composer', ja: 'GIF 合成ツール' },
    desc: { zh: '把 GIF、序列图和精灵图作为图层叠放，分别调整位置、缩放、透明度与播放时序。', en: 'Stack GIFs, image sequences and sprite sheets as layers, then tune position, scale, opacity and timing per layer.', ja: 'GIF・連番画像・スプライトシートをレイヤーとして重ね、位置・拡大率・不透明度・タイミングを調整します。' } },
  { id: 'layerComposer', Icon: ClusterOutlined,
    title: { zh: '智能图层合成', en: 'Smart Layer Composer', ja: 'スマートレイヤー合成' },
    desc: { zh: '人物序列图自动切帧，逐帧叠加武器与特效，绘制遮挡，导出图层 ZIP、Godot 工程与武器库。', en: 'Split a character sheet, place weapon and effect layers per frame, paint occlusion, export layer ZIPs, Godot scenes and weapon libraries.', ja: 'キャラクターシートを分割し、フレームごとに武器とエフェクトを重ね、遮蔽を描いて、レイヤー ZIP・Godot・武器ライブラリを書き出します。' } },
  { id: 'mapStitch2', Icon: GlobalOutlined,
    title: { zh: '地图拼接 2', en: 'Map Stitch 2', ja: 'マップ結合 2' },
    desc: { zh: '分层地图编辑：扩展地图、编辑图层、绘制碰撞区域并导出到引擎。', en: 'Layered map editing: extend the map, edit layers, paint collision regions and export to an engine.', ja: 'レイヤー式マップ編集：拡張、レイヤー編集、当たり判定の描画、エンジン向け書き出し。' } },
  { id: 'tileAdjust', Icon: BorderInnerOutlined,
    title: { zh: '瓦片调整 Pro', en: 'Tile Editor Pro', ja: 'タイル調整 Pro' },
    desc: { zh: '16/47 地形瓦片、自动连接绘制、单格调整与图集导出。', en: '16/47 terrain tiles, auto-connecting brushes, per-tile adjustment and atlas export.', ja: '16/47 地形タイル、自動接続ブラシ、タイル単位の調整とアトラス書き出し。' } },
  { id: 'controlTest', Icon: ControlOutlined,
    title: { zh: '控制测试', en: 'Control Test', ja: 'コントロールテスト' },
    desc: { zh: '俯视角与横版街机两个控制测试场景。', en: 'Top-down and side-scrolling arcade control test scenes.', ja: '見下ろし型と横スクロールのアーケード操作テストシーン。' } },
  { id: 'sceneCharacter', Icon: TeamOutlined,
    title: { zh: '场景抽角色', en: 'Scene Character Draw', ja: 'シーンキャラクターガチャ' },
    desc: { zh: '在带背景和音乐的测试场景中抽取新手尺寸角色，单抽或十连，生成后直接入场。', en: 'Draw starter-size characters inside a test scene with background and music; single or ten-pull draws walk straight in.', ja: '背景と音楽つきのテストシーンで初心者サイズのキャラを単発・10連で生成し、そのまま登場させます。' } },
  { id: 'sheetPro', Icon: AppstoreOutlined, titleKey: 'roninProSheetPro', descKey: 'roninProSheetProHint' },
  { id: 'scatterSlice', Icon: ScissorOutlined, titleKey: 'roninProScatterSlice', descKey: 'roninProScatterSliceDesc' },
  { id: 'customSlice', Icon: ScissorOutlined, titleKey: 'roninProCustomSlice', descKey: 'roninProCustomSliceHint' },
  { id: 'largeMapSplit', Icon: ScissorOutlined, titleKey: 'largeMapSplitTitle', descKey: 'largeMapSplitDesc' },
  { id: 'simpleCrop', Icon: ScissorOutlined,
    title: { zh: '简易裁剪', en: 'Simple crop', ja: '簡易トリミング' },
    desc: { zh: '大图自适应预览，四边裁切或透明扩边，可选选框、按不透明区收紧与固定尺寸。', en: 'Fit-to-view preview, per-edge trim or transparent padding, optional selection box with tight-to-opaque and fixed size.', ja: '画面に合わせたプレビュー、各辺のトリミングと透明余白、選択枠（不透明部分に合わせる・固定サイズ）。' } },
  { id: 'customScale', Icon: ExpandOutlined, titleKey: 'roninProCustomScale', descKey: 'roninProCustomScaleHint' },
  { id: 'expandShrink', Icon: ColumnWidthOutlined,
    title: { zh: '扩图与缩图', en: 'Expand & Shrink', ja: '拡大と縮小' },
    desc: { zh: '按 N×M 格子从每格中心裁切或扩边后重新合并。', en: 'Split by an N×M grid, trim or pad every cell around its centre, then merge again.', ja: 'N×M のグリッドで分け、各セルを中心基準で切り詰め・拡張してから再結合します。' } },
  { id: 'audioCompress', Icon: SoundOutlined, titleKey: 'roninProAudioCompress', descKey: 'roninProAudioCompressCardDesc' },
  { id: 'unifySize', Icon: MergeCellsOutlined, titleKey: 'roninProUnifySize', descKey: 'roninProUnifySizeHint' },
  { id: 'isometric', Icon: AppstoreOutlined, titleKey: 'isoTitle', descKey: 'isoDesc' },
  { id: 'duplicateFrames', Icon: ClusterOutlined, titleKey: 'roninProDupFrames', descKey: 'roninProDupFramesCardDesc' },
  { id: 'customWorkflow', Icon: ForkOutlined, titleKey: 'roninProCustomWorkflow', descKey: 'roninProCustomWorkflowHint' },
  { id: 'geminiWatermark', Icon: ClearOutlined, titleKey: 'moduleGeminiWatermark', descKey: 'geminiWatermarkHint' },
  { id: 'advancedPixel', Icon: ExperimentOutlined, titleKey: 'roninProAdvancedPixel', descKey: 'roninProAdvancedPixelCardDesc' },
  { id: 'pixelAlignment', Icon: AppstoreOutlined, titleKey: 'pixelAlignmentTitle', descKey: 'pixelAlignmentDesc' },
  { id: 'pixelEngine', Icon: ExperimentOutlined, titleKey: 'pixelEngineTitle', descKey: 'pixelEngineDesc' },
  { id: 'nftClaim', Icon: GiftOutlined, titleKey: 'roninProNftClaim', descKey: 'roninProNftClaimDesc' },
  { id: 'rseprite', Icon: AppstoreOutlined, titleKey: 'roninProRseprite', descKey: 'roninProRsepriteCardDesc' },
]

/** Hosted deep-link ids that name a local tool differently. */
export const RONIN_FEATURE_ALIASES: Readonly<Record<string, string>> = {
  pixelCore: 'pixelEngine',
  isoSkew: 'isometric',
  largeImageSplit: 'largeMapSplit',
}

/** Cards that open a full-page module outside the RoninPro shell. */
export const RONIN_FEATURE_NAVIGATION: Readonly<Record<string, RoninProNavigation>> = {
  mapStitch2: { mode: 'mapStitch2' },
  tileAdjust: { mode: 'tileAdjust' },
  sceneCharacter: { mode: 'sceneDraw' },
  effectLibrary: { mode: 'effects' },
  perfectCut: { mode: 'hd2d', feature: 'max1' },
}

export const CONTROL_TEST_CHOICES: readonly { id: string; target: RoninProNavigation; title: RoninProLabel; desc: RoninProLabel }[] = [
  { id: 'topdown', target: { mode: 'controlTest' },
    title: { zh: '俯视角控制测试', en: 'Top-down control test', ja: '見下ろし型テスト' },
    desc: { zh: '角色移动、障碍编辑与拖入素材测试。', en: 'Character movement, obstacle editing and dropped-asset testing.', ja: 'キャラ移動、障害物編集、素材ドロップのテスト。' } },
  { id: 'arcade', target: { mode: 'controlTestArcade' },
    title: { zh: '横版街机控制测试', en: 'Arcade control test', ja: 'アーケード操作テスト' },
    desc: { zh: '带背景、前景、怪物与音乐的横版场景。', en: 'Side-scrolling scene with background, foreground, monsters and music.', ja: '背景・前景・モンスター・音楽つきの横スクロールシーン。' } },
]

export function resolveRoninFeature(id: string | null): string | null {
  if (!id) return null
  return RONIN_FEATURE_ALIASES[id] ?? id
}

/** The full-page module a RoninPro feature id opens, or undefined for tools shown inside the hub. */
export function roninNavigationTarget(id: string | null): RoninProNavigation | undefined {
  const feature = resolveRoninFeature(id)
  return feature && Object.hasOwn(RONIN_FEATURE_NAVIGATION, feature) ? RONIN_FEATURE_NAVIGATION[feature] : undefined
}

export const RONIN_PRO_BACK: RoninProLabel = { zh: '返回 RoninPro', en: 'Back to RoninPro', ja: 'RoninPro へ戻る' }
