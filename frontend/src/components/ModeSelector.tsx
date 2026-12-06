import type { CSSProperties, KeyboardEvent } from 'react'
import { Card, Row, Col, Typography, Space, Button, Tooltip } from 'antd'
import { ArrowsAltOutlined, AppstoreOutlined, BlockOutlined, BugOutlined, EnvironmentOutlined, FileImageOutlined, PictureOutlined, VideoCameraOutlined, ThunderboltOutlined, BorderOuterOutlined, ScissorOutlined, SafetyOutlined, ShareAltOutlined, ControlOutlined, RocketOutlined } from '@ant-design/icons'
import RpgBattlerStudio from './RpgBattlerStudio'
import { canvasText } from '../i18n/freeImageCanvas'
import { CUSTOM_COPY } from '../lib/customActions/copy'
import { useLanguage } from '../i18n/context'
import { useGemImagePreset, zombieB1Climb } from '../lib/gemImagePrompts'
import { useAgentImageGenerator } from '../agentImage/context'
import {
  GEM_CHAR_V23OT_URL,
  GEM_ILLUST_URL,
  GEM_MONSTER_ZOMBIE_B1,
  GEM_MONSTER_ZOMBIE_B2,
  GEM_RPGMAKER_URL_V1,
  GEM_RPGMAKER_URL_V1_1,
  GEM_RPGMAKER_URL_V3,
  GEM_SCENE_URL,
  GEM_SCENE_URL_2,
  GEM_SCENE_URL_3,
  GEM_SCENE_URL_4,
  GEM_V2_URL,
  GEM_V2_URL_2,
  GEM_V3_URL,
} from '../lib/gemPixelUrls'

const { Text } = Typography

