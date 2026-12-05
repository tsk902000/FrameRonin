import { Card, Tabs, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import type { CharacterHandoff } from '../../lib/characterHandoff'
import type { DirectionRecord } from '../../lib/perfectDirectionsHistory'
import type { PerfectCopy } from './copy'
import HistoryPanel from './HistoryPanel'
import ResultPanel from './ResultPanel'
import type { DirectionResultsState, DirectionTab } from './useDirectionResults'

interface DirectionTabsProps {
  lang: Lang
  copy: PerfectCopy
  results: DirectionResultsState
  emptyText: string
  busy: boolean
  onFollowUp?: CharacterHandoff
  /** Returns the sheet to the Free Image card it came from. */
  onReturn?: (file: File) => void
  onView: (record: DirectionRecord) => void
}

/** The current direction grid and the local history, beside the settings column. */
export default function DirectionTabs({ lang, copy, results, emptyText, busy, onFollowUp, onReturn, onView }: DirectionTabsProps) {
  const { result, history } = results
  return <Card size="small" style={{ flex: '1 1 360px', minWidth: 0 }}>
    <Tabs activeKey={results.tab} onChange={key => results.setTab(key as DirectionTab)} items={[
      { key: 'result', label: copy.tabResult, children: result
        ? <ResultPanel key={result.id} lang={lang} copy={copy} result={result} busy={busy} onFollowUp={onFollowUp} onReturn={onReturn} />
        : <Typography.Text type="secondary">{emptyText}</Typography.Text> },
      { key: 'history', label: copy.tabHistory, children: <HistoryPanel copy={copy} records={history.records} loading={history.loading}
        disabled={busy} onView={onView} onDelete={record => void results.removeRecord(record)} /> },
    ]} />
  </Card>
}
