import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { formatUsage, type TokenUsage } from '../lib/modelChatReply'

const COPIED_MS = 1600

export interface ModelChatReplyMetaProps {
  text: string
  usage?: TokenUsage
  truncated?: boolean
  /** Offered with the truncation notice: fills the message box with a "please continue" follow-up. */
  onContinue?: () => void
  disabled?: boolean
}

/** Copy button, token usage and the length-limit notice under one assistant reply. */
export default function ModelChatReplyMeta({ text, usage, truncated, onContinue, disabled }: ModelChatReplyMetaProps) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  async function copyReply() {
    window.clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(text)
      setCopy('copied')
      timer.current = window.setTimeout(() => setCopy('idle'), COPIED_MS)
    } catch {
      setCopy('failed')
    }
  }
  return (
    <Flex vertical gap={6}>
      <Flex gap={8} align="center" wrap="wrap">
        <Button size="small" onClick={() => void copyReply()}>
          {copy === 'copied' ? l('Copied', '已复制', 'コピーしました') : l('Copy reply', '复制回复', '返答をコピー')}
        </Button>
        {usage && <Typography.Text type="secondary" data-chat-usage>{formatUsage(usage, lang)}</Typography.Text>}
      </Flex>
      {copy === 'failed' && <Typography.Text role="alert" type="danger">
        {l('Copy failed. Select the text and copy it instead.', '复制失败，请选中文字手动复制。', 'コピーできませんでした。文字を選択してコピーしてください。')}
      </Typography.Text>}
      {truncated && <Alert type="warning" showIcon
        title={l('This reply stopped at the model’s length limit, so it may be incomplete.',
          '回复因长度限制被截断，内容可能不完整。', '長さの上限で返答が途切れたため、内容が不完全な可能性があります。')}
        action={onContinue && <Button size="small" disabled={disabled} onClick={onContinue}>
          {l('Ask to continue', '请它继续', '続きを依頼')}
        </Button>} />}
    </Flex>
  )
}
