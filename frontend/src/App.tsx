import { lazy, Suspense, useState, useEffect, useRef, useCallback } from 'react'
import { ArrowLeftOutlined, HistoryOutlined, PictureOutlined } from '@ant-design/icons'
import { App as AntdApp, Button, Card, ConfigProvider, Layout, message, Modal, Spin, Steps } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import enUS from 'antd/locale/en_US'
import jaJP from 'antd/locale/ja_JP'
import type { ThemeConfig } from 'antd'
import AgentImageProvider from './agentImage/Provider'
import { useAgentImageGenerator } from './agentImage/context'
import { AuthProvider } from './auth/context'
import { LocalWorkspaceProvider } from './localWorkspace/context'
import { ImageStashProvider } from './stash/context'
import { useLanguage } from './i18n/context'
import ImageStashPanel from './components/ImageStashPanel'
import AgentImageHistory from './components/AgentImageHistory'
import FeatureIndex, { type HomeTheme } from './components/FeatureIndex'
import { homeKeys } from './config/featureDestinations'
import { useAppRoute } from './config/useAppRoute'
import type { Terrain } from './lib/terrain'
import type { Refinement, RefineSession } from './lib/worldRefine'
import type { WorldOptions } from './lib/worldTypes'
import type { EffectTemplateHandoff } from './lib/effectLibrary'
import type { CharacterHandoffTarget } from './lib/characterHandoff'
import type { LocalResultHandoff } from './lib/reskinLocalSources'
import type { HostedDirectionSheet } from './lib/perfectDirectionsHistory'
import GifFrameConverter from './components/GifFrameConverter'
import Hd2dCharacterSheets from './components/Hd2dCharacterSheets'
import RoninLoginButton from './components/RoninLoginButton'
import ImageExpandShrink from './components/ImageExpandShrink'
import ImagePixelate from './components/ImagePixelate'
import ImageSequenceStudio from './components/ImageSequenceStudio'
import LayerComposerHub from './components/smartLayerComposer/LayerComposerHub'
import ImageResizeStroke from './components/ImageResizeStroke'
import ImageModuleEntry from './components/ImageResizeStroke/ImageModuleEntry'
import ImageFineProcess from './components/ImageResizeStroke/ImageFineProcess'
import ApiImageCatalog from './components/ApiImageCatalog'
import { returnToCanvas } from './components/freeImage/canvasSink'
import ModeSelector from './components/ModeSelector'
import SpriteSheetTool from './components/SpriteSheetTool'
import SpriteSheetAdjust from './components/SpriteSheetAdjust'
import FreeImageCanvas from './components/FreeImageCanvas'
import StarterCharacter from './components/StarterCharacter'
import TileMapEditor from './components/TileMapEditor'
import ImageGeminiWatermark from './components/ImageGeminiWatermark'
import NanobananaFullChar from './components/NanobananaFullChar'
import SeedanceWatermarkRemover from './components/SeedanceWatermarkRemover'
import AssetsAndSourceShare from './components/AssetsAndSourceShare'
import ControlTest from './components/ControlTest'
import RoninPro from './components/RoninPro'
import AiPixelAnimalsHub from './components/AiPixelAnimalsHub'
import GemPixelPotpourriHub from './components/GemPixelPotpourriHub'
import InfiniteMapPlaceholder from './components/InfiniteMapPlaceholder'
import MapStitch from './components/MapStitch'

