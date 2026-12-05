import { useState } from 'react'
import { Button, message, Select, Space } from 'antd'
import { ScanOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { detectSheetGridFromUrl, SHEET_GRID_PRESETS } from '../../lib/sheetGridDetect'
import { fillSheetCopy, sheetProCopy } from './sheetProCopy'

interface GridDetectProps {
  sourceUrl: string | null
  onApply: (cols: number, rows: number) => void
}

/** Auto-detect columns × rows from gutters, or apply a common 6 × N preset. */
export default function SheetProGridDetect({ sourceUrl, onApply }: GridDetectProps) {
  const { lang } = useLanguage()
  const copy = sheetProCopy[lang]
  const [busy, setBusy] = useState(false)

  const detect = async () => {
    if (!sourceUrl) return
    setBusy(true)
    try {
      const grid = await detectSheetGridFromUrl(sourceUrl)
      if (!grid) { message.warning(copy.detectFailed); return }
      onApply(grid.cols, grid.rows)
      message.success(fillSheetCopy(copy.detected, { cols: grid.cols, rows: grid.rows }))
    } catch {
      message.error(copy.detectFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Space wrap align="center">
      <Button icon={<ScanOutlined />} loading={busy} disabled={!sourceUrl} onClick={() => void detect()}>{copy.autoDetect}</Button>
      <Select
        aria-label={copy.preset}
        placeholder={copy.preset}
        style={{ width: 200 }}
        value={null}
        options={SHEET_GRID_PRESETS.map(p => ({ value: `${p.cols}x${p.rows}`, label: `${p.cols} × ${p.rows}` }))}
        onChange={(value: string) => {
          const [cols, rows] = value.split('x').map(Number)
          if (cols && rows) onApply(cols, rows)
        }}
      />
    </Space>
  )
}
