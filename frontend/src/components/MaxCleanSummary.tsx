import { Alert } from 'antd'
import { useLanguage } from '../i18n/context'
import type { MaxCleanReport } from '../lib/maxSheetClean'

const copy = {
  en: {
    title: 'Auto clean',
    alpha: 'The background was already transparent.',
    removed: (colours: string) => `Removed the background (${colours}).`,
    kept: 'No single background colour runs along the border, so the background was kept. Use Background removal below.',
    moved: (n: number) => `Moved ${n} pose ${n === 1 ? 'row' : 'rows'} back to the layout row.`,
    missing: (list: string) => `Not drawn by the model: ${list}. Generate again or draw these rows; the animation preview skips them.`,
    short: (list: string) => `Fewer frames than the layout: ${list}. The animation preview skips the empty cells.`,
    row: (row: number) => `row ${row}`,
  },
  zh: {
    title: '自动整理',
    alpha: '背景本来就是透明的。',
    removed: (colours: string) => `已去除背景（${colours}）。`,
    kept: '边缘没有单一的背景色，已保留背景。可在下方“背景处理”中手动去除。',
    moved: (n: number) => `已把 ${n} 行动作移回对应的布局行。`,
    missing: (list: string) => `模型没有画出：${list}。请重新生成或补画这些行；动画预览会跳过它们。`,
    short: (list: string) => `帧数少于布局：${list}。动画预览会跳过空格。`,
    row: (row: number) => `第 ${row} 行`,
  },
  ja: {
    title: '自動整理',
    alpha: '背景はもともと透明でした。',
    removed: (colours: string) => `背景（${colours}）を除去しました。`,
    kept: '縁に単一の背景色がないため、背景を残しました。下の「背景除去」で除去できます。',
    moved: (n: number) => `${n} 行のポーズを本来のレイアウト行へ戻しました。`,
    missing: (list: string) => `モデルが描かなかった行：${list}。再生成するか描き足してください。アニメプレビューでは飛ばします。`,
    short: (list: string) => `レイアウトよりフレームが少ない行：${list}。アニメプレビューでは空のセルを飛ばします。`,
    row: (row: number) => `${row} 行目`,
  },
}

/** What the automatic Max clean-up removed, moved and could not find. */
export default function MaxCleanSummary({ report }: { report: MaxCleanReport }) {
  const c = copy[useLanguage().lang]
  const lines = [
    report.background === 'alpha' ? c.alpha : report.background ? c.removed(report.background.join(', ')) : c.kept,
    report.movedRows ? c.moved(report.movedRows) : '',
    report.missing.length ? c.missing(report.missing.map(item => `${item.name} (${c.row(item.row)})`).join(', ')) : '',
    report.short.length ? c.short(report.short.map(item => `${item.name} (${c.row(item.row)}) ${item.found}/${item.expected}`).join(', ')) : '',
  ].filter(Boolean)
  const warn = !report.background || report.missing.length > 0 || report.short.length > 0
  return <Alert type={warn ? 'warning' : 'success'} showIcon title={c.title} role="status" data-max-clean
    description={<ul style={{ margin: 0, paddingInlineStart: 18 }}>{lines.map(line => <li key={line}>{line}</li>)}</ul>} />
}