const ImageMatte = lazy(() => import('./components/ImageMatte'))
const CharacterLibrary = lazy(() => import('./components/CharacterLibrary'))
const ResourceLibrary = lazy(() => import('./components/ResourceLibrary'))
const ActionPackStudio = lazy(() => import('./components/ActionPackStudio'))
const CustomActions = lazy(() => import('./components/CustomActions'))
const SkeletalAnimator = lazy(() => import('./components/SkeletalAnimator'))
const SkelFormWorkbench = lazy(() => import('./components/SkelFormWorkbench'))
const TerrainEditor = lazy(() => import('./components/TerrainEditor'))
const WorldGenerator = lazy(() => import('./components/WorldGenerator'))
const BuildingGenerator = lazy(() => import('./components/BuildingGenerator'))
const NpcPluginStudio = lazy(() => import('./components/NpcPluginStudio'))
const WuxiaDream = lazy(() => import('./components/WuxiaDream'))
const VideoTimeline = lazy(() => import('./components/VideoTimeline'))
const SpriteEquipment = lazy(() => import('./components/SpriteEquipment'))
const ScenePlayground = lazy(() => import('./components/ScenePlayground'))
const SceneCharacterDraw = lazy(() => import('./components/SceneCharacterDraw'))
const CameraViewStudio = lazy(() => import('./components/CameraViewStudio'))
const MapStitchLayers = lazy(() => import('./components/MapStitchLayers'))
const WawajiWorkshop = lazy(() => import('./components/WawajiWorkshop'))
const ModelChatStudio = lazy(() => import('./components/ModelChatStudio'))
const WanVideoStudio = lazy(() => import('./components/WanVideoStudio'))
const ModelOptimizer = lazy(() => import('./components/ModelOptimizer'))
const UiIconStudio = lazy(() => import('./components/UiIconStudio'))
const FanAIWorld = lazy(() => import('./components/fanAIWorld/FanAIWorld'))
const SkillPage = lazy(() => import('./components/SkillPage'))
const PixelLabHub = lazy(() => import('./components/PixelLabHub'))
const RpgMakerStudio = lazy(() => import('./components/RpgMakerStudio'))
import { PIXEL_LAB_BACK } from './components/pixelLabEntries'
import { RONIN_PRO_BACK } from './components/roninProEntries'
import ParamsStep from './components/ParamsStep'
import UploadStep from './components/UploadStep'
import type { JobParams } from './api'
import type { Lang } from './i18n/locales'
import './App.css'

const { Header, Content, Footer } = Layout

const antdLocales: Record<Lang, typeof zhCN> = { zh: zhCN, en: enUS, ja: jaJP }

function getGemToken(): number {
  const now = new Date()
  const D = now.getUTCDate()
  const H = now.getUTCHours()
  return (D * 7) + (H * 13) + 520
}

export type Step = 'upload' | 'params'

const STEP_KEYS: Step[] = ['upload', 'params']

function ignoreEditorShortcut(event: KeyboardEvent) {
  const el = document.activeElement
  return event.ctrlKey || event.metaKey || event.altKey
    || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT'
    || (el instanceof HTMLElement && el.isContentEditable)
    || [...document.querySelectorAll('[role="dialog"]')].some(dialog => !dialog.closest('.migration-notice-modal') && dialog.getClientRects().length > 0)
}

function AppHeaderRight({ lang, setLang, onOpenDirections }: { lang: Lang; setLang: (l: Lang) => void; onOpenDirections: (sheet: HostedDirectionSheet) => void }) {
  const { t } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const [showAgentImageHistory, setShowAgentImageHistory] = useState(false)
  return (
    <>
      <div className="app-header-lang">
        {(['zh', 'en', 'ja'] as const).map((l) => (
          <button
            key={l}
            type="button"
            className={`app-header-lang-btn ${lang === l ? 'active' : ''}`}
            onClick={() => setLang(l)}
          >
            {l === 'zh' ? '中' : l === 'en' ? 'EN' : '日'}
          </button>
        ))}
      </div>
      <RoninLoginButton />
      <Button
        type="text"
        icon={<HistoryOutlined />}
        title={t('agentImageHistoryTitle')}
        aria-label={t('agentImageHistoryTitle')}
        onClick={() => setShowAgentImageHistory(true)}
      />
      <AgentImageHistory open={showAgentImageHistory} onClose={() => setShowAgentImageHistory(false)} onOpenDirections={onOpenDirections} />
      <Button
        type="primary"
        icon={<PictureOutlined />}
        aria-label={t('agentImageOpen')}
        title={t('agentImageOpen')}
        onClick={() => openGenerator()}
      />
    </>
  )
}