/** 首页功能卡 body：统一图标与标题横向居中；说明文 stretch 后 textAlign 居中以正常换行 */
const HOME_CARD_BODY_LARGE = {
  padding: '16px 24px',
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center' as const,
}
const HOME_CARD_BODY_LARGE_GROW = {
  ...HOME_CARD_BODY_LARGE,
  flex: 1,
}
const HOME_CARD_BODY_SMALL = {
  padding: '12px 16px',
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center' as const,
}
const HOME_DESC_TEXT: CSSProperties = {
  alignSelf: 'stretch',
  textAlign: 'center',
}
const RPGMAKER_V1_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('RPGMAKERv1案例.png')}`
const RPGMAKER_V1_1_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('RPGMAKERv1.1案例.png')}`
const GEM_MONSTER_ZOMBIE_B2_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('僵尸B2案例.gif')}`
const GEM_MONSTER_ZOMBIE_B1_SAMPLE_URL_1 = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('僵尸B1案例1.gif')}`
const GEM_MONSTER_ZOMBIE_B1_SAMPLE_URL_2 = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('僵尸B1案例2.gif')}`
const GEM_CHAR_V2_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('常规角色v2案例.gif')}`
const GEM_CHAR_V2_2_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('常规角色V2.2案例.gif')}`
const GEM_CHAR_V23OT_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('v2.3ot案例.gif')}`
const GEM_CHAR_V3_SAMPLE_URL = `${import.meta.env.BASE_URL}gempic/${encodeURIComponent('常规角色V3案例.gif')}`
const IMAGE_WORKFLOW_CARDS = [
  { mode: 'apiImage', title: 'apiCatalogTitle', description: 'apiCatalogIntro', Icon: PictureOutlined },
  { mode: 'freeImage', title: 'freeImageTitle', description: 'freeImageIntro', Icon: PictureOutlined },
  { mode: 'uiIcons', title: 'uiIconsTitle', description: 'uiIconsIntro', Icon: AppstoreOutlined },
  { mode: 'starterCharacter', title: 'starterCharacterTitle', description: 'starterCharacterIntro', Icon: PictureOutlined },
  { mode: 'turnaround', title: 'sequenceTurnaroundTitle', description: 'sequenceTurnaroundIntro', Icon: ArrowsAltOutlined },
  { mode: 'actionPack', title: 'actionPackTitle', description: 'actionPackIntro', Icon: ArrowsAltOutlined },
  { mode: 'customActions', title: 'customActionsTitle', description: 'customActionsIntro', Icon: AppstoreOutlined },
  { mode: 'skeletalAnimator', title: 'skeletalAnimatorTitle', description: 'skeletalAnimatorIntro', Icon: BlockOutlined },
  { mode: 'terrainEditor', title: 'terrainEditorTitle', description: 'terrainEditorIntro', Icon: EnvironmentOutlined },
  { mode: 'scenePlayground', title: 'scenePlaygroundTitle', description: 'scenePlaygroundIntro', Icon: EnvironmentOutlined },
  { mode: 'fanAIWorld', title: 'fanAIWorldTitle', description: 'fanAIWorldIntro', Icon: EnvironmentOutlined },
  { mode: 'sceneDraw', title: 'sceneDrawTitle', description: 'sceneDrawIntro', Icon: PictureOutlined },
  { mode: 'cameraView', title: 'cameraViewTitle', description: 'cameraViewIntro', Icon: VideoCameraOutlined },
  { mode: 'photoEditor', title: 'photoEditorTitle', description: 'photoEditorIntro', Icon: PictureOutlined },
  { mode: 'wawaji', title: 'wawajiTitle', description: 'wawajiIntro', Icon: ScissorOutlined },
  { mode: 'modelChat', title: 'modelChatTitle', description: 'modelChatIntro', Icon: PictureOutlined },
  { mode: 'wanVideo', title: 'wanVideoTitle', description: 'wanVideoIntro', Icon: VideoCameraOutlined },
  { mode: 'mapStitch2', title: 'mapStitch2Title', description: 'mapStitch2Intro', Icon: EnvironmentOutlined },
  { mode: 'mapLayers', title: 'mapLayersTitle', description: 'mapLayersIntro', Icon: EnvironmentOutlined },
  { mode: 'gifLayers', title: 'gifLayersTitle', description: 'gifLayersIntro', Icon: BlockOutlined },
  { mode: 'tileAdjust', title: 'tileAdjustTitle', description: 'tileAdjustIntro', Icon: BorderOuterOutlined },
  { mode: 'videoTimeline', title: 'videoTimelineTitle', description: 'videoTimelineIntro', Icon: VideoCameraOutlined },
  { mode: 'freeSequence', title: 'sequenceFreeSequenceTitle', description: 'sequenceFreeSequenceIntro', Icon: RocketOutlined },
  { mode: 'reskin', title: 'sequenceReskinTitle', description: 'sequenceReskinIntro', Icon: PictureOutlined },
  { mode: 'spriteEquipment', title: 'spriteEquipmentTitle', description: 'spriteEquipmentIntro', Icon: PictureOutlined },
  { mode: 'effects', title: 'sequenceEffectsTitle', description: 'sequenceEffectsIntro', Icon: ThunderboltOutlined },
  { mode: 'layerComposer', title: 'layerComposerTitle', description: 'layerComposerIntro', Icon: BlockOutlined },
  { mode: 'tileMap', title: 'tileMapTitle', description: 'tileMapIntro', Icon: BorderOuterOutlined },
  { mode: 'modelOptimizer', title: 'modelOptimizerTitle', description: 'modelOptimizerIntro', Icon: BlockOutlined },
] as const

export type AppMode =
  | 'video'
  | 'image'
  | 'gif'
  | 'spritesheet'
  | 'characterLibrary'
  | 'replaceCharacter'
  | 'skelForm'
  | 'resourceLibrary'
  | 'buildingGenerator'
  | 'worldGenerator'
  | 'npcPlugin'
  | 'npcPluginIntro'
  | 'wuxiaDream'
  | 'spriteadjust'
  | 'pixelate'
  | 'expandshrink'
  | 'matte'
  | 'geminiwatermark'
  | 'nanobananaFullChar'
  | 'seedanceWatermark'
  | 'assetsAndSource'
  | 'controlTest'
  | 'controlTestArcade'
  | 'roninPro'
  | 'mapStitch'
  | 'infiniteMap'
  | 'aiPixelAnimals'
  | 'gemPixelPotpourri'
  | 'hd2d'
  | 'skill'
  | 'pixelLab'
  | 'rpgMaker'
  | typeof IMAGE_WORKFLOW_CARDS[number]['mode']
  | null

