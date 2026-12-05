import { Flex, Input, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { destination, type StudioCredentials } from '../lib/modelStudio'

export function StudioConnection({
  value,
  change,
  cloud,
  disabled = false,
}: {
  value: StudioCredentials
  change: (c: StudioCredentials) => void
  cloud: boolean
  disabled?: boolean
}) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const input = (key: keyof StudioCredentials, v: string) => change({ ...value, [key]: v })
  return (
    <Flex vertical gap={6}>
      <label>
        {l('Local bridge token', '本机桥接令牌', 'ローカルブリッジトークン')}{' '}
        <Input.Password
          autoComplete="off"
          disabled={disabled}
          value={value.token}
          onChange={(e) => input('token', e.target.value)}
        />
      </label>
      {cloud && (
        <>
          <label>
            {l('Alibaba Model Studio region', '阿里云百炼地域', 'Alibaba Model Studio リージョン')}{' '}
            <select disabled={disabled} value={value.region} onChange={(e) => input('region', e.target.value)}>
              <option value="ap-southeast-1">Singapore</option>
              <option value="cn-beijing">Beijing</option>
            </select>
          </label>
          <label>
            {l('Alibaba workspace ID (optional)', '阿里云业务空间 ID（可选）', 'Alibaba ワークスペース ID（任意）')}{' '}
            <Input
              disabled={disabled}
              autoComplete="off"
              value={value.workspace}
              onChange={(e) => input('workspace', e.target.value.trim())}
              maxLength={63}
            />
          </label>
          <label>
            {l('Alibaba Model Studio API key', '阿里云百炼 API Key', 'Alibaba Model Studio API キー')}{' '}
            <Input.Password
              autoComplete="off"
              disabled={disabled}
              value={value.apiKey}
              onChange={(e) => input('apiKey', e.target.value)}
            />
          </label>
        </>
      )}
      <Typography.Text type="secondary">
        {cloud
          ? l(
              'The local bridge sends this Alibaba key and your request to ',
              '本机桥接将此阿里云密钥和请求发送至 ',
              'ローカルブリッジが Alibaba キーとリクエストを送信する宛先 ',
            ) + destination(value)
          : l(
              'The local bridge sends this conversation to Ollama at http://127.0.0.1:11434.',
              '本机桥接将对话发送至 http://127.0.0.1:11434 上的 Ollama。',
              'ローカルブリッジは http://127.0.0.1:11434 の Ollama に会話を送信します。',
            )}
      </Typography.Text>
      {!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && (
        <Typography.Text type="warning">
          {l(
            'Open the app on localhost to connect the bridge.',
            '请在 localhost 打开应用以连接本机桥接。',
            'ローカルブリッジに接続するには localhost で開いてください。',
          )}
        </Typography.Text>
      )}
    </Flex>
  )
}