function App() {
  const { lang, setLang, t } = useLanguage()
  const [gemToken, setGemToken] = useState(() => getGemToken())
  const [theme, setTheme] = useState<HomeTheme>(() => {
    try { const v = localStorage.getItem('frameronin-theme'); if (v === 'forest' || v === 'ocean') return v } catch { /* use default theme */ }
    return 'wasteland'
  })
  const stashPanel = useRef<{ open: () => void }>(null)
  const [sequenceReference, setSequenceReference] = useState<File>()
  const [controlAction, setControlAction] = useState<{ file: File; fps: number }>()
  const [librarySheet, setLibrarySheet] = useState<{file: File; columns: number; rows: number}>()
  const [effectTemplate, setEffectTemplate] = useState<EffectTemplateHandoff>()
  const [tavernNpc, setTavernNpc] = useState<File>()
  /** Terrain handed to the Terrain Editor; `refine` is set when it came from a world and can be applied back. */
  const [worldTerrain, setWorldTerrain] = useState<{ terrain: Terrain; refine?: { source: 'worldGenerator' | 'wuxiaDream'; session: RefineSession; options: WorldOptions } }>()
  /** A terrain applied back from the Terrain Editor, for the tool it came from. */
  const [refinedTerrain, setRefinedTerrain] = useState<{ source: 'worldGenerator' | 'wuxiaDream'; refinement: Refinement }>()
  const [reskinSource, setReskinSource] = useState<LocalResultHandoff>()
  const [directionsGrid, setDirectionsGrid] = useState<HostedDirectionSheet>()
  /** The Free Image card sent to Character Turnaround; its direction sheet can come back as a branch card. */
  const [canvasReturn, setCanvasReturn] = useState<string>()
  /** One-shot data passed from one tool to the next; dropped whenever a tool is left. */
  const clearHandoffs = useCallback(() => {
    setControlAction(undefined)
    setLibrarySheet(undefined)
    setWorldTerrain(undefined)
    setRefinedTerrain(undefined)
    setTavernNpc(undefined)
    setEffectTemplate(undefined)
    setSequenceReference(undefined)
    setReskinSource(undefined)
    setDirectionsGrid(undefined)
    setCanvasReturn(undefined)
  }, [])
  const {
    mode, setMode, labReturn, roninReturn, wallTiles, hd2dLayout, roninProFeature, setRoninProFeature,
    imageSubMode, setImageSubMode, goHome, openTool, openFromLab, openFromRonin,
  } = useAppRoute(clearHandoffs)
  const [showMigrationNotice, setShowMigrationNotice] = useState(true)
  /** 常规处理 → 精细处理 图稿传递 */
  const [imageHandoffToFine, setImageHandoffToFine] = useState<File | null>(null)
  /** Starter and Perfect Directions hand one character image to another tool. */
  /** A recovered hosted Perfect Directions sheet opens in Character Turnaround for slicing. */
  const openDirectionsGrid = useCallback((sheet: HostedDirectionSheet) => {
    clearHandoffs()
    setDirectionsGrid(sheet)
    setMode('turnaround')
  }, [clearHandoffs, setMode])
  const handOffCharacter = useCallback((file: File, next: CharacterHandoffTarget) => {
    // A recovered sheet or reskin source was for the tool being left; a later visit must not re-import it.
    setDirectionsGrid(undefined)
    setReskinSource(undefined)
    setCanvasReturn(undefined)
    if (next === 'fine') {
      setImageHandoffToFine(file)
      setImageSubMode('fine')
      setMode('image')
      return
    }
    setSequenceReference(file)
    setMode(next)
  }, [setImageSubMode, setMode])

  useEffect(() => {
    const id = setInterval(() => setGemToken(getGemToken()), 60_000)
    return () => clearInterval(id)
  }, [])
  const [step, setStep] = useState<Step>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [params, setParams] = useState<JobParams>({
    fps: 12,
    frame_range: { start_sec: 0, end_sec: 5 },
    max_frames: 300,
    target_size: { w: 256, h: 256 },
    transparent: true,
    padding: 0,
    spacing: 0,
    layout_mode: 'fixed_columns',
    columns: 4,
    matte_strength: 0.6,
    crop_mode: 'tight_bbox',
  })
  const currentStep = STEP_KEYS.indexOf(step)

  /** 任意大功能内按 B 返回首页（输入框内不触发，避免误触） */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode === null) return
      if (e.code !== 'KeyB') return
      if (ignoreEditorShortcut(e)) return
      e.preventDefault()
      if (mode === 'video') {
        setStep('upload')
        setFile(null)
      }
      goHome()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, goHome])

  /** 首页快捷键：R/T/N → RoninPro 子模块、S → Sprite Sheet 调整等 */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode !== null || e.shiftKey || ignoreEditorShortcut(e) || showMigrationNotice) return
      const target = homeKeys[e.code]
      if (!target || !('mode' in target)) return
      e.preventDefault()
      openTool(target.mode, target.feature)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, showMigrationNotice, openTool])

  const wastelandTheme: ThemeConfig = {
    token: {
      colorPrimary: '#b55233',
      colorPrimaryHover: '#c45c3e',
      colorPrimaryActive: '#9a4529',
      colorBorder: '#9a8b78',
      colorBorderSecondary: '#b8a898',
      colorBgContainer: '#ede6dc',
      colorBgLayout: '#c9bfb0',
      colorText: '#3d3428',
      colorTextSecondary: '#6b5d4d',
    },
    components: {
      Card: {
        headerBg: 'transparent',
      },
      Steps: {
        colorPrimary: '#b55233',
        colorText: '#3d3428',
        colorTextDescription: '#6b5d4d',
      },
    },
  }

  const accent = theme === 'ocean' ? '#24608b' : '#326e51'
  const selectedTheme = theme === 'wasteland' ? wastelandTheme : { ...wastelandTheme, token: { ...wastelandTheme.token,
    colorPrimary: accent, colorPrimaryHover: accent, colorPrimaryActive: accent,
    colorBgContainer: theme === 'ocean' ? '#f0f6fa' : '#edf5ee', colorBgLayout: theme === 'ocean' ? '#c4d7e4' : '#c8d9c9' } }
  return (
    <ConfigProvider locale={antdLocales[lang]} theme={selectedTheme}>
      <AuthProvider>
      <LocalWorkspaceProvider>
      <ImageStashProvider>
      <AntdApp>
      <AgentImageProvider>
      <ImageStashPanel ref={stashPanel} />
      <Layout className="app-layout" data-theme={theme}>
        <Modal
          className="migration-notice-modal"
          centered
          closable={false}
          keyboard={false}
          maskClosable={false}
          footer={null}
          open={mode === null && showMigrationNotice}
          width={680}
        >
          <div className="migration-notice">
            <div className="migration-notice-kicker">网站迁移通知</div>
            <h2 className="migration-notice-title">网站迁移至新地址：</h2>
            <a
              className="migration-notice-url"
              href="https://frameronin.com"
              rel="noopener noreferrer"
            >
              frameronin.com
            </a>
            <p className="migration-notice-note">备注：联系qq 719937402</p>
            <div className="migration-notice-actions">
              <Button
                className="migration-notice-primary"
                type="primary"
                size="large"
                href="https://frameronin.com"
              >
                点击前往新地址
              </Button>
              <Button
                className="migration-notice-secondary"
                type="text"
                size="small"
                onClick={() => setShowMigrationNotice(false)}
              >
                继续使用
              </Button>
            </div>
          </div>
        </Modal>
        <Header className="app-header">
          <div className="app-header-bg" aria-hidden="true" />
          <div className="app-header-content">
            <div className="app-header-left">
              <img src={`${import.meta.env.BASE_URL}logopix.png`} alt="FrameRonin" className="app-header-logo" />
              <div className="app-header-text">
                <div className="app-header-row">
                  <h1 className="app-header-brand">FrameRonin</h1>
                  <span className="app-header-ver">V3</span>
                </div>
                <p className="app-header-subtitle">{t('subtitle')}</p>
              </div>
            </div>
            <div className="app-header-right">
              <AppHeaderRight lang={lang} setLang={setLang} onOpenDirections={openDirectionsGrid} />
            </div>
          </div>
        </Header>
        <Content
          className={mode === 'apiImage' ? 'app-content api-image-content' : mode === 'tileMap' || mode === 'tileAdjust' ? 'app-content tile-map-content' : 'app-content'}
          style={
            mode === 'spriteadjust'
              ? { maxWidth: 1120, width: '100%' }
              : mode === 'mapStitch' || mode === 'mapStitch2'
                ? {
                    width: '100%',
                    maxWidth: 'none',
                    margin: 0,
                    padding: 0,
                  }
              : mode === 'infiniteMap' || mode === 'fanAIWorld'
                ? {
                    width: '80%',
                    maxWidth: 'none',
                    marginLeft: 'auto',
                    marginRight: 'auto',
                    paddingTop: 12,
                    paddingBottom: 12,
                    paddingLeft: 16,
                    paddingRight: 16,
                    boxSizing: 'border-box',
                  }
                : undefined
          }
        >
          {labReturn && !roninReturn && mode !== null && mode !== 'pixelLab' && (
            <Button type="link" icon={<ArrowLeftOutlined />} style={{ marginBottom: 8 }} onClick={() => goHome()}>{PIXEL_LAB_BACK[lang]}</Button>
          )}
          {roninReturn && mode !== null && mode !== 'roninPro' && (
            <Button type="link" icon={<ArrowLeftOutlined />} style={{ marginBottom: 8 }} onClick={() => goHome()}>{RONIN_PRO_BACK[lang]}</Button>
          )}
          {mode === null ? (
            <Card>
              <FeatureIndex onSelect={openTool} onStash={() => stashPanel.current?.open()} onOpenDirections={openDirectionsGrid} theme={theme} onTheme={value => {
                setTheme(value)
                try { localStorage.setItem('frameronin-theme', value) } catch { /* current session remains usable */ }
              }}>
              <ModeSelector
                onSelect={(m, layout) => {
                  if (m === 'image') setImageHandoffToFine(null)
                  openTool(m, layout)
                }}
              />
              </FeatureIndex>
            </Card>
          ) : mode === 'apiImage' ? (
            <ApiImageCatalog onBack={goHome} onFollowUp={handOffCharacter} onOpenSheetPro={() => openTool('roninPro', 'sheetPro')} />
          ) : mode === 'image' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => imageSubMode === 'select' ? goHome() : setImageSubMode('select')}
                >
                  {imageSubMode === 'select' ? t('backToHome') : t('back')}
                </Button>
              </div>
              {imageSubMode === 'select' ? (
                <ImageModuleEntry onSelect={setImageSubMode} />
              ) : imageSubMode === 'normal' ? (
                <ImageResizeStroke
                  onSendToFineProcess={(blob, suggestedFilename) => {
                    const name = /\.(png|jpe?g|webp)$/i.test(suggestedFilename)
                      ? suggestedFilename
                      : `${suggestedFilename}.png`
                    setImageHandoffToFine(new File([blob], name, { type: 'image/png' }))
                    setImageSubMode('fine')
                  }}
                />
              ) : (
                <ImageFineProcess
                  handoffFile={imageHandoffToFine}
                  onHandoffConsumed={() => setImageHandoffToFine(null)}
                />
              )}
            </Card>
          ) : mode === 'gif' || mode === 'gifLayers' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <GifFrameConverter initialMode={mode === 'gifLayers' ? 'layered' : undefined} />
            </Card>
          ) : mode === 'resourceLibrary' ? (
            <Suspense fallback={<Spin />}><ResourceLibrary onBack={goHome} /></Suspense>
          ) : mode === 'characterLibrary' ? (
            <Suspense fallback={<Spin />}><CharacterLibrary onBack={goHome} onControl={(file, fps) => {
              setControlAction({ file, fps })
              setMode('controlTest')
            }} onEdit={next => {
              setLibrarySheet(next)
              setMode('spritesheet')
            }} /></Suspense>
          ) : mode === 'spritesheet' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <SpriteSheetTool initialSheet={librarySheet} />
            </Card>
          ) : mode === 'pixelate' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <ImagePixelate
                onSendToFineProcess={(blob, name) => {
                  setImageHandoffToFine(new File([blob], name, { type: blob.type || 'image/png' }))
                  setImageSubMode('fine')
                  setMode('image')
                }}
              />
            </Card>
          ) : mode === 'expandshrink' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <ImageExpandShrink />
            </Card>
          ) : mode === 'matte' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <Suspense fallback={<div style={{ padding: 48, textAlign: 'center' }}><Spin size="large" /></div>}>
                <ImageMatte />
              </Suspense>
            </Card>
          ) : mode === 'spriteadjust' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <SpriteSheetAdjust />
            </Card>
          ) : mode === 'geminiwatermark' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <ImageGeminiWatermark />
            </Card>
          ) : mode === 'nanobananaFullChar' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <NanobananaFullChar />
            </Card>
          ) : mode === 'seedanceWatermark' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <SeedanceWatermarkRemover />
            </Card>
          ) : mode === 'assetsAndSource' ? (
            <Card>
              <div style={{ marginBottom: 16 }}>
                <Button
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => goHome()}
                >
                  {t('backToHome')}
                </Button>
              </div>
              <AssetsAndSourceShare />
            </Card>
          ) : mode === 'controlTest' ? (
            <ControlTest initialAction={controlAction} onBack={() => goHome()} variant="topdown" />
          ) : mode === 'controlTestArcade' ? (
            <ControlTest onBack={() => goHome()} variant="arcade" />
          ) : mode === 'roninPro' ? (
            <Card>
              <RoninPro
                onBack={goHome}
                feature={roninProFeature}
                onFeatureChange={setRoninProFeature}
                onNavigate={openFromRonin}
                onSendToFineProcess={(blob, suggestedFilename) => {
                  const name = /\.(png|jpe?g|webp)$/i.test(suggestedFilename)
                    ? suggestedFilename
                    : `${suggestedFilename}.png`
                  setImageHandoffToFine(new File([blob], name, { type: blob.type || 'image/png' }))
                  setImageSubMode('fine')
                  setMode('image')
                }}
              />
            </Card>
          ) : mode === 'mapStitch' || mode === 'mapStitch2' ? (
            <MapStitch onBack={() => goHome()} version={mode === 'mapStitch2' ? 2 : 1} onSwitchVersion={v => setMode(v === 2 ? 'mapStitch2' : 'mapStitch')} />
          ) : mode === 'mapLayers' ? (
            <Suspense fallback={<Spin />}><MapStitchLayers onBack={() => goHome()} /></Suspense>
          ) : mode === 'infiniteMap' ? (
            <InfiniteMapPlaceholder onBack={() => goHome()} />
          ) : mode === 'fanAIWorld' ? (
            <Suspense fallback={<Spin />}><FanAIWorld onBack={() => goHome()} onOpenScenePlayground={() => setMode('scenePlayground')} /></Suspense>
          ) : mode === 'aiPixelAnimals' ? (
            <AiPixelAnimalsHub onBack={() => goHome()} />
          ) : mode === 'gemPixelPotpourri' ? (
            <GemPixelPotpourriHub onBack={() => goHome()} onOpenAnimals={() => setMode('aiPixelAnimals')} />
          ) : mode === 'scenePlayground' ? (
            <Suspense fallback={<Spin />}><ScenePlayground initialNpc={tavernNpc} onBack={() => goHome()} /></Suspense>
          ) : mode === 'sceneDraw' ? (
            <Suspense fallback={<Spin />}><SceneCharacterDraw onBack={() => goHome()}
              onScene={file => { setTavernNpc(file); setMode('scenePlayground') }} /></Suspense>
          ) : mode === 'uiIcons' ? (
            <Suspense fallback={<Spin />}><UiIconStudio onBack={() => goHome()} /></Suspense>
          ) : mode === 'skill' ? (
            <Suspense fallback={<Spin />}><SkillPage onBack={goHome} /></Suspense>
          ) : mode === 'pixelLab' ? (
            <Suspense fallback={<Spin />}><PixelLabHub onBack={goHome} onOpen={openFromLab} /></Suspense>
          ) : mode === 'rpgMaker' ? (
            <Suspense fallback={<Spin />}><RpgMakerStudio onBack={goHome} /></Suspense>
          ) : mode === 'cameraView' ? (
            <Suspense fallback={<Spin />}><CameraViewStudio onBack={() => goHome()} /></Suspense>
          ) : mode === 'photoEditor' ? (
            <Card><Button type="text" onClick={() => goHome()}>{t('backToHome')}</Button>
              <h2>{t('photoEditorTitle')}</h2>
              <iframe title={t('photoEditorTitle')} sandbox="allow-scripts allow-downloads" allow="fullscreen" referrerPolicy="no-referrer"
                src={import.meta.env.BASE_URL + 'photocraft-0.10.0/index.html'}
                style={{ display: 'block', width: '100%', height: '75vh', border: 'none' }} />
            </Card>
          ) : mode === 'wawaji' ? (
            <Suspense fallback={<Spin />}><WawajiWorkshop onBack={() => goHome()} onNavigate={openTool} /></Suspense>
          ) : mode === 'modelChat' ? (
            <Suspense fallback={<Spin />}><ModelChatStudio onBack={() => goHome()} /></Suspense>
          ) : mode === 'wanVideo' ? (
            <Suspense fallback={<Spin />}><WanVideoStudio onBack={() => goHome()} onUseVideo={video => {
              setFile(video); setStep('params'); setMode('video')
            }} /></Suspense>
          ) : mode === 'spriteEquipment' || mode === 'replaceCharacter' ? (
            <Suspense fallback={<Spin />}>
              <SpriteEquipment initialOperation={mode === 'replaceCharacter' ? 'replace' : 'hold'} initialCharacter={mode === 'spriteEquipment' ? sequenceReference : undefined} onBack={() => mode === 'replaceCharacter' ? setMode('reskin') : goHome()} onContinue={(next, reference) => handOffCharacter(reference, next)} />
            </Suspense>
          ) : mode === 'videoTimeline' ? (
            <Suspense fallback={<Spin />}><VideoTimeline onBack={() => goHome()} /></Suspense>
          ) : mode === 'terrainEditor' ? (
            <Suspense fallback={<Spin />}><TerrainEditor initialTerrain={worldTerrain?.terrain} onBack={goHome} onSwitchView={() => openTool('worldGenerator')}
              applyTo={worldTerrain?.refine && { target: worldTerrain.refine.source, session: worldTerrain.refine.session, options: worldTerrain.refine.options,
                onApply: refinement => { const source = worldTerrain.refine!.source; setRefinedTerrain({ source, refinement }); setMode(source) } }} /></Suspense>
          ) : mode === 'worldGenerator' ? (
            <Suspense fallback={<Spin />}><WorldGenerator onBack={goHome} onSwitchView={() => openTool('terrainEditor')}
              refined={refinedTerrain?.source === 'worldGenerator' ? refinedTerrain.refinement : undefined} onOpenTerrain={(session, options) => {
                setWorldTerrain({ terrain: session.terrain, refine: { source: 'worldGenerator', session, options } })
                setMode('terrainEditor')
              }} /></Suspense>
          ) : mode === 'buildingGenerator' ? (
            <Suspense fallback={<Spin />}><BuildingGenerator onBack={goHome} /></Suspense>
          ) : mode === 'npcPlugin' || mode === 'npcPluginIntro' ? (
            <Suspense fallback={<Spin />}><NpcPluginStudio intro={mode === 'npcPluginIntro'} onBack={goHome} /></Suspense>
          ) : mode === 'wuxiaDream' ? (
            <Suspense fallback={<Spin />}><WuxiaDream onBack={goHome} onOpenTool={setMode}
              refined={refinedTerrain?.source === 'wuxiaDream' ? refinedTerrain.refinement : undefined} onRefineTerrain={(session, options) => {
                setWorldTerrain({ terrain: session.terrain, refine: { source: 'wuxiaDream', session, options } })
                setMode('terrainEditor')
              }} /></Suspense>
          ) : mode === 'skelForm' ? (
            <Suspense fallback={<Spin />}><SkelFormWorkbench onBack={goHome} /></Suspense>
          ) : mode === 'skeletalAnimator' ? (
            <Suspense fallback={<Spin />}><SkeletalAnimator onBack={() => goHome()} onOpenSkelForm={() => setMode('skelForm')} /></Suspense>
          ) : mode === 'actionPack' ? (
            <Suspense fallback={<Spin />}><ActionPackStudio onBack={() => goHome()} /></Suspense>
          ) : mode === 'customActions' ? (
            <Suspense fallback={<Spin />}><CustomActions onBack={() => goHome()} /></Suspense>
          ) : mode === 'hd2d' ? (
            <Hd2dCharacterSheets initialLayout={hd2dLayout} onBack={() => goHome()} onReskin={handoff => { setReskinSource(handoff); setMode('reskin') }} />
          ) : mode === 'turnaround' || mode === 'freeSequence' || mode === 'reskin' || mode === 'effects' ? (
            <>{mode === 'reskin' && <Button onClick={() => setMode('replaceCharacter')}>{{ en: 'Replace a single character', zh: '换人物（单帧）', ja: '1コマのキャラクターを交換' }[lang]}</Button>}
            <ImageSequenceStudio key={mode} mode={mode} initialReference={sequenceReference} effectTemplate={effectTemplate} onFollowUp={handOffCharacter}
              reskinSource={mode === 'reskin' ? reskinSource : undefined} directionsGrid={mode === 'turnaround' ? directionsGrid : undefined}
              onReturnToCanvas={mode === 'turnaround' && canvasReturn ? file => {
                setCanvasReturn(undefined)
                setSequenceReference(undefined)
                returnToCanvas(file, { parent: canvasReturn, prompt: 'Perfect Directions' }).catch(error => void message.error(String(error)))
                setMode('freeImage')
              } : undefined}
              onOpenSheetPro={() => openTool('roninPro', 'sheetPro')}
              onOpenEffectTemplate={template => { setEffectTemplate(template); setSequenceReference(undefined); setMode('freeSequence') }} onBack={() => {
              setSequenceReference(undefined)
              goHome()
            }} /></>
          ) : mode === 'freeImage' ? (
            <FreeImageCanvas onBack={() => goHome()} onHandoff={(target, card, source) => {
              if (target === 'fine') { setImageHandoffToFine(card); setImageSubMode('fine'); setMode('image'); return }
              setSequenceReference(card)
              setCanvasReturn(target === 'turnaround' ? source.id : undefined)
              setMode(target)
            }} />
          ) : mode === 'starterCharacter' ? (
            <StarterCharacter onBack={() => goHome()} onUseCandidate={handOffCharacter} />
          ) : mode === 'layerComposer' ? (
            <LayerComposerHub onBack={() => goHome()} />
          ) : mode === 'tileMap' || mode === 'tileAdjust' ? (
            <TileMapEditor onBack={goHome} initialRule={wallTiles ? 'wall16' : 'terrain16'} initialMode={mode === 'tileAdjust' ? 'adjust' : undefined} />
          ) : mode === 'modelOptimizer' ? (
            <Suspense fallback={<Spin />}><ModelOptimizer onBack={() => goHome()} /></Suspense>
          ) : (
            <>
              <Steps
                current={currentStep}
                onChange={(idx) => setStep(STEP_KEYS[idx])}
                items={[
                  { title: t('stepUpload') },
                  { title: t('stepParams') },
                ]}
                style={{ marginBottom: 32 }}
              />
              <Card>
                <div style={{ marginBottom: 16 }}>
                  <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => { goHome(); setStep('upload'); setFile(null) }}
                  >
                    {t('backToHome')}
                  </Button>
                </div>
                {step === 'upload' && (
                  <UploadStep
                    file={file}
                    onFileChange={setFile}
                    onNext={() => setStep('params')}
                  />
                )}
                {step === 'params' && (
                  <ParamsStep
                    file={file}
                    params={params}
                    onParamsChange={setParams}
                  />
                )}
              </Card>
            </>
          )}
        </Content>
        <Footer className="app-footer">
          <div className="app-footer-inner">
            <div className="app-footer-copyright">
              <span>© {new Date().getFullYear()} FrameRonin</span>
              <span className="app-footer-sep">·</span>
              <span className="app-footer-powered">
                {t('poweredBy')}{' '}
                <img src={`${import.meta.env.BASE_URL}ronincat.png`} alt="RoninCat" className="app-footer-avatar" />
                <strong>RoninCat</strong>
              </span>
              <span className="app-footer-sep">·</span>
              <a href="https://github.com/systemchester/FrameRonin" target="_blank" rel="noopener noreferrer" className="app-footer-source">
                {t('footerSourceCode')}
              </a>
              <span className="app-footer-sep">·</span>
              <span className="app-footer-gem-token" title={t('footerGemTokenTitle')}>
                {t('footerGemToken')}: {gemToken}
              </span>
            </div>
            <div className="app-footer-ronin-support">
              {t('footerRoninSupport')}:{' '}
              <span
                role="button"
                tabIndex={0}
                className="app-footer-source app-footer-ronin-address app-footer-ronin-copy"
                onClick={() => {
                  navigator.clipboard.writeText('0xFe15f8251949E3Ce6A311b49a180588b65c8e80C')
                  message.success(t('footerRoninCopySuccess'))
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLSpanElement).click()}
              >
                0xFe15f8251949E3Ce6A311b49a180588b65c8e80C
              </span>
            </div>
          </div>
        </Footer>
      </Layout>
      </AgentImageProvider>
      </AntdApp>
      </ImageStashProvider>
      </LocalWorkspaceProvider>
      </AuthProvider>
    </ConfigProvider>
  )
}

export default App
