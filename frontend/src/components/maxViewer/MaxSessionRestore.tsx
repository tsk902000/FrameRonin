import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { clearMaxSession, type MaxSessionRecord } from '../../lib/maxSession'
import type { MaxSession } from './useMaxSession'

const COPY = {
  en: { offer: 'The last One Image Max result ({name}, {time}) is saved in this browser, including its erased or edited version.', restore: 'Restore last result', discard: 'Discard', saveFailed: 'Could not save this result in the browser; download it to keep it.', autosave: 'Edits are saved in this browser automatically.' },
  zh: { offer: '本浏览器保存了上次的一图 Max 成果（{name}，{time}），包括擦除或编辑后的版本。', restore: '恢复上次成果', discard: '丢弃', saveFailed: '无法在浏览器中保存此成果，请下载保留。', autosave: '编辑会自动保存在本浏览器中。' },
  ja: { offer: '前回の一枚 Max の成果（{name}、{time}）がこのブラウザーに保存されています。消去や編集後の版も含みます。', restore: '前回の成果を復元', discard: '破棄', saveFailed: 'このブラウザーに成果を保存できません。残すにはダウンロードしてください。', autosave: '編集はこのブラウザーに自動保存されます。' },
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
}

interface MaxSessionBannerProps {
  session: MaxSession
  /** A Max result is on screen and being saved. */
  saving: boolean
  onRestore: (record: MaxSessionRecord) => void
}

/** 'Restore last result' prompt plus the autosave note or failure for the single Max page. */
export function MaxSessionBanner({ session, saving, onRestore }: MaxSessionBannerProps) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const { offer, failed, dismiss } = session
  return <>
    {offer && <Alert type="info" showIcon style={{ marginBottom: 12 }}
      title={fill(c.offer, { name: offer.sheet.name, time: new Date(offer.createdAt).toLocaleString(lang) })}
      action={<Flex gap={6} wrap>
        <Button size="small" type="primary" onClick={() => { dismiss(); onRestore(offer) }}>{c.restore}</Button>
        <Button size="small" onClick={() => { dismiss(); void clearMaxSession().catch(() => { /* Nothing to clear. */ }) }}>{c.discard}</Button>
      </Flex>} />}
    {failed && <Alert type="warning" role="alert" title={c.saveFailed} style={{ marginBottom: 12 }} />}
    {saving && !failed && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.autosave}</Typography.Text>}
  </>
}
