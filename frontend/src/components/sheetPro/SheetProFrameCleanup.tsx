import { useState } from 'react'
import { Button, message, Space, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { scanFrames } from '../../lib/sheetProFrameCleanup'
import { fillSheetCopy, sheetProCopy } from './sheetProCopy'

const { Text } = Typography

interface FrameCleanupProps {
  frameUrls: readonly string[]
  selected: readonly boolean[]
  onSelect: (next: boolean[]) => void
  onDelete: (indices: number[]) => void
}

type ScanAction = 'excludeBlank' | 'deleteBlank' | 'deleteDuplicate'

/** One-click cleanup over the split frames; each action reports a count or says nothing was found. */
export default function SheetProFrameCleanup({ frameUrls, selected, onSelect, onDelete }: FrameCleanupProps) {
  const { lang } = useLanguage()
  const copy = sheetProCopy[lang]
  const [busy, setBusy] = useState<ScanAction | null>(null)
  const selectedCount = frameUrls.filter((_, i) => selected[i]).length

  const runScan = async (action: ScanAction) => {
    setBusy(action)
    try {
      const scan = await scanFrames(frameUrls)
      const indices = action === 'deleteDuplicate' ? scan.duplicateLater : scan.blank
      if (!indices.length) { message.info(action === 'deleteDuplicate' ? copy.noDuplicate : copy.noBlank); return }
      if (action === 'excludeBlank') {
        const blank = new Set(indices)
        onSelect(frameUrls.map((_, i) => !blank.has(i) && !!selected[i]))
        message.success(fillSheetCopy(copy.excludedBlank, { n: indices.length }))
        return
      }
      onDelete(indices)
      message.success(fillSheetCopy(action === 'deleteDuplicate' ? copy.deletedDuplicate : copy.deletedBlank, { n: indices.length }))
    } catch {
      message.error(copy.scanFailed)
    } finally {
      setBusy(null)
    }
  }

  const deleteUnselected = () => {
    const indices = frameUrls.map((_, i) => i).filter(i => !selected[i])
    if (!indices.length) { message.info(copy.noUnselected); return }
    // Deleting every frame is never what "delete unselected" means; refuse instead of emptying the sheet.
    if (indices.length === frameUrls.length) { message.warning(copy.noneSelected); return }
    onDelete(indices)
    message.success(fillSheetCopy(copy.deletedUnselected, { n: indices.length }))
  }

  return (
    <Space wrap align="center">
      <Button onClick={() => onSelect(frameUrls.map(() => true))}>{copy.selectAll}</Button>
      <Button loading={busy === 'excludeBlank'} disabled={!!busy} onClick={() => void runScan('excludeBlank')}>{copy.excludeBlank}</Button>
      <Button loading={busy === 'deleteBlank'} disabled={!!busy} onClick={() => void runScan('deleteBlank')}>{copy.deleteBlank}</Button>
      <Button loading={busy === 'deleteDuplicate'} disabled={!!busy} onClick={() => void runScan('deleteDuplicate')}>{copy.deleteDuplicate}</Button>
      <Button danger disabled={!!busy} onClick={deleteUnselected}>{copy.deleteUnselected}</Button>
      <Text type="secondary" data-testid="sheet-pro-selected-count">{fillSheetCopy(copy.selectedCount, { n: selectedCount, total: frameUrls.length })}</Text>
    </Space>
  )
}
