import { App, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageSession } from './context'
import { parseEngineSettingsFile, serializeEngineSettings } from './engineSettings'

const labels = {
  en: { export: 'Export engine settings', import: 'Import engine settings', imported: 'Image engine settings imported.', invalid: 'This is not a FrameRonin image engine settings file.', hint: 'The agent choice is remembered in this browser; the connection token is never saved or exported.' },
  zh: { export: '导出生图引擎设置', import: '导入生图引擎设置', imported: '已导入生图引擎设置。', invalid: '这不是 FrameRonin 生图引擎设置文件。', hint: '智能体选择会保存在本浏览器中；连接令牌不会被保存或导出。' },
  ja: { export: '生成エンジン設定を書き出す', import: '生成エンジン設定を読み込む', imported: '生成エンジン設定を読み込みました。', invalid: 'FrameRonin の生成エンジン設定ファイルではありません。', hint: 'エージェントの選択はこのブラウザーに保存されます。接続トークンは保存・書き出しされません。' },
}

/** Export/import of the persisted global image-engine choice (never includes the bridge token). */
export default function EngineSettingsButtons({ disabled }: { disabled: boolean }) {
  const { lang } = useLanguage()
  const text = labels[lang]
  const { message } = App.useApp()
  const { provider, setProvider } = useAgentImageSession()
  /** A detached picker keeps other file inputs in the dialog unambiguous. */
  function pickSettingsFile() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.addEventListener('change', () => { void importSettings(input.files?.[0]) }, { once: true })
    input.click()
  }
  function exportSettings() {
    const url = URL.createObjectURL(new Blob([serializeEngineSettings({ provider })], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'frameronin-image-engine.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function importSettings(file: File | undefined) {
    if (!file) return
    try {
      const settings = await parseEngineSettingsFile(file)
      setProvider(settings.provider)
      void message.success(text.imported)
    } catch {
      void message.error(text.invalid)
    }
  }
  return <Flex vertical gap={4}>
    <Flex gap={8} wrap>
      <Button size="small" onClick={exportSettings}>{text.export}</Button>
      <Button size="small" disabled={disabled} onClick={pickSettingsFile}>{text.import}</Button>
    </Flex>
    <span style={{ fontSize: 12, opacity: 0.7 }}>{text.hint}</span>
  </Flex>
}
