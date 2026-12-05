import { useRef, useState } from 'react'
import { DeleteOutlined, DownloadOutlined } from '@ant-design/icons'
import { App, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import {
  customExport, EXAMPLE_EXPORT_FORMAT, ExportFormatError, parseExportFormat, TILE_EXPORT_FORMAT_MAX_BYTES, type ExportFormat,
} from '../../lib/tileExport/custom'
import type { TileExportInput } from '../../lib/tileExport/shared'

const STORAGE_KEY = 'frameronin.tileExportFormats'
const MAX_STORED = 20

const COPY = {
  en: {
    title: 'Custom export formats', add: 'Add export format', example: 'Example format', remove: 'Remove format {name}',
    exportAs: 'Export {name}', none: 'No custom formats yet. Add a format file (JSON) to export with your own layout.',
    added: 'Added the format “{name}”.', invalid: 'This format file cannot be used: {reason}', failed: 'The export failed: {reason}',
    limit: 'Up to {n} custom formats can be kept.', unsupported: 'Not for this map shape',
    notSaved: 'The format is available until the page closes (browser storage is unavailable).',
  },
  zh: {
    title: '自定义导出格式', add: '添加导出格式', example: '示例格式', remove: '移除格式 {name}',
    exportAs: '导出 {name}', none: '还没有自定义格式。添加一个格式文件（JSON），即可按自己的结构导出。',
    added: '已添加格式“{name}”。', invalid: '无法使用此格式文件：{reason}', failed: '导出失败：{reason}',
    limit: '最多保留 {n} 个自定义格式。', unsupported: '不适用于此地图类型', notSaved: '浏览器存储不可用，此格式只在页面关闭前可用。',
  },
  ja: {
    title: 'カスタム書き出し形式', add: '書き出し形式を追加', example: 'サンプル形式', remove: '形式 {name} を削除',
    exportAs: '{name} で書き出す', none: 'カスタム形式はまだありません。形式ファイル（JSON）を追加すると独自の構成で書き出せます。',
    added: '形式「{name}」を追加しました。', invalid: 'この形式ファイルは使えません：{reason}', failed: '書き出しに失敗しました：{reason}',
    limit: 'カスタム形式は {n} 個まで保存できます。', unsupported: 'このマップの形状には使えません',
    notSaved: 'ブラウザのストレージが使えないため、この形式はページを閉じるまで使えます。',
  },
}

interface StoredFormat {
  source: string
  format: ExportFormat
}

function readFormats(): StoredFormat[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.slice(0, MAX_STORED).flatMap(source => {
      try {
        return typeof source === 'string' ? [{ source, format: parseExportFormat(source) }] : []
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

function writeFormats(formats: readonly StoredFormat[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(formats.map(entry => entry.source)))
    return true
  } catch {
    return false
  }
}

const fill = (template: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), template)
const zipName = (name: string) => (name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-export') + '.zip'
const reasonOf = (error: unknown) => error instanceof Error ? error.message : String(error)

interface TileCustomExportsProps {
  input?: TileExportInput
  disabled: boolean
  onDownload: (blob: Blob, name: string) => void
}

/** User-defined export formats (templates over tiles, cells and layers), kept in this browser. */
export default function TileCustomExports({ input, disabled, onDownload }: TileCustomExportsProps) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const { message } = App.useApp()
  const [formats, setFormats] = useState<StoredFormat[]>(readFormats)
  const [busy, setBusy] = useState<string>()
  const picker = useRef<HTMLInputElement>(null)

  async function addFormat(file: File) {
    try {
      if (file.size > TILE_EXPORT_FORMAT_MAX_BYTES) throw new ExportFormatError(`larger than ${TILE_EXPORT_FORMAT_MAX_BYTES / 1024} KB`)
      const source = await file.text()
      const format = parseExportFormat(source)
      const rest = formats.filter(entry => entry.format.name !== format.name)
      if (rest.length >= MAX_STORED) {
        void message.warning(fill(copy.limit, { n: MAX_STORED }))
        return
      }
      const next = [...rest, { source, format }]
      setFormats(next)
      if (!writeFormats(next)) void message.info(copy.notSaved)
      void message.success(fill(copy.added, { name: format.name }))
    } catch (error) {
      void message.error(fill(copy.invalid, { reason: reasonOf(error) }))
    }
  }

  async function run(format: ExportFormat) {
    if (!input) return
    setBusy(format.name)
    try {
      onDownload(await customExport(format, input), zipName(format.name))
    } catch (error) {
      void message.error(fill(copy.failed, { reason: reasonOf(error) }))
    } finally {
      setBusy(undefined)
    }
  }

  function remove(name: string) {
    const next = formats.filter(entry => entry.format.name !== name)
    setFormats(next)
    writeFormats(next)
  }

  return (
    <Flex vertical gap={6} role="group" aria-label={copy.title}>
      <Flex gap={8} align="center" wrap="wrap">
        <Typography.Text strong>{copy.title}</Typography.Text>
        <Button size="small" onClick={() => picker.current?.click()}>{copy.add}</Button>
        <Button size="small" type="link" onClick={() => onDownload(new Blob([EXAMPLE_EXPORT_FORMAT], { type: 'application/json' }), 'tile-export-format.json')}>
          {copy.example}</Button>
        <input ref={picker} type="file" hidden aria-label={copy.add} accept=".json,application/json"
          onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void addFormat(file); event.currentTarget.value = '' }} />
      </Flex>
      {!formats.length && <Typography.Text type="secondary">{copy.none}</Typography.Text>}
      <Flex gap={6} wrap="wrap">
        {formats.map(({ format }) => {
          const supported = !input || format.shapes.includes(input.shape)
          return (
            <Flex key={format.name} gap={2} align="center">
              <Button icon={<DownloadOutlined />} loading={busy === format.name} disabled={disabled || !input || !supported || busy !== undefined}
                title={supported ? undefined : copy.unsupported} aria-label={fill(copy.exportAs, { name: format.name })}
                onClick={() => void run(format)}>{format.name}</Button>
              <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label={fill(copy.remove, { name: format.name })}
                onClick={() => remove(format.name)} />
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
