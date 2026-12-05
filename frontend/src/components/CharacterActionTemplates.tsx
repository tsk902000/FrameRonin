import { useState } from 'react'
import { App, Button, Flex, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import type { Lang } from '../i18n/locales'
import { BATTLE_TEMPLATE_ID, PRO_TEMPLATE_ID } from '../lib/battleContinuation'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import ContinueBattle from './ContinueBattle'
import TemplateJobDialog from './TemplateJobDialog'

/** Every character action sheet runs through the template layer: settings, designer, job dock and template history. */
const TEMPLATE_ACTIONS = { pro: PRO_TEMPLATE_ID, battle: BATTLE_TEMPLATE_ID, meditation: 'xianxia-dazuo', shooter: 'one-image-shooting' } as const
type ActionKey = keyof typeof TEMPLATE_ACTIONS

const LABELS: Record<Lang, Record<ActionKey | 'load' | 'loadHint' | 'queued' | 'fileError', string>> = {
  en: { pro: 'One Image Pro', battle: 'Battle Eight', meditation: 'Wuxia meditation', shooter: 'Side-scrolling shooter', load: 'Open a Pro sheet',
    loadHint: 'Continue an existing One Image Pro sheet (for example from another session) into Battle Eight.',
    queued: 'Queued in the job dock; results are saved to template history.', fileError: 'Choose a PNG, JPEG or WebP up to 20 MiB and 16 megapixels.' },
  zh: { pro: '一图全动作 Pro', battle: '一图八方向战斗', meditation: '一图修仙 / 武侠打坐', shooter: '横版射击', load: '导入 Pro 成果',
    loadHint: '把已有的一图全动作 Pro 图（例如其他会话生成的）续战八。',
    queued: '已加入右下角生成进程，结果会保存到模板生成记录。', fileError: '请选择不超过 20 MiB、1600 万像素的 PNG、JPEG 或 WebP。' },
  ja: { pro: '全アクション Pro', battle: '8方向バトル', meditation: '武侠の瞑想', shooter: '横スクロールシューティング', load: 'Pro シートを開く',
    loadHint: '既存の全アクション Pro シート（別セッションの結果など）を 8 方向バトルに引き継ぎます。',
    queued: 'ジョブ欄に追加しました。結果はテンプレート履歴に保存されます。', fileError: '20 MiB、1600 万画素以内の PNG、JPEG、WebP を選んでください。' },
}

const MAX_SHEET_BYTES = 20 * 1024 ** 2
const MAX_SHEET_PIXELS = 16 * 1024 ** 2
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp'
const ignoreBusy = () => {}

/** An existing Pro sheet from disk, continued into Battle Eight. */
function ProSheetImport() {
  const { lang } = useLanguage()
  const l = LABELS[lang]
  const [sheet, setSheet] = useState<File>()
  const [error, setError] = useState('')
  async function accept(file: File) {
    try {
      const image = await decodeBoundedRaster(file, MAX_SHEET_BYTES, MAX_SHEET_PIXELS)
      image.close()
      setSheet(file)
      setError('')
    } catch {
      setSheet(undefined)
      setError(l.fileError)
    }
  }
  return <Flex vertical gap={6} align="start">
    <Typography.Text type="secondary">{l.loadHint}</Typography.Text>
    <label>{l.load} <input type="file" accept={IMAGE_TYPES} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void accept(file)
    }} /></label>
    {sheet && <><Typography.Text>{sheet.name}</Typography.Text><ContinueBattle sheet={sheet} /></>}
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
  </Flex>
}

/** The Pro or Battle route page: the template layer inline, so results, history and the dock work like every template. */
function TemplatePage({ action }: { action: 'pro' | 'battle' }) {
  const { lang } = useLanguage()
  const { message } = App.useApp()
  return <Flex vertical gap={16}>
    <TemplateJobDialog templateId={TEMPLATE_ACTIONS[action]} onBusyChange={ignoreBusy}
      onBackground={() => void message.success(LABELS[lang].queued)} />
    {action === 'pro' && <ProSheetImport />}
  </Flex>
}

export default function CharacterActionTemplates({ selected }: { selected?: 'pro' | 'battle' } = {}) {
  const { lang } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  if (selected) return <TemplatePage key={selected} action={selected} />
  const l = LABELS[lang]
  return <Flex gap={8} wrap="wrap" style={{ marginBottom: 20 }}>
    {(Object.keys(TEMPLATE_ACTIONS) as ActionKey[]).map(key => <Button key={key}
      onClick={() => openGenerator({ title: l[key], templateId: TEMPLATE_ACTIONS[key] })}>{l[key]}</Button>)}
  </Flex>
}
