import { useState } from 'react'
import { Button, Card, Col, Row, Typography } from 'antd'
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  ClusterOutlined,
  ExperimentOutlined,
  ExpandOutlined,
  ForkOutlined,
  GiftOutlined,
  MergeCellsOutlined,
  ScissorOutlined,
  SoundOutlined,
} from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import RoninProAdvancedPixel from './RoninProAdvancedPixel'
import RoninProAudioCompress from './RoninProAudioCompress'
import RoninProCustomScale from './RoninProCustomScale'
import RoninProCustomSlice from './RoninProCustomSlice'
import RoninProCustomWorkflow from './RoninProCustomWorkflow'
import RoninProDuplicateFrames from './RoninProDuplicateFrames'
import RoninProNftClaim from './RoninProNftClaim'
import RoninProRseprite from './RoninProRseprite'
import RoninProScatterSlice from './RoninProScatterSlice'
import RoninProIsometric from './RoninProIsometric'
import ImagePixelate from './ImagePixelate'
import LargeMapSplit from './LargeMapSplit'
import RoninProSheetPro from './RoninProSheetPro'
import RoninProUnifySize from './RoninProUnifySize'
import GifFrameConverterLayers from './GifFrameConverterLayers'
import SmartLayerComposer from './smartLayerComposer/SmartLayerComposer'

const ACCENT = '#b55233'
const ICON_BOX = 44

type LocalText = Record<'zh' | 'en' | 'ja', string>

/** Entries whose copy lives here instead of the shared locale table. */
const LOCAL_ENTRY_TEXT: Record<string, { title: LocalText; desc: LocalText }> = {
  gifComposer: {
    title: { zh: 'GIF 合成器', en: 'GIF Composer', ja: 'GIF 合成ツール' },
    desc: {
      zh: '将最多 16 个 GIF、图片序列和精灵图作为图层合成，调整位置、缩放、旋转、透明度与动画时序。',
      en: 'Compose up to 16 GIFs, image sequences and sprite sheets as layers with position, scale, rotation, opacity and timing.',
      ja: '最大 16 個の GIF・画像シーケンス・スプライトシートをレイヤーとして合成し、位置・拡大縮小・回転・不透明度・タイミングを調整します。',
    },
  },
  layerComposer: {
    title: { zh: '智能图层合成', en: 'Smart Layer Composer', ja: 'スマートレイヤー合成' },
    desc: {
      zh: '人物序列图自动切帧，逐帧叠加武器与特效，绘制遮挡，导出图层 ZIP、Godot 工程与武器库。',
      en: 'Split a character sheet, place weapon and effect layers per frame, paint occlusion, export layer ZIPs, Godot scenes and weapon libraries.',
      ja: 'キャラクターシートを分割し、フレームごとに武器とエフェクトを重ね、遮蔽を描いて、レイヤー ZIP・Godot・武器ライブラリを書き出します。',
    },
  },
}

const RONIN_FEATURE_ENTRIES = [
  {
    id: 'gifComposer' as const,
    Icon: MergeCellsOutlined,
    titleKey: 'gifComposer',
    descKey: 'gifComposer',
  },
  {
    id: 'layerComposer' as const,
    Icon: ClusterOutlined,
    titleKey: 'layerComposer',
    descKey: 'layerComposer',
  },
  {
    id: 'pixelAlignment' as const,
    Icon: AppstoreOutlined,
    titleKey: 'pixelAlignmentTitle',
    descKey: 'pixelAlignmentDesc',
  },
  {
    id: 'pixelEngine' as const,
    Icon: ExperimentOutlined,
    titleKey: 'pixelEngineTitle',
    descKey: 'pixelEngineDesc',
  },
  {
    id: 'isometric' as const,
    Icon: AppstoreOutlined,
    titleKey: 'isoTitle',
    descKey: 'isoDesc',
  },
  {
    id: 'largeMapSplit' as const,
    Icon: ScissorOutlined,
    titleKey: 'largeMapSplitTitle',
    descKey: 'largeMapSplitDesc',
  },
  {
    id: 'sheetPro' as const,
    Icon: AppstoreOutlined,
    titleKey: 'roninProSheetPro',
    descKey: 'roninProSheetProHint',
  },
  {
    id: 'scatterSlice' as const,
    Icon: ScissorOutlined,
    titleKey: 'roninProScatterSlice',
    descKey: 'roninProScatterSliceDesc',
  },
  {
    id: 'customSlice' as const,
    Icon: ScissorOutlined,
    titleKey: 'roninProCustomSlice',
    descKey: 'roninProCustomSliceHint',
  },
  {
    id: 'customScale' as const,
    Icon: ExpandOutlined,
    titleKey: 'roninProCustomScale',
    descKey: 'roninProCustomScaleHint',
  },
  {
    id: 'audioCompress' as const,
    Icon: SoundOutlined,
    titleKey: 'roninProAudioCompress',
    descKey: 'roninProAudioCompressCardDesc',
  },
  {
    id: 'unifySize' as const,
    Icon: MergeCellsOutlined,
    titleKey: 'roninProUnifySize',
    descKey: 'roninProUnifySizeHint',
  },
  {
    id: 'duplicateFrames' as const,
    Icon: ClusterOutlined,
    titleKey: 'roninProDupFrames',
    descKey: 'roninProDupFramesCardDesc',
  },
  {
    id: 'customWorkflow' as const,
    Icon: ForkOutlined,
    titleKey: 'roninProCustomWorkflow',
    descKey: 'roninProCustomWorkflowHint',
  },
  {
    id: 'advancedPixel' as const,
    Icon: ExperimentOutlined,
    titleKey: 'roninProAdvancedPixel',
    descKey: 'roninProAdvancedPixelCardDesc',
  },
  {
    id: 'nftClaim' as const,
    Icon: GiftOutlined,
    titleKey: 'roninProNftClaim',
    descKey: 'roninProNftClaimDesc',
  },
  {
    id: 'rseprite' as const,
    Icon: AppstoreOutlined,
    titleKey: 'roninProRseprite',
    descKey: 'roninProRsepriteCardDesc',
  },
]

