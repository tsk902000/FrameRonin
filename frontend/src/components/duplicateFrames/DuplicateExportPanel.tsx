import { useState } from 'react'
import { Button, message, Radio, Space, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import {
  copyFirstSheet,
  dedupedSheet,
  effectiveDuplicateGroups,
  type DuplicateExportMode,
  type DuplicateFrameAnalysis,
} from '../../lib/duplicateFrameAnalysis'
import { fillCopy, type DupFramesCopy } from './dupFramesCopy'

const { Text } = Typography

interface ExportPanelProps {
  copy: DupFramesCopy
  cells: HTMLCanvasElement[]
  analysis: DuplicateFrameAnalysis | null
  mergeOutline: boolean
  columns: number
  baseName: string
}

function saveCanvas(canvas: HTMLCanvasElement, name: string): Promise<void> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) { reject(new Error('png')); return }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    resolve()
  }, 'image/png'))
}

/** Dedupe removes later group members; copy-first keeps the frame count and copies the first member's pixels. */
export default function DuplicateExportPanel({ copy, cells, analysis, mergeOutline, columns, baseName }: ExportPanelProps) {
  const [mode, setMode] = useState<DuplicateExportMode>('dedupe')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (!analysis || !cells.length) { message.warning(copy.needResult); return }
    const groups = effectiveDuplicateGroups(analysis, mergeOutline)
    setBusy(true)
    try {
      if (mode === 'dedupe') {
        if (!groups.length) { message.warning(copy.noRemoved); return }
        const out = dedupedSheet(cells, groups, columns)
        await saveCanvas(out.canvas, `${baseName}_deduped.png`)
        message.success(fillCopy(copy.dedupeDone, { kept: out.kept, removed: out.removed }))
        return
      }
      if (!analysis.outline.length) { message.warning(copy.needOutline); return }
      const out = copyFirstSheet(cells, groups, columns)
      if (!out.replaced) { message.warning(copy.noReplace); return }
      await saveCanvas(out.canvas, `${baseName}_unified.png`)
      message.success(fillCopy(copy.copyDone, { total: out.total, replaced: out.replaced }))
    } catch {
      message.error(copy.downloadFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Text strong>{copy.exportTitle}</Text>
      <Radio.Group value={mode} onChange={(e) => setMode(e.target.value === 'copyFirst' ? 'copyFirst' : 'dedupe')}
        options={[{ value: 'dedupe', label: copy.modeDedupe }, { value: 'copyFirst', label: copy.modeCopyFirst }]} />
      <Button icon={<DownloadOutlined />} loading={busy} disabled={!analysis} onClick={() => void run()}>
        {copy.downloadProcessed}
      </Button>
    </Space>
  )
}
