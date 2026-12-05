import { Button, Card, Divider, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { useApiTemplateLauncher, useGemImagePreset } from '../lib/gemImagePrompts'
import { findTemplate } from '../lib/templateCatalog'
import { GEM_PIXEL_POTPOURRI_HUB_SLOTS } from '../lib/gemPixelUrls'
import AgentImageGenerator from './AgentImageGenerator'

const { Title } = Typography

const base =
  import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`

function publicAssetUrl(relativePath: string): string {
  const segments = relativePath.split('/').filter(Boolean).map(encodeURIComponent)
  return `${base}${segments.join('/')}`
}

interface GemPixelPotpourriHubProps {
  onBack: () => void
  /** Opens the AI Pixel Animals hub. */
  onOpenAnimals?: () => void
}

const ANIMALS_CARD = {
  en: { title: 'AI Pixel Animals', description: 'Birds, dogs and other animal sprite sheets with walk and idle presets.', open: 'Open AI Pixel Animals' },
  zh: { title: 'AI 像素动物', description: '鸟、狗等动物的序列帧模板，含行走与待机预设。', open: '打开 AI 像素动物' },
  ja: { title: 'AI ピクセル動物', description: '鳥や犬など動物のスプライトシートを、歩行・待機のプリセットで作成します。', open: 'AI ピクセル動物を開く' },
} as const

export default function GemPixelPotpourriHub({ onBack, onOpenAnimals }: GemPixelPotpourriHubProps) {
  const { t, lang } = useLanguage()
  const openPreset = useGemImagePreset()
  const openTemplate = useApiTemplateLauncher()
  const feAvatar = findTemplate('fe-avatar')

  return (
    <Card>
      <div style={{ marginBottom: 16 }}>
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>
          {t('backToHome')}
        </Button>
      </div>
      <Title level={4} style={{ marginTop: 0 }}>
        {t('moduleGemPixelPotpourri')}
      </Title>
      <AgentImageGenerator />
      <Divider />
      {feAvatar && <section aria-labelledby="potpourri-fe-fan" style={{ marginBottom: 20 }}>
        <Title level={5} id="potpourri-fe-fan">{{ en: 'Tactics RPG fan templates', zh: 'FE 同人模板', ja: 'タクティクスRPG ファンテンプレート' }[lang]}</Title>
        <Button type="primary" onClick={() => openTemplate(feAvatar.id)} style={{ minHeight: 40 }}>{feAvatar.title[lang]}</Button>
      </section>}
      {onOpenAnimals && <Card size="small" data-potpourri-animals style={{ maxWidth: 720, marginBottom: 20 }}
        title={ANIMALS_CARD[lang].title}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>{ANIMALS_CARD[lang].description}</Typography.Paragraph>
        <Button onClick={onOpenAnimals}>{ANIMALS_CARD[lang].open}</Button>
      </Card>}
      <Title level={5}>{t('gemPixelPotpourriPresets')}</Title>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 12,
          maxWidth: 720,
          alignItems: 'start',
        }}
      >
        {GEM_PIXEL_POTPOURRI_HUB_SLOTS.map((preset, i) => {
          const n = i + 1
          if (preset) {
            return (
              <div
                key={n}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  minWidth: 0,
                  gridColumn: preset.spanFullRow ? '1 / -1' : undefined,
                }}
              >
                <Button
                  type="primary"
                  block
                  onClick={() => openPreset(preset.url, preset.labelKey)}
                  style={{ minHeight: 40, whiteSpace: 'normal', height: 'auto', lineHeight: 1.25, padding: '8px 12px' }}
                >
                  {t(preset.labelKey)}
                </Button>
                {preset.previewPublicPaths ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      flexWrap: 'nowrap',
                      gap: 6,
                      overflowX: 'auto',
                      paddingBottom: 2,
                      WebkitOverflowScrolling: 'touch',
                    }}
                  >
                    {preset.previewPublicPaths.map((path, idx) => (
                      <img
                        key={idx}
                        src={publicAssetUrl(path)}
                        alt=""
                        style={{
                          flex: '0 0 auto',
                          height: 56,
                          width: 'auto',
                          maxWidth: 120,
                          objectFit: 'contain',
                          imageRendering: 'pixelated',
                          background: 'rgba(0,0,0,0.04)',
                          borderRadius: 4,
                        }}
                      />
                    ))}
                  </div>
                ) : preset.previewPublicPath ? (
                   <img
                     src={publicAssetUrl(preset.previewPublicPath)}
                     alt=""
                     style={{
                       width: '100%',
                       maxHeight: 128,
                       objectFit: 'contain',
                       imageRendering: 'pixelated',
                       background: 'rgba(0,0,0,0.04)',
                       borderRadius: 4,
                     }}
                   />
                 ) : null}
              </div>
            )
          }
          return (
            <Button key={n} type="dashed" disabled block style={{ minHeight: 40, alignSelf: 'start' }}>
              {t('gemPixelPotpourriSlot', { n })}
            </Button>
          )
        })}
      </div>
    </Card>
  )
}
