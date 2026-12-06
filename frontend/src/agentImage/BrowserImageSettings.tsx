import HiAiRecovery from './HiAiRecovery'
import { useId } from 'react'
import { Flex, Input, Select, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageSession } from './context'
import { browserKeyOwner, browserImageModels } from './browserImage'

const { Text } = Typography
const browserLabels = {
  en: { model: 'Browser model', hint: 'Send the prompt and references directly to Google. Reloading this page clears the key.' },
  zh: { model: '浏览器模型', hint: '提示词和参考图将直接发送给 Google。刷新页面后会清除密钥。' },
  ja: { model: 'ブラウザモデル', hint: 'プロンプトと参考画像を Google に直接送信します。ページを再読み込みするとキーは消去されます。' },
}

export default function BrowserImageSettings({ disabled, lockModel = false }: { disabled: boolean; lockModel?: boolean }) {
  const { lang } = useLanguage()
  const { browserKeys, setBrowserKeys, model, setModel } = useAgentImageSession()
  const owner = browserKeyOwner(model)
  const provider = owner === 'hiai' ? 'HiAi' : 'Gemini'
  const id = useId()
  return <Flex vertical gap={6} style={{ maxWidth: 440 }}>
    <Text type="secondary">{browserLabels[lang].hint.replace('Google', owner === 'hiai' ? 'HiAi' : 'Google')}</Text>
    <label htmlFor={`${id}-browser-key`}>{provider} API Key</label>
    <Input.Password id={`${id}-browser-key`} autoComplete="off" value={browserKeys[owner]}
      disabled={disabled} onChange={event => {
        const value = event.target.value
        setBrowserKeys(keys => ({ ...keys, [owner]: value }))
      }} />
    <label htmlFor={`${id}-model`}>{browserLabels[lang].model}</label>
    <Select id={`${id}-model`} value={model} onChange={setModel} disabled={disabled || lockModel}
      options={browserImageModels.map(value => ({ value, label: browserKeyOwner(value) === 'hiai' ? 'HiAi · Seedream 5.5' : value }))} />
    {owner === 'hiai' && <HiAiRecovery apiKey={browserKeys.hiai} disabled={disabled} />}
  </Flex>
}
