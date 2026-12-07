import { lazy, Suspense, useEffect, useState } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import CharacterActionTemplates from './CharacterActionTemplates'
import { motions } from '../lib/gatheringMotions'
import ImageSequenceStudio from './ImageSequenceStudio'
import TemplatePublisherPreview from './TemplatePublisherPreview'
import { useApiTemplateLauncher } from '../lib/gemImagePrompts'
import { API_TEMPLATES, TEMPLATE_GROUPS, findTemplate } from '../lib/templateCatalog'

import { apiImageURL, readApiImageTask, type ApiImageTask } from '../config/apiImageRoute'
import type { CharacterHandoff } from '../lib/characterHandoff'
import { MANNEQUIN_PRESETS, type PresetId } from '../lib/reskinPresets/presets'

const SpriteEquipment = lazy(() => import('./SpriteEquipment'))
const CustomActions = lazy(() => import('./CustomActions'))

type SeriesMotion = typeof motions[number]['id']

/** One Image series routes open Quick Reskin with the matching original mannequin sheet already added. */
const SERIES_PRESETS: Record<SeriesMotion, PresetId> = {
  'one-image-eight-attacks': 'eight-attacks',
  'one-image-mine-woodcut': 'mine-woodcut',
  'one-image-fish-gain': 'fishing-gathering',
}

interface ApiImageCatalogProps {
  onBack: () => void
  /** Hands a Perfect Directions cell to Sprite Equipment or the fine editor (App's main-route hand-off). */
  onFollowUp?: CharacterHandoff
  /** Opens Sheet Pro after the Free Sequence result editor handed a sheet to it. */
  onOpenSheetPro?: () => void
}

