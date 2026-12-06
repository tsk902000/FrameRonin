import { ArrowLeftOutlined, ExperimentOutlined } from '@ant-design/icons'
import { Button, Card, Typography } from 'antd'
import inventory from '../config/hostedIndex.json'
import { destinations, type Destination } from '../config/featureDestinations'
import { useLanguage } from '../i18n/context'
import { PIXEL_LAB_ENTRIES } from './pixelLabEntries'

interface PixelLabHubProps {
  onBack: () => void
  onOpen: (destination: Destination) => void
}

const COPY = {
  en: { title: 'Pixel Lab', intro: 'Experimental tools for pixel art and game assets. Each card opens a local tool; its back button returns here.', back: 'Back to home', more: 'More local experiments' },
  zh: { title: '像素实验区', intro: '面向像素美术与游戏素材的实验工具。每张卡片打开一个本地工具，工具内的返回按钮回到此处。', back: '返回首页', more: '更多本地实验' },
  ja: { title: 'ピクセルラボ', intro: 'ピクセルアートとゲーム素材の実験ツール。各カードはローカルツールを開き、戻るとここに帰ります。', back: 'ホームに戻る', more: 'その他のローカル実験' },
} as const
/** Local-only experiments that the published lab does not list. */
const EXTRA_LABS = [58, 59, 61, 62]
/** The cards keep their paper background in every site theme, so their text stays dark too. */
const CARD_INK = '#3d3428'

export default function PixelLabHub({ onBack, onOpen }: PixelLabHubProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{copy.back}</Button>
    <Typography.Title level={3} style={{ marginTop: 8 }}><ExperimentOutlined aria-hidden="true" /> {copy.title}</Typography.Title>
    <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
    <ul aria-label={copy.title} style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 12,
      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
      {PIXEL_LAB_ENTRIES.map((entry, index) => {
        const destination = destinations[entry.periodic]
        return <li key={entry.key}>
          <button type="button" disabled={!destination} onClick={() => destination && onOpen(destination)}
            style={{ width: '100%', height: '100%', textAlign: 'left', cursor: destination ? 'pointer' : 'not-allowed', padding: '12px 14px',
              border: '1px solid rgba(61,52,40,0.3)', borderLeft: '5px solid #b55233', borderRadius: 6,
              background: 'linear-gradient(135deg, #f6f1e9 0%, #ede6dc 100%)', color: CARD_INK, font: 'inherit' }}>
            <small style={{ opacity: 0.7 }}>{String(index + 1).padStart(2, '0')} · #{String(entry.periodic).padStart(2, '0')}</small>
            <strong style={{ display: 'block', fontSize: 15, margin: '2px 0 4px' }}>{entry.title[lang]}</strong>
            <span style={{ fontSize: 12, opacity: 0.85 }}>{entry.description[lang]}</span>
          </button>
        </li>
      })}
    </ul>
    <Typography.Title level={5} style={{ marginTop: 20 }}>{copy.more}</Typography.Title>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {EXTRA_LABS.map(id => {
        const destination = destinations[id]
        const row = inventory.find(item => item.id === id)
        return destination && row ? <Button key={id} onClick={() => onOpen(destination)}>{row[lang]}</Button> : null
      })}
    </div>
  </Card>
}
