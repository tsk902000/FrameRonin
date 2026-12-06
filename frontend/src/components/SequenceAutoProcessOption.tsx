import { Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'

const COPY = {
  en: { label: 'Automatic post-processing', hint: 'Runs Auto Process on every accepted result and batch variant: detect the backdrop, remove it, clean edge colours and quantize to one 64-colour palette. It runs after the AI or colour-key matte when one is on. The untouched original stays available as the original-background version.' },
  zh: { label: '自动后处理', hint: '对每个接收的成果和批量候选自动执行一键处理：识别并去除背景、清理边缘颜色、量化为同一套 64 色调色板。若开启了 AI 抠图或颜色抠图，会在其后执行。未处理的原图仍可作为原背景版使用。' },
  ja: { label: '自動後処理', hint: '受け取った結果と一括生成の候補すべてに自動処理を実行します（背景色の検出と除去、輪郭の色の整理、共通 64 色への減色）。AI 切り抜きやカラーキーがオンならその後に実行します。未加工の元画像は元背景版として残ります。' },
}

export interface SequenceAutoProcessOptionProps {
  enabled: boolean
  change: (value: boolean) => void
  disabled?: boolean
}

/** "Automatic post-processing" checkbox; the choice itself lives in useAutoProcessSetting. */
export default function SequenceAutoProcessOption({ enabled, change, disabled }: SequenceAutoProcessOptionProps) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  return <Flex vertical gap={2}>
    <Checkbox checked={enabled} disabled={disabled} onChange={event => change(event.target.checked)}>{c.label}</Checkbox>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.hint}</Typography.Text>
  </Flex>
}