export default function ApiImageCatalog({ onBack, onFollowUp, onOpenSheetPro }: ApiImageCatalogProps) {
  const { lang, t } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const openTemplate = useApiTemplateLauncher()
  const [task, setTask] = useState(readApiImageTask)
  const [reference, setReference] = useState<File>()
  const [textVersion, setTextVersion] = useState(false)
  const l = (en: string, zh: string, ja: string) => ({en,zh,ja})[lang]
  const title = l('API generation','API 生图','API 画像生成')
  const battle = l('Eight-direction battle','一图八方向／战斗','8方向バトル')
  const pro = l('One Image Pro','一图 Pro','全アクション Pro')
  useEffect(() => {
    const pop = () => { setReference(undefined); setTextVersion(false); setTask(readApiImageTask()) }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  function select(next?: ApiImageTask, file?: File) {
    setReference(file)
    setTextVersion(false)
    const path = apiImageURL(next)
    if (location.pathname + location.search !== path) window.history.pushState(null, '', path)
    setTask(next)
  }
  const back = <Button aria-label={title} type="text" icon={<ArrowLeftOutlined />} onClick={() => select()}>{title}</Button>
  const motion = motions.find(m => m.id === task)
  /** Direction follow-ups stay inside the API routes; other targets use the app-wide hand-off. */
  const followUp: CharacterHandoff = (file, target) => {
    if (target === 'freeSequence') select('free-sequence', file)
    else if (target === 'turnaround') select('turnaround', file)
    else onFollowUp?.(file, target)
  }
  if (task === 'custom') return <Suspense fallback={null}><CustomActions backLabel={title} onBack={() => select()} /></Suspense>
  if (task === 'weapon-config') return <Suspense fallback={null}><SpriteEquipment initialOperation="hold" onBack={() => select()} onContinue={(mode, file) => select(mode === 'turnaround' ? 'turnaround' : 'free-sequence', file)} /></Suspense>
  if (task === 'replace-character') return <Suspense fallback={null}><SpriteEquipment initialOperation="replace" onBack={() => select('quick-reskin')} onContinue={(mode, file) => select(mode === 'turnaround' ? 'turnaround' : 'free-sequence', file)} /></Suspense>
  if (task === 'turnaround') return <ImageSequenceStudio mode="turnaround" initialReference={reference} backLabel={title} onBack={() => select()} onFollowUp={followUp} />
  if (motion && !textVersion) return <>
    <Button onClick={() => setTextVersion(true)}>{l('Text-only Free Sequence version', '纯文字自由序列版本', 'テキストのみの自由シーケンス版')} · {motion.columns} × {motion.rows}</Button>
    <ImageSequenceStudio key={task} mode="reskin" reskinPreset={SERIES_PRESETS[motion.id]} backLabel={title} onBack={() => select()} />
  </>
  if (motion || task === 'free-sequence') return <ImageSequenceStudio key={task + (textVersion ? '-text' : '')} mode="freeSequence" backLabel={title}
    initialMotion={motion?.id} initialReference={reference} onBack={() => select()} onOpenSheetPro={onOpenSheetPro} />
  if (task === 'quick-reskin') return <><Button onClick={() => select('replace-character')}>{l('Replace a single character','换人物（单帧）','1コマのキャラクターを交換')}</Button><ImageSequenceStudio mode="reskin" backLabel={title} onBack={() => select()} /></>
  if (task === 'pro' || task === 'battle') return <Card>{back}<Typography.Title level={3}>{task === 'pro' ? pro : battle}</Typography.Title><CharacterActionTemplates key={task} selected={task} /></Card>

  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{title}</Typography.Title>
    <Typography.Paragraph>{l('Choose a template to edit its settings and generate with your selected agent.', '选择模板，调整参数后使用所选智能体生成。', 'テンプレートを選び、設定を編集して選択中のエージェントで生成します。')}</Typography.Paragraph>
    <Typography.Title level={4}>{l('One Image series','一图系列','1枚絵シリーズ')}</Typography.Title>
    <Flex gap={8} wrap>{[...motions].reverse().map(m => <Button key={m.id} onClick={() => select(m.id)}>{MANNEQUIN_PRESETS[SERIES_PRESETS[m.id]].names[lang]}</Button>)}</Flex>
    <Typography.Title level={4}>{l('Creation tools','创作工具','制作ツール')}</Typography.Title>
    <Flex gap={8} wrap>
      <Button onClick={() => select('free-sequence')}>{t('sequenceFreeSequenceTitle')}</Button>
      <Button onClick={() => select('quick-reskin')}>{t('sequenceReskinTitle')}</Button>
      <Button onClick={() => openGenerator()}>{l('Custom image prompt','自定义生图','自由プロンプト')}</Button>
    </Flex>
    <Typography.Title level={4}>{l('Character action sheets','角色动作图集','キャラクターアクションシート')}</Typography.Title>
    <Flex gap={8} wrap><Button onClick={() => select('pro')}>{pro}</Button><Button onClick={() => select('battle')}>{battle}</Button>
      <Button onClick={() => select('custom')}>{l('Character Studio','角色工作室','キャラクタースタジオ')}</Button>
      <Button onClick={() => select('weapon-config')}>{l('Weapon config','配武器','武器設定')}</Button></Flex>
    <Typography.Paragraph>{l('These local templates use your agent. The publisher offers separate enterprise NPC plugin editions.', '本地模板使用你的智能体。官网另提供企业版 NPC 插件专用模板。', 'ローカルテンプレートは選択したエージェントで実行します。公式版は企業向け NPC プラグイン利用者対象です。')}</Typography.Paragraph>
    <Typography.Title level={4}>{l('Template generation','模板生图','テンプレート生成')}</Typography.Title>
    <Typography.Paragraph type="secondary">{l('Each template opens its own settings, layout reference and one-click processing. Settings are remembered per template.', '每个模板都有独立的参数、样板参考与一键处理，参数按模板记忆。', 'テンプレートごとに設定・レイアウト参照・一括処理があり、設定はテンプレート単位で保存されます。')}</Typography.Paragraph>
    {TEMPLATE_GROUPS.map(group => <section key={group.id} aria-label={group.title[lang]}>
      <Typography.Title level={5}>{group.title[lang]}</Typography.Title>
      <Flex gap={8} wrap>{API_TEMPLATES.filter(item => item.group === group.id).map(item =>
        <Button key={item.id} onClick={() => openTemplate(item.id)}>{item.title[lang]}</Button>)}</Flex>
      {group.id === 'threeKingdoms' && <TemplatePublisherPreview path={findTemplate('three-kingdoms-cavalry')?.publisherPreview ?? ''} title={l('Cavalry','骑兵','騎兵')} />}
    </section>)}
  </Card>
}
