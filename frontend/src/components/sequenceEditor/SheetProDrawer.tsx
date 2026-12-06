import { lazy, Suspense } from 'react'
import { Button, Drawer, Flex, Spin, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { handOffToSheetPro, SHEET_PRO_GRID_LIMIT, validSheetProGrid, type SheetProGrid } from '../../lib/sheetProHandoff'
import { fill } from './sequenceEditorCopy'
import { resultToolsCopy } from './resultToolsCopy'

const RoninProSheetPro = lazy(() => import('../RoninProSheetPro'))

export interface SheetProSheet {
  file: File
  grid: SheetProGrid
}

export interface SheetProDrawerProps {
  sheet: SheetProSheet | null
  onClose: () => void
  /** Hands the sheet to the standalone Sheet Pro page and navigates there. */
  onOpenPage?: () => void
}

/** Sheet Pro embedded in Free Sequence: the exported sheet opens split by its own columns and rows. */
export function SheetProDrawer({ sheet, onClose, onOpenPage }: SheetProDrawerProps) {
  const { lang } = useLanguage()
  const t = resultToolsCopy[lang]
  const openPage = onOpenPage && sheet ? () => { handOffToSheetPro(sheet.file, sheet.grid); onOpenPage() } : undefined
  return <Drawer open={!!sheet} onClose={onClose} title={t.sheetProTitle} size="min(1100px, 100vw)" destroyOnHidden>
    {sheet && <Flex vertical gap={12}>
      <Flex gap={8} wrap="wrap" align="center">
        <Typography.Text role="status">{fill(validSheetProGrid(sheet.grid) ? t.sheetProGrid : t.sheetProGridTooLarge,
          { ...sheet.grid, limit: SHEET_PRO_GRID_LIMIT })}</Typography.Text>
        {openPage && <Button onClick={openPage}>{t.sheetProFull}</Button>}
      </Flex>
      <Suspense fallback={<Flex gap={8} align="center"><Spin size="small" /><Typography.Text type="secondary">{t.sheetProLoading}</Typography.Text></Flex>}>
        <RoninProSheetPro initialSheet={sheet} />
      </Suspense>
    </Flex>}
  </Drawer>
}