interface RoninProProps {
  onBack?: () => void
  initialFeature?: string | null
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function RoninPro({
  onBack,
  initialFeature = null,
  onSendToFineProcess,
}: RoninProProps) {
  const { t, lang } = useLanguage()
  const label = (key: string, kind: 'title' | 'desc') => LOCAL_ENTRY_TEXT[key]?.[kind][lang] ?? t(key)
  const [displayedFeature, setActiveFeature] = useState(initialFeature)
  const shellMaxWidth =
    displayedFeature === 'customWorkflow' || displayedFeature === 'rseprite' || displayedFeature === 'sheetPro' || displayedFeature === 'scatterSlice' ||
    displayedFeature === 'layerComposer' || displayedFeature === 'gifComposer'
      ? 'min(calc(100vw - 40px), 1920px)'
      : 1200

  return (
    <div
      style={{
        padding: '20px 24px 32px',
        maxWidth: shellMaxWidth,
        margin: '0 auto',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          marginBottom: displayedFeature ? 16 : 20,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        {displayedFeature ? (
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => setActiveFeature(null)}>
            {t('roninProBack')}
          </Button>
        ) : onBack ? (
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>
            {t('backToHome')}
          </Button>
        ) : null}
        <Typography.Title level={4} style={{ margin: 0 }}>
          RoninPro
        </Typography.Title>
      </div>

      {!displayedFeature ? (
        <div>
          <Typography.Paragraph
            type="secondary"
            style={{
              marginBottom: 24,
              marginTop: 0,
              fontSize: 14,
              lineHeight: 1.65,
              maxWidth: 720,
            }}
          >
            {t('moduleRoninProDesc')}
          </Typography.Paragraph>
          <Row gutter={[20, 20]}>
            {RONIN_FEATURE_ENTRIES.map(({ id, Icon, titleKey, descKey }) => (
              <Col key={id} xs={24} sm={24} md={12} lg={12}>
                <Card
                  hoverable
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setActiveFeature(id)
                    }
                  }}
                  styles={{
                    body: {
                      padding: '18px 20px',
                      height: '100%',
                    },
                  }}
                  style={{
                    height: '100%',
                    minHeight: 112,
                    borderRadius: 10,
                    transition: 'box-shadow 0.2s ease, transform 0.2s ease',
                  }}
                  onClick={() => setActiveFeature(id)}
                >
                  <div
                    style={{
                      display: 'flex',
                      gap: 16,
                      alignItems: 'flex-start',
                      height: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: ICON_BOX,
                        height: ICON_BOX,
                        borderRadius: 10,
                        background: 'linear-gradient(145deg, rgba(181,82,51,0.14) 0%, rgba(181,82,51,0.06) 100%)',
                        border: '1px solid rgba(181,82,51,0.22)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon style={{ fontSize: 22, color: ACCENT }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Typography.Text
                        strong
                        style={{
                          fontSize: 15,
                          display: 'block',
                          marginBottom: 8,
                          color: 'var(--ant-color-text)',
                        }}
                      >
                        {label(titleKey, 'title')}
                      </Typography.Text>
                      <Typography.Text
                        type="secondary"
                        style={{
                          fontSize: 12,
                          lineHeight: 1.6,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical' as const,
                          overflow: 'hidden',
                        }}
                      >
                        {label(descKey, 'desc')}
                      </Typography.Text>
                    </div>
                  </div>
                </Card>
              </Col>
            ))}
          </Row>
        </div>
      ) : displayedFeature === 'pixelAlignment' || displayedFeature === 'pixelEngine' ? (
        <ImagePixelate key={displayedFeature} workbench={displayedFeature === 'pixelAlignment' ? 'alignment' : 'engine'} onSendToFineProcess={onSendToFineProcess} />
      ) : displayedFeature === 'isometric' ? (
        <RoninProIsometric />
      ) : displayedFeature === 'largeMapSplit' ? (
        <LargeMapSplit />
      ) : displayedFeature === 'customSlice' ? (
        <RoninProCustomSlice />
      ) : displayedFeature === 'scatterSlice' ? (
        <RoninProScatterSlice />
      ) : displayedFeature === 'customScale' ? (
        <RoninProCustomScale />
      ) : displayedFeature === 'audioCompress' ? (
        <RoninProAudioCompress />
      ) : displayedFeature === 'unifySize' ? (
        <RoninProUnifySize />
      ) : displayedFeature === 'duplicateFrames' ? (
        <RoninProDuplicateFrames />
      ) : displayedFeature === 'sheetPro' ? (
        <RoninProSheetPro />
      ) : displayedFeature === 'customWorkflow' ? (
        <RoninProCustomWorkflow onSendToFineProcess={onSendToFineProcess} />
      ) : displayedFeature === 'advancedPixel' ? (
        <RoninProAdvancedPixel />
      ) : displayedFeature === 'nftClaim' ? (
        <RoninProNftClaim />
      ) : displayedFeature === 'rseprite' ? (
        <RoninProRseprite />
      ) : displayedFeature === 'gifComposer' ? (
        <GifFrameConverterLayers />
      ) : displayedFeature === 'layerComposer' ? (
        <SmartLayerComposer />
      ) : null}
    </div>
  )
}
