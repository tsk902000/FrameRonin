import { useState, type ReactNode } from 'react'
import { Button, Card, Col, Row, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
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
import RoninProPixelEngine from './RoninProPixelEngine'
import RoninProSimpleCrop from './RoninProSimpleCrop'
import ImagePixelate from './ImagePixelate'
import LargeMapSplit from './LargeMapSplit'
import RoninProSheetPro from './RoninProSheetPro'
import RoninProUnifySize from './RoninProUnifySize'
import GifFrameConverter from './GifFrameConverter'
import ImageExpandShrink from './ImageExpandShrink'
import ImageGeminiWatermark from './ImageGeminiWatermark'
import SmartLayerComposer from './smartLayerComposer/SmartLayerComposer'
import {
  CONTROL_TEST_CHOICES,
  RONIN_FEATURE_ENTRIES,
  resolveRoninFeature,
  roninNavigationTarget,
  type RoninProNavigation,
} from './roninProEntries'

const ACCENT = '#b55233'
const ICON_BOX = 44
const WIDE_FEATURES = new Set(['customWorkflow', 'rseprite', 'sheetPro', 'scatterSlice', 'pixelEngine', 'simpleCrop', 'gifComposer', 'layerComposer'])

interface RoninProProps {
  onBack?: () => void
  /** The open sub-tool (null for the landing page). With onFeatureChange the parent owns it; otherwise it is only the starting one. */
  feature?: string | null
  /** Called when the user opens or leaves a sub-tool, so the parent can keep the URL in step. */
  onFeatureChange?: (feature: string | null) => void
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
  /** Opens a full-page module (Map Stitch 2, Tile Editor Pro, Control Test, Scene Character Draw…). */
  onNavigate?: (mode: RoninProNavigation['mode'], feature?: string) => void
}

type SendToFine = RoninProProps['onSendToFineProcess']

function renderFeature(id: string, onSendToFineProcess: SendToFine): ReactNode {
  switch (id) {
    case 'pixelAlignment': return <ImagePixelate workbench="alignment" onSendToFineProcess={onSendToFineProcess} />
    case 'pixelEngine': return <RoninProPixelEngine onSendToFineProcess={onSendToFineProcess} />
    case 'isometric': return <RoninProIsometric />
    case 'largeMapSplit': return <LargeMapSplit />
    case 'customSlice': return <RoninProCustomSlice />
    case 'scatterSlice': return <RoninProScatterSlice />
    case 'customScale': return <RoninProCustomScale />
    case 'audioCompress': return <RoninProAudioCompress />
    case 'unifySize': return <RoninProUnifySize />
    case 'duplicateFrames': return <RoninProDuplicateFrames />
    case 'sheetPro': return <RoninProSheetPro />
    case 'customWorkflow': return <RoninProCustomWorkflow onSendToFineProcess={onSendToFineProcess} />
    case 'advancedPixel': return <RoninProAdvancedPixel />
    case 'nftClaim': return <RoninProNftClaim />
    case 'rseprite': return <RoninProRseprite />
    case 'simpleCrop': return <RoninProSimpleCrop onSendToFineProcess={onSendToFineProcess} />
    case 'gifComposer': return <GifFrameConverter initialMode="layered" />
    case 'expandShrink': return <ImageExpandShrink />
    case 'geminiWatermark': return <ImageGeminiWatermark />
    case 'layerComposer': return <SmartLayerComposer />
    default: return null
  }
}

interface FeatureCardProps {
  title: string
  desc: string
  icon: ReactNode
  onOpen: () => void
}

function FeatureCard({ title, desc, icon, onOpen }: FeatureCardProps) {
  return (
    <Card
      hoverable
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      styles={{ body: { padding: '18px 20px', height: '100%' } }}
      style={{ height: '100%', minHeight: 112, borderRadius: 10, transition: 'box-shadow 0.2s ease, transform 0.2s ease' }}
      onClick={onOpen}
    >
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', height: '100%' }}>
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
          {icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Typography.Text strong style={{ fontSize: 15, display: 'block', marginBottom: 8, color: 'var(--ant-color-text)' }}>
            {title}
          </Typography.Text>
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, lineHeight: 1.6, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' }}
          >
            {desc}
          </Typography.Text>
        </div>
      </div>
    </Card>
  )
}

export default function RoninPro({
  onBack,
  feature = null,
  onFeatureChange,
  onSendToFineProcess,
  onNavigate,
}: RoninProProps) {
  const { t, lang } = useLanguage()
  const [localFeature, setLocalFeature] = useState(() => resolveRoninFeature(feature))
  // With onFeatureChange the parent (URL route) owns the open sub-tool; otherwise `feature` only seeds it.
  const ownedFeature = onFeatureChange ? resolveRoninFeature(feature) : localFeature
  // Full-page modules are opened by navigation (the route resolves their deep links), never shown inside the hub.
  const displayedFeature = roninNavigationTarget(ownedFeature) ? null : ownedFeature
  const setActiveFeature = onFeatureChange ?? setLocalFeature
  const shellMaxWidth = displayedFeature && WIDE_FEATURES.has(displayedFeature) ? 'min(calc(100vw - 40px), 1920px)' : 1200

  /** Embedded tools open inside the hub; full-page modules navigate on the click itself, so Back returns here. */
  const open = (id: string) => {
    const target = roninNavigationTarget(id)
    if (!target) setActiveFeature(id)
    else onNavigate?.(target.mode, target.feature)
  }

  const grid = (
    <div>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 24, marginTop: 0, fontSize: 14, lineHeight: 1.65, maxWidth: 720 }}>
        {t('moduleRoninProDesc')}
      </Typography.Paragraph>
      <Row gutter={[20, 20]}>
        {RONIN_FEATURE_ENTRIES.map(({ id, Icon, titleKey, descKey, title, desc }) => (
          <Col key={id} xs={24} sm={24} md={12} lg={12}>
            <FeatureCard
              title={title?.[lang] ?? t(titleKey ?? id)}
              desc={desc?.[lang] ?? t(descKey ?? id)}
              icon={<Icon style={{ fontSize: 22, color: ACCENT }} />}
              onOpen={() => open(id)}
            />
          </Col>
        ))}
      </Row>
    </div>
  )

  const controlTestPicker = (
    <Row gutter={[20, 20]}>
      {CONTROL_TEST_CHOICES.map(choice => (
        <Col key={choice.id} xs={24} md={12}>
          <FeatureCard
            title={choice.title[lang]}
            desc={choice.desc[lang]}
            icon={<ArrowLeftOutlined rotate={180} style={{ fontSize: 22, color: ACCENT }} />}
            onOpen={() => onNavigate?.(choice.target.mode, choice.target.feature)}
          />
        </Col>
      ))}
    </Row>
  )

  return (
    <div style={{ padding: '20px 24px 32px', maxWidth: shellMaxWidth, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: displayedFeature ? 16 : 20, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
      {!displayedFeature ? grid : displayedFeature === 'controlTest' ? controlTestPicker : renderFeature(displayedFeature, onSendToFineProcess)}
    </div>
  )
}
