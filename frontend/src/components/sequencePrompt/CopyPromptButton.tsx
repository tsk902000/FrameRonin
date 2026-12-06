import { CopyOutlined } from '@ant-design/icons'
import { App, Button } from 'antd'
import { useLanguage } from '../../i18n/context'

const COPY = {
  en: { copy: 'Copy prompt', copied: 'Prompt copied', failed: 'Could not copy the prompt. Select the text and copy it manually.' },
  zh: { copy: '复制提示词', copied: '提示词已复制', failed: '无法复制提示词，请手动选中文本复制。' },
  ja: { copy: 'プロンプトをコピー', copied: 'プロンプトをコピーしました', failed: 'プロンプトをコピーできません。テキストを選択して手動でコピーしてください。' },
} as const

interface Props {
  text: string
  size?: 'small' | 'middle'
}

/** Copies a Free Sequence motion prompt (free text or the four-field layout) to the clipboard. */
export default function CopyPromptButton({ text, size = 'middle' }: Props) {
  const { lang } = useLanguage()
  const { message } = App.useApp()
  const copy = COPY[lang]
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(text)
      void message.success(copy.copied)
    } catch {
      void message.error(copy.failed)
    }
  }
  return <Button size={size} icon={<CopyOutlined />} disabled={!text.trim()} onClick={() => void copyPrompt()}>{copy.copy}</Button>
}