interface Props {
  onSelect: (mode: AppMode, layout?: 'max1') => void
}

export default function ModeSelector({ onSelect }: Props) {
  const { t, lang } = useLanguage()
  const cardText = (key: string) => key === 'apiCatalogTitle' ? {en:'API generation', zh:'API 生图', ja:'API 画像生成'}[lang] :
    key === 'apiCatalogIntro' ? {en:'One Image action sheets, Free Sequence and Quick Reskin.',zh:'一图系列动作图集、自由序列与快速换皮。',ja:'1枚絵アクションシート、自由シーケンス、クイック着せ替え。'}[lang] :
    key === 'uiIconsTitle' ? {en:'UI & Icons', zh:'UI&图标', ja:'UI＆アイコン'}[lang] :
    key === 'uiIconsIntro' ? {en:'Extract one UI element from a screenshot or generate a transparent game icon.',zh:'从截图中提取单个 UI 元素，或生成透明游戏图标。',ja:'スクリーンショットから UI 要素を抽出、または透明なゲームアイコンを生成。'}[lang] :
    key === 'fanAIWorldTitle' ? 'fanAIworld' :
    key === 'mapStitch2Title' ? {en:'Map Stitch 2', zh:'地图拼接 2', ja:'マップ結合 2'}[lang] :
    key === 'mapStitch2Intro' ? {en:'Stitch and expand a map with per-tile layers, collision regions, a local cache and engine export.',zh:'拼接并扩展地图：逐块图层、碰撞区域、本地缓存与引擎导出。',ja:'タイルごとのレイヤー、衝突領域、ローカルキャッシュ、エンジン書き出し付きでマップを結合・拡張。'}[lang] :
    key === 'mapLayersTitle' ? {en:'Map layer editor', zh:'地图分层编辑器', ja:'マップレイヤー編集'}[lang] :
    key === 'fanAIWorldIntro' ? {en:'Open world with autonomous NPCs, dialogue, an optional local LLM brain and battle royale.',zh:'自主 NPC 开放世界：对话、可选本地 LLM 大脑与大逃杀。',ja:'自律 NPC のオープンワールド。会話、任意のローカル LLM 頭脳、バトルロイヤル。'}[lang] :
    key === 'freeImageTitle' || key === 'freeImageIntro' ? canvasText(lang, key) :
    key === 'customActionsTitle' || key === 'customActionsIntro' ? CUSTOM_COPY[lang][key === 'customActionsTitle' ? 'title' : 'card'] : t(key)
  const openPreset = useGemImagePreset()
  const { openGenerator } = useAgentImageGenerator()
  const climbTitle = { en: 'Zombie B1 · Climb', zh: '僵尸 B1 · 攀爬', ja: 'ゾンビ B1 · はしご登り' }[lang]

  function handlePresetKey(event: KeyboardEvent, url: string, labelKey: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    openPreset(url, labelKey)
  }

  return (
    <>
      <Row gutter={24} style={{ marginTop: 8, marginBottom: 24 }} align="stretch">
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              minHeight: 0,
              width: '100%',
            }}
          >
            <ControlOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleControlTest')}</Text>
            </div>
            <Space size="small" style={{ marginTop: 12, justifyContent: 'center', width: '100%', alignSelf: 'stretch' }} wrap>
              <Button type="primary" size="small" onClick={() => onSelect('controlTest')}>
                {t('moduleControlTestTopdown')}
              </Button>
              <Button type="primary" size="small" onClick={() => onSelect('controlTestArcade')}>
                {t('moduleControlTestArcade')}
              </Button>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('mapStitch')}
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              minHeight: 0,
              width: '100%',
            }}
          >
            <EnvironmentOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleMapStitch')}</Text>
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('video')}
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              minHeight: 0,
              width: '100%',
            }}
          >
            <VideoCameraOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleVideo')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleVideoDesc')}
            </Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              minHeight: 0,
              width: '100%',
            }}
          >
            <ThunderboltOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleNanobananaRpgmaker')}</Text>
            </div>
            <Text style={{ display: 'block', marginTop: 4, fontSize: 12, color: '#b55233', fontWeight: 600 }}>
              ! {t('moduleNanobananaRpgmakerWarn')}
            </Text>
            <Space size="small" style={{ marginTop: 12, justifyContent: 'center', width: '100%', alignSelf: 'stretch' }} wrap>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={RPGMAKER_V1_SAMPLE_URL}
                      alt="RPGMaker V1 sample"
                      style={{ width: 180, imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_RPGMAKER_URL_V1, 'moduleNanobananaRpgmakerGemV1')}>
                  {t('moduleNanobananaRpgmakerGemV1')}
                </Button>
              </Tooltip>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={RPGMAKER_V1_1_SAMPLE_URL}
                      alt="RPGMaker V1.1 sample"
                      style={{ width: 180, imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_RPGMAKER_URL_V1_1, 'moduleNanobananaRpgmakerGemV1_1')}>
                  {t('moduleNanobananaRpgmakerGemV1_1')}
                </Button>
              </Tooltip>
              <Button type="primary" size="small" onClick={() => openPreset(GEM_RPGMAKER_URL_V3, 'moduleNanobananaRpgmakerGemV3')}>
                {t('moduleNanobananaRpgmakerGemV3')}
              </Button>
              <RpgBattlerStudio />
            </Space>
          </Card>
        </Col>
      </Row>
      <Row gutter={24} style={{ marginTop: 8 }} justify="start">
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            styles={{ body: HOME_CARD_BODY_SMALL }}
            style={{ textAlign: 'center', borderColor: '#9a8b78', flex: 1, minHeight: 140, width: '100%' }}
          >
            <ThunderboltOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 13 }}>{t('moduleGemV2')}</Text>
            </div>
            <Space size="small" style={{ marginTop: 12, justifyContent: 'center', width: '100%', alignSelf: 'stretch' }}>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={GEM_CHAR_V2_SAMPLE_URL}
                      alt="Pixel character V2 sample"
                      style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_V2_URL, 'gemV2Link1')}>
                  {t('gemV2Link1')}
                </Button>
              </Tooltip>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={GEM_CHAR_V2_2_SAMPLE_URL}
                      alt="Pixel character V2.2 sample"
                      style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_V2_URL_2, 'gemV2Link2')}>
                  {t('gemV2Link2')}
                </Button>
              </Tooltip>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={GEM_CHAR_V3_SAMPLE_URL}
                      alt="Pixel character V3 sample"
                      style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_V3_URL, 'gemV2Link3')}>
                  {t('gemV2Link3')}
                </Button>
              </Tooltip>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            styles={{ body: HOME_CARD_BODY_SMALL }}
            style={{ textAlign: 'center', borderColor: '#9a8b78', flex: 1, minHeight: 140, width: '100%' }}
          >
            <ThunderboltOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 13 }}>{t('moduleGem')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
              {t('moduleGemV3Desc')}
            </Text>
            <Space size="small" style={{ marginTop: 12, justifyContent: 'center', width: '100%', alignSelf: 'stretch' }} wrap>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 280 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <img
                        src={GEM_MONSTER_ZOMBIE_B1_SAMPLE_URL_1}
                        alt="Zombie B1 sample 1"
                        style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                      />
                      <img
                        src={GEM_MONSTER_ZOMBIE_B1_SAMPLE_URL_2}
                        alt="Zombie B1 sample 2"
                        style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                      />
                    </div>
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_MONSTER_ZOMBIE_B1, 'moduleGemMonsterZombieB1')}>
                  {t('moduleGemMonsterZombieB1')}
                </Button>
              </Tooltip>
              <Button size="small" onClick={() => openGenerator({initialPrompt: zombieB1Climb, title: climbTitle})}>{climbTitle}</Button>
              <Tooltip
                placement="bottom"
                overlayStyle={{ maxWidth: 240 }}
                title={
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                    <img
                      src={GEM_MONSTER_ZOMBIE_B2_SAMPLE_URL}
                      alt="Zombie B2 sample"
                      style={{ width: 150, imageRendering: 'pixelated', borderRadius: 4 }}
                    />
                  </div>
                }
              >
                <Button type="primary" size="small" onClick={() => openPreset(GEM_MONSTER_ZOMBIE_B2, 'moduleGemMonsterZombieB2')}>
                  {t('moduleGemMonsterZombieB2')}
                </Button>
              </Tooltip>
            </Space>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Tooltip
            placement="bottom"
            overlayStyle={{ maxWidth: 240 }}
            title={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Text style={{ color: '#fff', fontSize: 12 }}>{t('moduleNanobananaRpgmakerSample')}</Text>
                <img
                  src={GEM_CHAR_V23OT_SAMPLE_URL}
                  alt="Pixel character V2.3OT sample"
                  style={{ height: 96, width: 'auto', objectFit: 'contain', imageRendering: 'pixelated', borderRadius: 4 }}
                />
              </div>
            }
          >
            <Card
              hoverable
              role="button"
              tabIndex={0}
              aria-haspopup="dialog"
              aria-label={t('moduleCharGenV23OT')}
              onClick={() => openPreset(GEM_CHAR_V23OT_URL, 'moduleCharGenV23OT')}
              onKeyDown={(event) => handlePresetKey(event, GEM_CHAR_V23OT_URL, 'moduleCharGenV23OT')}
              styles={{ body: HOME_CARD_BODY_SMALL }}
              style={{ textAlign: 'center', cursor: 'pointer', borderColor: '#9a8b78', flex: 1, minHeight: 140, minWidth: 0 }}
            >
              <ThunderboltOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
              <div style={{ lineHeight: 1.4 }}>
                <Text strong style={{ fontSize: 13 }}>{t('moduleCharGenV23OT')}</Text>
              </div>
              <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
                {t('moduleCharGenV23OTDesc')}
              </Text>
            </Card>
          </Tooltip>
        </Col>
        <Col xs={24} sm={12} md={6} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('matte')}
            styles={{ body: HOME_CARD_BODY_SMALL }}
            style={{ textAlign: 'center', cursor: 'pointer', borderColor: '#9a8b78', flex: 1, minHeight: 140, width: '100%' }}
          >
            <ScissorOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 13 }}>{t('moduleMatte')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
              {t('moduleMatteDesc')}
            </Text>
          </Card>
        </Col>
      </Row>
      <Row gutter={24} style={{ marginTop: 8, marginBottom: 24 }} align="stretch">
          <Col xs={24} md={6} style={{ display: 'flex' }}>
            <Card
              hoverable
              styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
              style={{
                textAlign: 'center',
                borderColor: '#9a8b78',
                background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
                borderWidth: 2,
                flex: 1,
                minHeight: 0,
                width: '100%',
              }}
            >
              <ThunderboltOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
              <div style={{ lineHeight: 1.4 }}>
                <Text strong style={{ fontSize: 15 }}>{t('moduleNanobananaScene')}</Text>
              </div>
              <Space size="small" style={{ marginTop: 12, justifyContent: 'center', width: '100%', alignSelf: 'stretch' }} wrap>
                <Button type="primary" size="small" onClick={() => openPreset(GEM_SCENE_URL, 'nanobananaSceneLink1')}>
                  {t('nanobananaSceneLink1')}
                </Button>
                <Button type="primary" size="small" onClick={() => openPreset(GEM_SCENE_URL_2, 'nanobananaSceneLink2')}>
                  {t('nanobananaSceneLink2')}
                </Button>
                <Button type="primary" size="small" onClick={() => openPreset(GEM_SCENE_URL_3, 'nanobananaSceneLink3')}>
                  {t('nanobananaSceneLink3')}
                </Button>
                <Button type="primary" size="small" onClick={() => openPreset(GEM_SCENE_URL_4, 'nanobananaSceneLink4')}>
                  {t('nanobananaSceneLink4')}
                </Button>
              </Space>
            </Card>
          </Col>
          <Col xs={24} md={6} style={{ display: 'flex' }}>
            <Card
              hoverable
              role="button"
              tabIndex={0}
              aria-haspopup="dialog"
              aria-label={t('moduleIllust')}
              onClick={() => openPreset(GEM_ILLUST_URL, 'moduleIllust')}
              onKeyDown={(event) => handlePresetKey(event, GEM_ILLUST_URL, 'moduleIllust')}
              styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
              style={{
                textAlign: 'center',
                cursor: 'pointer',
                borderColor: '#9a8b78',
                background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
                borderWidth: 2,
                flex: 1,
                minHeight: 0,
                minWidth: 0,
              }}
            >
              <ThunderboltOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
              <div style={{ lineHeight: 1.4 }}>
                <Text strong style={{ fontSize: 15 }}>{t('moduleIllust')}</Text>
              </div>
              <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
                {t('moduleIllustDesc')}
              </Text>
            </Card>
          </Col>
          <Col xs={24} md={6} style={{ display: 'flex' }}>
            <Card
              hoverable
              onClick={() => onSelect('nanobananaFullChar')}
              styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
              style={{
                textAlign: 'center',
                cursor: 'pointer',
                borderColor: '#9a8b78',
                background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
                borderWidth: 2,
                flex: 1,
                minHeight: 0,
                width: '100%',
              }}
            >
              <ThunderboltOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
              <div style={{ lineHeight: 1.4 }}>
                <Text strong style={{ fontSize: 15 }}>{t('moduleNanobananaFullChar')}</Text>
              </div>
            </Card>
          </Col>
          <Col xs={24} md={6} style={{ display: 'flex' }}>
            <Card
              hoverable
              onClick={() => onSelect('spriteadjust')}
              styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
              style={{
                textAlign: 'center',
                cursor: 'pointer',
                borderColor: '#9a8b78',
                background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
                borderWidth: 2,
                flex: 1,
                minHeight: 0,
                width: '100%',
              }}
            >
              <BorderOuterOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
              <div style={{ lineHeight: 1.4 }}>
                <Text strong style={{ fontSize: 15 }}>{t('moduleSpriteAdjust')}</Text>
              </div>
              <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
                {t('moduleSpriteAdjustDesc')}
              </Text>
            </Card>
          </Col>
      </Row>
      <Row gutter={24} style={{ marginTop: 8 }}>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('gif')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <FileImageOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('moduleGif')}</Text>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
            {t('moduleGifDesc')}
          </Text>
        </Card>
      </Col>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('spritesheet')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <BorderOuterOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('moduleSpriteSheet')}</Text>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
            {t('moduleSpriteSheetDesc')}
          </Text>
        </Card>
      </Col>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('image')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <PictureOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('moduleImage')}</Text>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
            {t('moduleImageDesc')}
          </Text>
        </Card>
      </Col>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('pixelate')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <BlockOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('modulePixelate')}</Text>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
            {t('modulePixelateDesc')}
          </Text>
        </Card>
      </Col>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('geminiwatermark')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <SafetyOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('moduleGeminiWatermark')}</Text>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={{ flex: '1 1 0' }} style={{ display: 'flex', minWidth: 0 }}>
        <Card
          hoverable
          onClick={() => onSelect('expandshrink')}
          styles={{ body: HOME_CARD_BODY_SMALL }}
          style={{
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: '#9a8b78',
            flex: 1,
            minHeight: 140,
            width: '100%',
          }}
        >
          <ArrowsAltOutlined style={{ fontSize: 32, color: '#b55233', marginBottom: 8, display: 'block' }} />
          <div style={{ lineHeight: 1.4 }}>
            <Text strong style={{ fontSize: 13 }}>{t('moduleExpandShrink')}</Text>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 11, lineHeight: 1.35, ...HOME_DESC_TEXT }}>
            {t('moduleExpandShrinkDesc')}
          </Text>
        </Card>
      </Col>
    </Row>
      <Row gutter={24} style={{ marginTop: 8, marginBottom: 24 }} align="stretch">
        <Col xs={24} md={12} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('roninPro')}
            styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              width: '100%',
            }}
          >
            <RocketOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleRoninPro')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleRoninProDesc')}
            </Text>
          </Card>
        </Col>
        <Col xs={24} md={12} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('infiniteMap')}
            styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              width: '100%',
            }}
          >
            <EnvironmentOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleInfiniteMap')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleInfiniteMapDesc')}
            </Text>
          </Card>
        </Col>
      </Row>
      <Row gutter={24} style={{ marginTop: 8, marginBottom: 24 }} align="stretch">
        <Col xs={24} md={8} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('aiPixelAnimals')}
            styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              width: '100%',
            }}
          >
            <BugOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleAiPixelAnimals')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleAiPixelAnimalsDesc')}
            </Text>
          </Card>
        </Col>
        <Col xs={24} md={8} style={{ display: 'flex' }}>
          <Card
            hoverable
            onClick={() => onSelect('gemPixelPotpourri')}
            styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              width: '100%',
            }}
          >
            <AppstoreOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleGemPixelPotpourri')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleGemPixelPotpourriDesc')}
            </Text>
          </Card>
        </Col>
        <Col xs={24} md={8} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Card
            hoverable
            role="button"
            tabIndex={0}
            aria-label={t('hd2dTitle')}
            onClick={() => onSelect('hd2d')}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onSelect('hd2d')
            }}
            styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              flex: 1,
              width: '100%',
            }}
          >
            <PictureOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('hd2dTitle')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('hd2dIntro')}
            </Text>
          </Card>
          <Button onClick={() => onSelect('hd2d', 'max1')}>HD-2D Max+1 / Max+2</Button>
        </Col>
      </Row>
      <Row gutter={[24, 16]} style={{ marginTop: 8, marginBottom: 24 }}>
        {IMAGE_WORKFLOW_CARDS.map(({ mode, title, description, Icon }) => (
          <Col key={mode} xs={24} sm={12} md={8} lg={6} style={{ display: 'flex' }}>
            <Card
              hoverable
              role="button"
              tabIndex={0}
              aria-label={cardText(title)}
              onClick={() => onSelect(mode)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onSelect(mode)
              }}
              styles={{ body: HOME_CARD_BODY_LARGE_GROW }}
              style={{ cursor: 'pointer', borderColor: '#9a8b78', background: '#ede6dc', flex: 1 }}
            >
              <Icon aria-hidden="true" style={{ fontSize: 32, color: '#b55233', marginBottom: 12 }} />
              <Text strong>{cardText(title)}</Text>
              <Text type="secondary" style={{ ...HOME_DESC_TEXT, display: 'block', marginTop: 6 }}>
                {cardText(description)}
              </Text>
            </Card>
          </Col>
        ))}
      </Row>
      <Row gutter={24} style={{ marginTop: 8, marginBottom: 24 }}>
        <Col xs={24} md={12}>
          <Card
            hoverable
            onClick={() => onSelect('seedanceWatermark')}
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              height: '100%',
            }}
          >
            <VideoCameraOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleSeedanceWatermarkRemover')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleSeedanceWatermarkRemoverDesc')}
            </Text>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card
            hoverable
            onClick={() => onSelect('assetsAndSource')}
            styles={{ body: HOME_CARD_BODY_LARGE }}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              borderColor: '#9a8b78',
              background: 'linear-gradient(135deg, #ede6dc 0%, #e8dfd4 100%)',
              borderWidth: 2,
              height: '100%',
            }}
          >
            <ShareAltOutlined style={{ fontSize: 36, color: '#b55233', marginBottom: 12, display: 'block' }} />
            <div style={{ lineHeight: 1.4 }}>
              <Text strong style={{ fontSize: 15 }}>{t('moduleAssetsAndSource')}</Text>
            </div>
            <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12, lineHeight: 1.4, ...HOME_DESC_TEXT }}>
              {t('moduleAssetsAndSourceDesc')}
            </Text>
          </Card>
        </Col>
      </Row>
    </>
  )
}
