import { useMemo, type CSSProperties } from 'react'
import {
  AppstoreOutlined, ArrowsAltOutlined, BlockOutlined, BorderOuterOutlined, BugOutlined, ControlOutlined, EnvironmentOutlined,
  FileImageOutlined, PictureOutlined, RocketOutlined, SafetyOutlined, ScissorOutlined, ShareAltOutlined, ThunderboltOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { PARALLAX_COPY } from '../../lib/parallax/copy'
import { SAMPLE_COPY } from '../../lib/sampleLibrary/copy'
import { CUSTOM_COPY } from '../../lib/customActions/copy'
import { useGemImagePreset, zombieB1Climb } from '../../lib/gemImagePrompts'
import {
  GEM_CHAR_V23OT_URL, GEM_ILLUST_URL, GEM_MONSTER_ZOMBIE_B1, GEM_MONSTER_ZOMBIE_B2, GEM_RPGMAKER_URL_V1, GEM_RPGMAKER_URL_V1_1,
  GEM_RPGMAKER_URL_V3, GEM_SCENE_URL, GEM_SCENE_URL_2, GEM_SCENE_URL_3, GEM_SCENE_URL_4, GEM_V2_URL, GEM_V2_URL_2, GEM_V3_URL,
} from '../../lib/gemPixelUrls'
import RpgBattlerStudio from '../RpgBattlerStudio'
import type { AppMode, HomeSelect, WorkflowMode } from './appMode'
import type { HomeTool, HomeVariant } from './homeTools'
import { HomeSample as Sample } from './HomeToolViews'

const gempic = (name: string) => `${import.meta.env.BASE_URL}gempic/${encodeURIComponent(name)}`
const SAMPLE_TALL: CSSProperties = { height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }
const sampleWide = (width: number): CSSProperties => ({ width, imageRendering: 'pixelated', borderRadius: 4 })

type Icon = HomeTool['Icon']

/** The shared workflow tiles: mode, title key, description key, icon. */
const WORKFLOW_TILES: readonly (readonly [WorkflowMode, string, string, Icon])[] = [
  ['apiImage', 'apiCatalogTitle', 'apiCatalogIntro', PictureOutlined],
  ['freeImage', 'freeImageTitle', 'freeImageIntro', PictureOutlined],
  ['uiIcons', 'uiIconsTitle', 'uiIconsIntro', AppstoreOutlined],
  ['starterCharacter', 'starterCharacterTitle', 'starterCharacterIntro', PictureOutlined],
  ['turnaround', 'sequenceTurnaroundTitle', 'sequenceTurnaroundIntro', ArrowsAltOutlined],
  ['actionPack', 'actionPackTitle', 'actionPackIntro', ArrowsAltOutlined],
  ['customActions', 'customActionsTitle', 'customActionsIntro', AppstoreOutlined],
  ['skeletalAnimator', 'skeletalAnimatorTitle', 'skeletalAnimatorIntro', BlockOutlined],
  ['terrainEditor', 'terrainEditorTitle', 'terrainEditorIntro', EnvironmentOutlined],
  ['scenePlayground', 'scenePlaygroundTitle', 'scenePlaygroundIntro', EnvironmentOutlined],
  ['fanAIWorld', 'fanAIWorldTitle', 'fanAIWorldIntro', EnvironmentOutlined],
  ['sceneDraw', 'sceneDrawTitle', 'sceneDrawIntro', PictureOutlined],
  ['cameraView', 'cameraViewTitle', 'cameraViewIntro', VideoCameraOutlined],
  ['photoEditor', 'photoEditorTitle', 'photoEditorIntro', PictureOutlined],
  ['wawaji', 'wawajiTitle', 'wawajiIntro', ScissorOutlined],
  ['modelChat', 'modelChatTitle', 'modelChatIntro', PictureOutlined],
  ['wanVideo', 'wanVideoTitle', 'wanVideoIntro', VideoCameraOutlined],
  ['mapStitch2', 'mapStitch2Title', 'mapStitch2Intro', EnvironmentOutlined],
  ['mapLayers', 'mapLayersTitle', 'mapLayersIntro', EnvironmentOutlined],
  ['gifLayers', 'gifLayersTitle', 'gifLayersIntro', BlockOutlined],
  ['tileAdjust', 'tileAdjustTitle', 'tileAdjustIntro', BorderOuterOutlined],
  ['videoTimeline', 'videoTimelineTitle', 'videoTimelineIntro', VideoCameraOutlined],
  ['freeSequence', 'sequenceFreeSequenceTitle', 'sequenceFreeSequenceIntro', RocketOutlined],
  ['reskin', 'sequenceReskinTitle', 'sequenceReskinIntro', PictureOutlined],
  ['spriteEquipment', 'spriteEquipmentTitle', 'spriteEquipmentIntro', PictureOutlined],
  ['effects', 'sequenceEffectsTitle', 'sequenceEffectsIntro', ThunderboltOutlined],
  ['layerComposer', 'layerComposerTitle', 'layerComposerIntro', BlockOutlined],
  ['tileMap', 'tileMapTitle', 'tileMapIntro', BorderOuterOutlined],
  ['modelOptimizer', 'modelOptimizerTitle', 'modelOptimizerIntro', BlockOutlined],
  ['weaponStudio', 'weaponStudioTitle', 'weaponStudioIntro', ThunderboltOutlined],
  ['objectStudio', 'objectStudioTitle', 'objectStudioIntro', AppstoreOutlined],
  ['effectStudio', 'effectStudioTitle', 'effectStudioIntro', ThunderboltOutlined],
  ['backgroundStudio', 'backgroundStudioTitle', 'backgroundStudioIntro', PictureOutlined],
  ['sampleLibrary', 'sampleLibraryTitle', 'sampleLibraryIntro', AppstoreOutlined],
]

/** Tools opened straight from their tile: mode, title key, description key (optional), icon. */
const MODULE_TILES: readonly (readonly [Exclude<AppMode, null>, string, string | null, Icon])[] = [
  ['mapStitch', 'moduleMapStitch', null, EnvironmentOutlined],
  ['video', 'moduleVideo', 'moduleVideoDesc', VideoCameraOutlined],
  ['matte', 'moduleMatte', 'moduleMatteDesc', ScissorOutlined],
  ['nanobananaFullChar', 'moduleNanobananaFullChar', null, ThunderboltOutlined],
  ['spriteadjust', 'moduleSpriteAdjust', 'moduleSpriteAdjustDesc', BorderOuterOutlined],
  ['gif', 'moduleGif', 'moduleGifDesc', FileImageOutlined],
  ['spritesheet', 'moduleSpriteSheet', 'moduleSpriteSheetDesc', BorderOuterOutlined],
  ['image', 'moduleImage', 'moduleImageDesc', PictureOutlined],
  ['pixelate', 'modulePixelate', 'modulePixelateDesc', BlockOutlined],
  ['geminiwatermark', 'moduleGeminiWatermark', null, SafetyOutlined],
  ['expandshrink', 'moduleExpandShrink', 'moduleExpandShrinkDesc', ArrowsAltOutlined],
  ['roninPro', 'moduleRoninPro', 'moduleRoninProDesc', RocketOutlined],
  ['infiniteMap', 'moduleInfiniteMap', 'moduleInfiniteMapDesc', EnvironmentOutlined],
  ['aiPixelAnimals', 'moduleAiPixelAnimals', 'moduleAiPixelAnimalsDesc', BugOutlined],
  ['gemPixelPotpourri', 'moduleGemPixelPotpourri', 'moduleGemPixelPotpourriDesc', AppstoreOutlined],
  ['seedanceWatermark', 'moduleSeedanceWatermarkRemover', 'moduleSeedanceWatermarkRemoverDesc', VideoCameraOutlined],
  ['assetsAndSource', 'moduleAssetsAndSource', 'moduleAssetsAndSourceDesc', ShareAltOutlined],
]

/** Every tool on the standard home, keyed as in HOME_GROUPS. */
export function useHomeTools(onSelect: HomeSelect): ReadonlyMap<string, HomeTool> {
  const { t, lang } = useLanguage()
  const openPreset = useGemImagePreset()
  const { openGenerator } = useAgentImageGenerator()

  return useMemo(() => {
    const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
    const custom = CUSTOM_COPY[lang]
    const studios = ASSET_COPY[lang].kinds
    const studioText: Record<string, string> = {
      weaponStudioTitle: studios.weapon.title, weaponStudioIntro: studios.weapon.card, objectStudioTitle: studios.object.title,
      objectStudioIntro: studios.object.card, effectStudioTitle: studios.effect.title, effectStudioIntro: studios.effect.card,
      backgroundStudioTitle: PARALLAX_COPY[lang].title, backgroundStudioIntro: PARALLAX_COPY[lang].card,
      sampleLibraryTitle: SAMPLE_COPY[lang].title, sampleLibraryIntro: SAMPLE_COPY[lang].card,
    }
    const text = (key: string) => studioText[key] ?? (key === 'apiCatalogTitle' ? l('API generation', 'API 生图', 'API 画像生成')
      : key === 'apiCatalogIntro' ? l('One Image action sheets, Free Sequence and Quick Reskin.', '一图系列动作图集、自由序列与快速换皮。', '1枚絵アクションシート、自由シーケンス、クイック着せ替え。')
      : key === 'uiIconsTitle' ? l('UI & Icons', 'UI&图标', 'UI＆アイコン')
      : key === 'uiIconsIntro' ? l('Extract one UI element from a screenshot or generate a transparent game icon.', '从截图中提取单个 UI 元素，或生成透明游戏图标。', 'スクリーンショットから UI 要素を抽出、または透明なゲームアイコンを生成。')
      : key === 'fanAIWorldTitle' ? 'fanAIworld'
      : key === 'fanAIWorldIntro' ? l('Open world with autonomous NPCs, dialogue, an optional local LLM brain and battle royale.', '自主 NPC 开放世界：对话、可选本地 LLM 大脑与大逃杀。', '自律 NPC のオープンワールド。会話、任意のローカル LLM 頭脳、バトルロイヤル。')
      : key === 'mapStitch2Title' ? l('Map Stitch 2', '地图拼接 2', 'マップ結合 2')
      : key === 'mapStitch2Intro' ? l('Stitch and expand a map with per-tile layers, collision regions, a local cache and engine export.', '拼接并扩展地图：逐块图层、碰撞区域、本地缓存与引擎导出。', 'タイルごとのレイヤー、衝突領域、ローカルキャッシュ、エンジン書き出し付きでマップを結合・拡張。')
      : key === 'mapLayersTitle' ? l('Map layer editor', '地图分层编辑器', 'マップレイヤー編集')
      : key === 'freeImageTitle' || key === 'freeImageIntro' ? canvasText(lang, key)
      : key === 'customActionsTitle' ? custom.title
      : key === 'customActionsIntro' ? custom.card
      : t(key))
    const caption = t('moduleNanobananaRpgmakerSample')
    const preset = (url: string, key: string, sample?: HomeVariant['sample']): HomeVariant =>
      ({ label: t(key), open: () => openPreset(url, key), primary: true, sample })
    const climbTitle = l('Zombie B1 · Climb', '僵尸 B1 · 攀爬', 'ゾンビ B1 · はしご登り')

    const tools: HomeTool[] = [
      ...WORKFLOW_TILES.map(([mode, title, description, Icon]): HomeTool => ({
        key: mode, Icon, title: text(title), description: text(description), open: () => onSelect(mode),
        ...(mode === 'customActions' ? { badge: l('Sharpest', '最清晰', '最も鮮明') } : {}),
      })),
      ...MODULE_TILES.map(([mode, title, description, Icon]): HomeTool => ({
        key: mode, Icon, title: t(title), description: description ? t(description) : undefined, open: () => onSelect(mode),
      })),
      {
        key: 'hd2d', Icon: PictureOutlined, title: t('hd2dTitle'), description: t('hd2dIntro'), open: () => onSelect('hd2d'),
        variants: [{ label: 'HD-2D Max+1 / Max+2', open: () => onSelect('hd2d', 'max1') }],
      },
      {
        key: 'controlTest', Icon: ControlOutlined, title: t('moduleControlTest'),
        variants: [
          { label: t('moduleControlTestTopdown'), open: () => onSelect('controlTest'), primary: true },
          { label: t('moduleControlTestArcade'), open: () => onSelect('controlTestArcade'), primary: true },
        ],
      },
      {
        key: 'rpgMakerGen', Icon: ThunderboltOutlined, title: t('moduleNanobananaRpgmaker'), warning: t('moduleNanobananaRpgmakerWarn'),
        variants: [
          preset(GEM_RPGMAKER_URL_V1, 'moduleNanobananaRpgmakerGemV1',
            <Sample caption={caption} images={[{ src: gempic('RPGMAKERv1案例.png'), alt: 'RPGMaker V1 sample', style: sampleWide(180) }]} />),
          preset(GEM_RPGMAKER_URL_V1_1, 'moduleNanobananaRpgmakerGemV1_1',
            <Sample caption={caption} images={[{ src: gempic('RPGMAKERv1.1案例.png'), alt: 'RPGMaker V1.1 sample', style: sampleWide(180) }]} />),
          preset(GEM_RPGMAKER_URL_V3, 'moduleNanobananaRpgmakerGemV3'),
        ],
        extra: <RpgBattlerStudio />,
      },
      {
        key: 'gemCharacters', Icon: ThunderboltOutlined, title: t('moduleGemV2'),
        variants: [
          preset(GEM_V2_URL, 'gemV2Link1', <Sample caption={caption} images={[{ src: gempic('常规角色v2案例.gif'), alt: 'Pixel character V2 sample', style: SAMPLE_TALL }]} />),
          preset(GEM_V2_URL_2, 'gemV2Link2', <Sample caption={caption} images={[{ src: gempic('常规角色V2.2案例.gif'), alt: 'Pixel character V2.2 sample', style: SAMPLE_TALL }]} />),
          preset(GEM_V3_URL, 'gemV2Link3', <Sample caption={caption} images={[{ src: gempic('常规角色V3案例.gif'), alt: 'Pixel character V3 sample', style: SAMPLE_TALL }]} />),
        ],
      },
      {
        key: 'gemMonsters', Icon: ThunderboltOutlined, title: t('moduleGem'), description: t('moduleGemV3Desc'),
        variants: [
          preset(GEM_MONSTER_ZOMBIE_B1, 'moduleGemMonsterZombieB1', <Sample caption={caption} images={[
            { src: gempic('僵尸B1案例1.gif'), alt: 'Zombie B1 sample 1', style: SAMPLE_TALL },
            { src: gempic('僵尸B1案例2.gif'), alt: 'Zombie B1 sample 2', style: SAMPLE_TALL },
          ]} />),
          { label: climbTitle, open: () => openGenerator({ initialPrompt: zombieB1Climb, title: climbTitle }) },
          preset(GEM_MONSTER_ZOMBIE_B2, 'moduleGemMonsterZombieB2', <Sample caption={caption} images={[{ src: gempic('僵尸B2案例.gif'), alt: 'Zombie B2 sample', style: sampleWide(150) }]} />),
        ],
      },
      {
        key: 'gemCharacterV23OT', Icon: ThunderboltOutlined, title: t('moduleCharGenV23OT'), description: t('moduleCharGenV23OTDesc'),
        open: () => openPreset(GEM_CHAR_V23OT_URL, 'moduleCharGenV23OT'), opensDialog: true,
        sample: <Sample caption={caption} images={[{ src: gempic('v2.3ot案例.gif'), alt: 'Pixel character V2.3OT sample', style: SAMPLE_TALL }]} />,
      },
      {
        key: 'gemScene', Icon: ThunderboltOutlined, title: t('moduleNanobananaScene'),
        variants: [
          preset(GEM_SCENE_URL, 'nanobananaSceneLink1'), preset(GEM_SCENE_URL_2, 'nanobananaSceneLink2'),
          preset(GEM_SCENE_URL_3, 'nanobananaSceneLink3'), preset(GEM_SCENE_URL_4, 'nanobananaSceneLink4'),
        ],
      },
      {
        key: 'gemIllustration', Icon: ThunderboltOutlined, title: t('moduleIllust'), description: t('moduleIllustDesc'),
        open: () => openPreset(GEM_ILLUST_URL, 'moduleIllust'), opensDialog: true,
      },
    ]
    return new Map(tools.map(tool => [tool.key, tool]))
  }, [lang, t, onSelect, openPreset, openGenerator])
}
