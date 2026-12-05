import { useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { SequenceResultArchive } from '../lib/sequenceResultArchive'
import { ArchiveBrowser } from './sequenceArchive/ArchiveBrowser'
import { archiveCopy } from './sequenceArchive/archiveCopy'
import { useArchiveActions } from './sequenceArchive/useArchiveActions'

interface Props {
  capture: () => Promise<Omit<SequenceResultArchive, 'name'> | null>
  ready: boolean
  restore: (entry: SequenceResultArchive) => Promise<void>
  prompt: string
  changePrompt: (value: string) => void
}

const LOCALES = { en: 'en', zh: 'zh-CN', ja: 'ja' } as const

export function SequenceArchive({ capture, ready, restore, prompt, changePrompt }: Props) {
  const { lang } = useLanguage()
  const copy = archiveCopy[lang]
  const labels = {
    en: ['Archive name', 'Archive current result', 'Prompt history', 'Save motion prompt'],
    zh: ['归档名称', '归档当前成果', '提示词记录', '保存动作提示词'],
    ja: ['保存名', '現在の結果を保存', 'プロンプト履歴', '動作プロンプトを保存'],
  }[lang]
  const [name, setName] = useState('')
  const importInput = useRef<HTMLInputElement>(null)
  const actions = useArchiveActions(copy)
  const { entries, busy } = actions
  const taken = entries.some(entry => entry.name === name.trim())
  return <Flex vertical gap={8} style={{ marginTop: 16 }}>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[2]} <select value="" onChange={e => changePrompt(e.target.value)}>
        <option value="">—</option>{actions.prompts.map(p => <option key={p}>{p}</option>)}
      </select></label>
      <Button disabled={!prompt.trim() || busy} onClick={() => void actions.rememberPrompt(prompt)}>{labels[3]}</Button>
    </Flex>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[0]} <Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
      <Button disabled={busy || !ready || !name.trim() || taken} onClick={() => void actions.save(capture, name.trim())}>{labels[1]}</Button>
    </Flex>
    <Typography.Text strong>{copy.archive}</Typography.Text>
    <ArchiveBrowser entries={entries} busy={busy} copy={copy} locale={LOCALES[lang]}
      onOpen={entry => void actions.run(() => restore(entry))} onDelete={entry => void actions.remove(entry)} />
    <Flex gap={8} wrap="wrap">
      <Button disabled={busy || !entries.length} onClick={() => void actions.backup()}>{copy.exportLocal}</Button>
      <Button disabled={busy} onClick={() => importInput.current?.click()}>{copy.importLocal}</Button>
      <input ref={importInput} type="file" hidden aria-label={copy.importLocal} accept=".zip,application/zip" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void actions.restoreBackup(file)
      }} />
      <Button danger disabled={busy} onClick={actions.clear}>{copy.clearCache}</Button>
    </Flex>
    {actions.status && <Typography.Text role="status">{actions.status}</Typography.Text>}
    {actions.error && <Alert type="error" title={actions.error} />}
  </Flex>
}
