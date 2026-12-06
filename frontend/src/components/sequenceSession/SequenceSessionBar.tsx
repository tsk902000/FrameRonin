import { Alert, Button, Checkbox, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { MAX_SESSION_BYTES, MAX_SESSION_RESULTS } from '../../lib/sequenceSessionCache'
import type { SequenceSession } from './useSequenceSession'

const LIMIT_MB = Math.round(MAX_SESSION_BYTES / 1024 ** 2)

const COPY = {
  en: { title: 'Result cache', auto: 'Cache results automatically', clear: 'Clear result cache',
    hint: `The newest ${MAX_SESSION_RESULTS} results (up to ${LIMIT_MB} MB) with their frame edits, layout and the form are kept on this device and come back after a reload. Archive a result to keep it permanently.`,
    status: (count: number, mb: string) => `${count} cached result${count === 1 ? '' : 's'} (${mb} MB).`,
    skipped: (count: number) => ` ${count} older or larger result${count === 1 ? ' is' : 's are'} not cached.`,
    restored: (count: number) => `Restored ${count} cached result${count === 1 ? '' : 's'} from your last session.`,
    unavailable: 'The result cache is unavailable in this browser. Download or archive results you want to keep.',
    full: 'The result cache is full. Download or archive results you want to keep, then clear the cache.' },
  zh: { title: '成果缓存', auto: '自动缓存成果', clear: '清除成果缓存',
    hint: `最新的 ${MAX_SESSION_RESULTS} 个成果（最多 ${LIMIT_MB} MB）连同帧编辑、排版和表单会保存在本机，刷新后自动恢复。需要长期保留的成果请归档。`,
    status: (count: number, mb: string) => `已缓存 ${count} 个成果（${mb} MB）。`,
    skipped: (count: number) => `另有 ${count} 个较早或较大的成果未缓存。`,
    restored: (count: number) => `已从上次会话恢复 ${count} 个缓存成果。`,
    unavailable: '此浏览器无法使用成果缓存，请及时下载或归档需要保留的成果。',
    full: '成果缓存空间不足，请及时下载或归档需要保留的成果，然后清除缓存。' },
  ja: { title: '結果キャッシュ', auto: '結果を自動でキャッシュ', clear: '結果キャッシュを消去',
    hint: `最新 ${MAX_SESSION_RESULTS} 件の結果（最大 ${LIMIT_MB} MB）をコマの編集、レイアウト、入力内容とともにこの端末に保存し、再読み込み後に復元します。残したい結果は保存（アーカイブ）してください。`,
    status: (count: number, mb: string) => `${count} 件の結果をキャッシュ中（${mb} MB）。`,
    skipped: (count: number) => `古いまたは大きい結果 ${count} 件はキャッシュしていません。`,
    restored: (count: number) => `前回のセッションから ${count} 件の結果を復元しました。`,
    unavailable: 'このブラウザでは結果キャッシュを使えません。残したい結果はダウンロードするか保存してください。',
    full: '結果キャッシュの容量が足りません。残したい結果をダウンロードまたは保存してから、キャッシュを消去してください。' },
}

/** Status, on/off switch and clear button of the automatic Free Sequence result cache. */
export function SequenceSessionBar({ session }: { session: SequenceSession }) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const { status } = session
  return <Flex vertical gap={6} role="group" aria-label={c.title} style={{ marginTop: 16 }}>
    <Typography.Text strong>{c.title}</Typography.Text>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.hint}</Typography.Text>
    <Flex gap={12} wrap="wrap" align="center">
      <Checkbox checked={session.autoCache} onChange={event => session.setAutoCache(event.target.checked)}>{c.auto}</Checkbox>
      <Button danger disabled={session.busy} onClick={session.clear}>{c.clear}</Button>
    </Flex>
    {session.autoCache && <Typography.Text role="status">
      {c.status(status.count, (status.bytes / 1024 ** 2).toFixed(1))}{status.skipped > 0 && c.skipped(status.skipped)}
    </Typography.Text>}
    {session.restored > 0 && <Alert type="info" showIcon title={c.restored(session.restored)} />}
    {session.problem && <Alert type="warning" showIcon title={c[session.problem]} />}
  </Flex>
}
