import type { ReactNode } from 'react'
import { Button, Tag, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useApiTemplateLauncher, useGemImagePreset } from '../lib/gemImagePrompts'
import { findTemplate, type ApiTemplate } from '../lib/templateCatalog'
import CharacterActionTemplates from './CharacterActionTemplates'
import TemplatePublisherPreview from './TemplatePublisherPreview'
import {
  GEM_8DIR_TOPDOWN_URL,
  GEM_CHAR_V23OT_URL,
  GEM_HORIZONTAL_CHAR_URL,
  GEM_HORSE_RIDING_URL,
  GEM_ONE_IMAGE_ALL_ACTIONS_2_URL,
  GEM_ONE_IMAGE_ALL_ACTIONS_URL,
  GEM_V4TX3_URL,
} from '../lib/gemPixelUrls'

const { Text, Title } = Typography

const HORIZONTAL_CHAR_GIFS = ['h2s1 (1).gif', 'h2s1 (2).gif', 'h2s1 (3).gif', 'h2s1 (4).gif', 'h2s1 (5).gif']
const D8S_TOPDOWN_GIFS = ['d8s (1).gif', 'd8s (2).gif', 'd8s (3).gif', 'd8s (4).gif', 'd8s (5).gif']
const V4TX3_GIFS = ['A2M_row1.gif', 'A2M_row3.gif', 'row_01.gif', 'row_02.gif', 'row_03.gif', 'row_04.gif', 'row_05.gif', 'jump.gif', 'attack.gif', 'spr.gif']
const OTF_ALL_ACTIONS_GIFS = ['otf-1.gif', 'otf-2.gif', 'otf-3.gif', 'otf-4.gif', 'otf-5.gif', 'otf-6.gif']
const OTF_ALL_ACTIONS_2_GIFS = ['fullchar/qf2-1.gif', 'fullchar/qf2-2.gif', 'fullchar/qf2-3.gif', 'fullchar/qf2-4.gif', 'fullchar/qf2-5.gif']
const V23OT_GIFS = ['gempic/v2.3ot案例.gif']
const RIDE_GIFS = ['ride.gif']

const COPY = {
  en: { small: 'Small HD-2D', large: 'Large HD-2D', entries: (n: number) => `${n} entries`, revising: 'Under revision', open: 'Generate',
    idleTitle: 'Eight directions with idle', idleNote: 'Eight facing directions; the sheet includes an idle loop next to the walk.', v23: 'V2.3OT character sheet',
    meditation: 'Xianxia / wuxia meditation', shooting: 'Side-scrolling shooting', tools: 'One Image Pro and Battle Eight' },
  zh: { small: '小 HD2D', large: '大 HD2D', entries: (n: number) => `${n} 个入口`, revising: '修订中', open: '生成',
    idleTitle: '八方向加待机', idleNote: '八个朝向；图集中除行走外还包含待机循环。', v23: 'V2.3OT 角色图集',
    meditation: '一图修仙 / 武侠打坐', shooting: '横版射击', tools: '一图全动作 Pro 与八方向战斗' },
  ja: { small: '小 HD-2D', large: '大 HD-2D', entries: (n: number) => `${n} 件`, revising: '改訂中', open: '生成',
    idleTitle: '8方向＋待機', idleNote: '8方向の向き。歩行に加えて待機ループも含みます。', v23: 'V2.3OT キャラクターシート',
    meditation: '武侠の瞑想', shooting: '横スクロールシューティング', tools: '全アクション Pro と 8方向バトル' },
} as const
type Copy = (typeof COPY)[keyof typeof COPY]

interface HubCard { key: string; title: string; tag?: string; note?: string; previews: readonly string[]; open: () => void; extra?: ReactNode }

function previewUrl(path: string): string {
  return import.meta.env.BASE_URL + path.split('/').map(encodeURIComponent).join('/')
}

