import { useState } from 'react'
import { DownloadOutlined } from '@ant-design/icons'
import { Button, Flex, Input, InputNumber, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { buildHd2dGodotProject, defaultClipRanges } from '../lib/hd2dGodotProject'

export default function Hd2dGodotExport({ file, columns, rows }: { file: File; columns: number; rows: readonly string[] }) {
  const { t } = useLanguage()
  const [fps, setFps] = useState(8)
  const [busy, setBusy] = useState(false)
  const [ranges, setRanges] = useState(() => defaultClipRanges(columns, rows))

  async function download() {
    setBusy(true)
    try {
      const project = await buildHd2dGodotProject(file, columns, rows, fps, ranges)
      const url = URL.createObjectURL(project)
      const link = document.createElement('a')
      link.href = url
      link.download = 'hd2d-godot-project.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      message.error(`${t('exportFailed')} (${error instanceof Error ? error.message : String(error)})`)
    } finally {
      setBusy(false)
    }
  }

  return <div style={{ marginBlock: 12 }}>
    <details style={{ marginBottom: 8 }}>
      <summary>{t('hd2dGodotRanges')}</summary>
      <label>{t('hd2dGodotRangeHelp')}
        <Input.TextArea value={ranges} maxLength={16384} rows={4} onChange={e => setRanges(e.target.value)} />
      </label>
    </details>
    <Flex align="center" wrap="wrap" gap={8}>
      <label>FPS <InputNumber aria-label="Godot FPS" min={1} max={60} precision={0} value={fps}
        onChange={value => { if (value !== null) setFps(value) }} /></label>
      <Button icon={<DownloadOutlined />} loading={busy} onClick={download}>{t('hd2dGodotExport')}</Button>
    </Flex>
  </div>
}
