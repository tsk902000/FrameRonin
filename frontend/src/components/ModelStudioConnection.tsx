import { Flex, Input, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { destination, grsaiOrigins, type StudioCredentials, type StudioService } from '../lib/modelStudio'

export function StudioConnection({
  value,
  change,
  service,
  disabled = false,
}: {
  value: StudioCredentials
  change: (c: StudioCredentials) => void
  service: StudioService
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
      {service === 'grsai' && <>
        <label>{l('GrsAI route','代充线路','GrsAI 接続先')}{' '}
          <select value={value.grsaiRoute} disabled={disabled} onChange={e => input('grsaiRoute', e.target.value)}>
            <option value="domestic">{l('Domestic route (China)','国内线路（免魔法）','中国国内')}</option>
            <option value="global">{l('International route','国际线路','海外')}</option>
          </select>
        </label>
        <label>{l('SpriteBook top-up / GrsAI key','SpriteBook 代充 / GrsAI Key','SpriteBook チャージ / GrsAI キー')}{' '}
          <Input.Password autoComplete="off" disabled={disabled} value={value.grsaiKey} onChange={e => input('grsaiKey', e.target.value)} />
        </label>
      </>}
      {service === 'qwen' && (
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
        {service === 'grsai'
          ? l('Your GrsAI key and request go to ', 'GrsAI 密钥与请求将发送至 ', 'GrsAI キーとリクエストの送信先 ') + grsaiOrigins[value.grsaiRoute]
          : service === 'qwen'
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