function Card({ card, openLabel }: { card: HubCard; openLabel: string }) {
  return <li data-hd2d-card={card.key} style={{ border: '1px solid rgba(61,52,40,0.3)', borderRadius: 8, padding: 12,
    background: 'linear-gradient(135deg, #f6f1e9 0%, #ede6dc 100%)', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <strong>{card.title}</strong>{card.tag && <Tag color="orange">{card.tag}</Tag>}
    </div>
    {card.note && <Text type="secondary" style={{ fontSize: 12 }}>{card.note}</Text>}
    {card.previews.length > 0 && <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
      {card.previews.map(path => <img key={path} src={previewUrl(path)} alt="" loading="lazy"
        style={{ flex: '0 0 auto', height: 64, width: 'auto', imageRendering: 'pixelated', background: 'rgba(0,0,0,0.04)', borderRadius: 4 }} />)}
    </div>}
    <Button type="primary" aria-label={`${openLabel} · ${card.title}`} onClick={card.open} style={{ alignSelf: 'flex-start' }}>{openLabel}</Button>
    {card.extra}
  </li>
}

function Section({ index, title, cards, copy }: { index: number; title: string; cards: readonly HubCard[]; copy: Copy }) {
  const id = 'hd2d-hub-' + index
  return <section aria-labelledby={id} style={{ marginBottom: 24 }}>
    <Title level={4} id={id}>{index}. {title} <Text type="secondary" style={{ fontSize: 14 }}>· {copy.entries(cards.length)}</Text></Title>
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
      {cards.map(card => <Card key={card.key} card={card} openLabel={copy.open} />)}
    </ul>
  </section>
}

function templateCard(template: ApiTemplate | undefined, key: string, title: string, open: (id: string) => void): HubCard[] {
  if (!template) return []
  return [{ key, title, previews: [], open: () => open(template.id),
    extra: template.publisherPreview ? <TemplatePublisherPreview path={template.publisherPreview} title={title} /> : undefined }]
}

export default function NanobananaFullChar() {
  const { t, lang } = useLanguage()
  const copy = COPY[lang]
  const openPreset = useGemImagePreset()
  const openTemplate = useApiTemplateLauncher()
  const eightIdle = findTemplate('topdown-8dir-idle')
  const small: HubCard[] = [
    { key: 'v4tx3', title: t('nanobananaFullCharBtn1'), tag: copy.revising, note: t('nanobananaFullCharBtn1Note'), previews: V4TX3_GIFS, open: () => openPreset(GEM_V4TX3_URL, 'nanobananaFullCharBtn1') },
    { key: 'eight-idle', title: copy.idleTitle, note: copy.idleNote, previews: D8S_TOPDOWN_GIFS, open: () => openPreset(GEM_8DIR_TOPDOWN_URL, 'nanobananaFullCharBtn3'),
      extra: eightIdle && <Button size="small" onClick={() => openTemplate(eightIdle.id)} style={{ alignSelf: 'flex-start' }}>{eightIdle.title[lang]}</Button> },
  ]
  const large: HubCard[] = [
    { key: 'v23ot', title: copy.v23, previews: V23OT_GIFS, open: () => openPreset(GEM_CHAR_V23OT_URL, 'moduleCharGenV23OT') },
    { key: 'horse', title: t('nanobananaFullCharBtn4'), previews: RIDE_GIFS, open: () => openPreset(GEM_HORSE_RIDING_URL, 'nanobananaFullCharBtn4') },
    { key: 'full-1', title: t('nanobananaFullCharBtn5'), previews: OTF_ALL_ACTIONS_GIFS, open: () => openPreset(GEM_ONE_IMAGE_ALL_ACTIONS_URL, 'nanobananaFullCharBtn5') },
    { key: 'full-2', title: t('nanobananaFullCharBtn6'), previews: OTF_ALL_ACTIONS_2_GIFS, open: () => openPreset(GEM_ONE_IMAGE_ALL_ACTIONS_2_URL, 'nanobananaFullCharBtn6') },
    ...templateCard(findTemplate('xianxia-dazuo'), 'meditation', copy.meditation, openTemplate),
    ...templateCard(findTemplate('one-image-shooting'), 'shooting', copy.shooting, openTemplate),
    { key: 'horizontal', title: t('nanobananaFullCharBtn2'), previews: HORIZONTAL_CHAR_GIFS, open: () => openPreset(GEM_HORIZONTAL_CHAR_URL, 'nanobananaFullCharBtn2') },
  ]
  return <>
    <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>{t('nanobananaFullCharHint')}</Text>
    <Section index={1} title={copy.small} cards={small} copy={copy} />
    <Section index={2} title={copy.large} cards={large} copy={copy} />
    <Title level={5}>{copy.tools}</Title>
    <CharacterActionTemplates />
  </>
}
