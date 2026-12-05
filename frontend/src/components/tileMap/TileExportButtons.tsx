import { useState } from 'react'
import { DownloadOutlined } from '@ant-design/icons'
import { App, Button, Flex } from 'antd'
import { useLanguage } from '../../i18n/context'
import { defoldProject } from '../../lib/tileExport/defold'
import type { TileExportInput } from '../../lib/tileExport/shared'
import { tiledJsonProject } from '../../lib/tileExport/tiled'
import { unityTilePackage } from '../../lib/tileExport/unity'
import { tileGodotProject } from '../../lib/tileGodot'
import { useTileText } from './tileMapText'

interface TileExportButtonsProps {
  input?: TileExportInput
  disabled: boolean
  onDownload: (blob: Blob, name: string) => void
  onPng: () => void
}

type Format = 'godot' | 'unity' | 'defold' | 'tiled'

const writers: Record<Format, { write: (input: TileExportInput) => Promise<Blob>; file: string }> = {
  godot: { write: tileGodotProject, file: 'tile-map-godot.zip' },
  unity: { write: unityTilePackage, file: 'tile-map.unitypackage' },
  defold: { write: defoldProject, file: 'tile-map-defold.zip' },
  tiled: { write: tiledJsonProject, file: 'tile-map-tiled.zip' },
}

export default function TileExportButtons({ input, disabled, onDownload, onPng }: TileExportButtonsProps) {
  const { t } = useLanguage()
  const text = useTileText()
  const { message } = App.useApp()
  const [busy, setBusy] = useState<Format>()
  const iso = input?.shape === 'isometric'

  async function run(format: Format) {
    if (!input) return
    if (format === 'defold' && iso) {
      void message.warning(text('defoldOrtho'))
      return
    }
    setBusy(format)
    try {
      onDownload(await writers[format].write(input), writers[format].file)
    } catch {
      void message.error(t('tileMapExportFailed'))
    } finally {
      setBusy(undefined)
    }
  }

  const off = disabled || !input || busy !== undefined
  return (
    <Flex wrap="wrap" gap={8}>
      <Button disabled={off} loading={busy === 'godot'} icon={<DownloadOutlined />} onClick={() => void run('godot')}>Godot 4 ZIP</Button>
      <Button disabled={off} loading={busy === 'unity'} icon={<DownloadOutlined />} onClick={() => void run('unity')}>{text('unity')}</Button>
      <Button disabled={off || iso} loading={busy === 'defold'} icon={<DownloadOutlined />} title={iso ? text('defoldOrtho') : undefined}
        onClick={() => void run('defold')}>{text('defold')}</Button>
      <Button disabled={off} loading={busy === 'tiled'} icon={<DownloadOutlined />} onClick={() => void run('tiled')}>{text('tiled')}</Button>
      <Button type="primary" disabled={disabled || !input} icon={<DownloadOutlined />} onClick={onPng}>{t('tileMapExport')}</Button>
    </Flex>
  )
}
