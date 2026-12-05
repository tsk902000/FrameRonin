import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, App, Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  clearSequenceResults, deleteSequenceResult, listSequenceResultEntries, promptKey, rememberSequencePrompt, saveSequenceResult,
  sequencePrompts, type SequenceResultArchive,
} from '../lib/sequenceResultArchive'
import { entryHash, exportSequenceArchive, readSequenceArchive, uniqueName } from '../lib/sequenceArchiveBackup'
import { downloadBlob } from '../lib/imageFileInput'
import { ArchiveBrowser } from './sequenceArchive/ArchiveBrowser'
import { archiveCopy, fillArchive } from './sequenceArchive/archiveCopy'

interface Props {
  capture: () => Promise<Omit<SequenceResultArchive, 'name'> | null>
  ready: boolean
  restore: (entry: SequenceResultArchive) => Promise<void>
  prompt: string
  changePrompt: (value: string) => void
}

const LOCALES = { en: 'en', zh: 'zh-CN', ja: 'ja' } as const

/** Adds backup entries whose content is new; returns how many were added and skipped. */
async function importEntries(incoming: readonly SequenceResultArchive[]): Promise<{ imported: number; skipped: number }> {
  const existing = await listSequenceResultEntries()
  const hashes = new Set(await Promise.all(existing.map(entryHash)))
  const taken = new Set(existing.map(entry => entry.name))
  let imported = 0
  for (const entry of incoming) {
    const hash = await entryHash(entry)
    if (hashes.has(hash)) continue
    hashes.add(hash)
    const name = uniqueName(entry.name, taken)
    taken.add(name)
    await saveSequenceResult({ ...entry, name })
    imported++
  }
  return { imported, skipped: incoming.length - imported }
}

export function SequenceArchive({ capture, ready, restore, prompt, changePrompt }: Props) {
  const { lang } = useLanguage()
  const { message, modal } = App.useApp()
  const copy = archiveCopy[lang]
  const labels = {
    en: ['Archive name', 'Archive current result', 'Prompt history', 'Save motion prompt'],
    zh: ['归档名称', '归档当前成果', '提示词记录', '保存动作提示词'],
    ja: ['保存名', '現在の結果を保存', 'プロンプト履歴', '動作プロンプトを保存'],
  }[lang]
  const [name, setName] = useState('')
  const [entries, setEntries] = useState<SequenceResultArchive[]>([])
  const [prompts, setPrompts] = useState<string[]>([])
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const importInput = useRef<HTMLInputElement>(null)
  const refresh = useCallback(async () => { setEntries(await listSequenceResultEntries()) }, [])
  useEffect(() => {
    void refresh().catch(e => setError(String(e)))
    const reload = () => { try { setPrompts(sequencePrompts()) } catch (e) { setError(String(e)) } }
    reload()
    window.addEventListener(promptKey, reload)
    window.addEventListener('storage', reload)
    return () => { window.removeEventListener(promptKey, reload); window.removeEventListener('storage', reload) }
  }, [refresh])
  async function run(action: () => Promise<void>, failure?: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(failure ?? String(e)) }
    finally { lock.current = false; setBusy(false); setStatus('') }
  }
  const save = () => run(async () => {
    const snapshot = await capture()
    if (!snapshot) return
    await saveSequenceResult({ ...snapshot, name: name.trim(), createdAt: Date.now() })
    await refresh()
  })
  const backup = () => run(async () => {
    const all = await listSequenceResultEntries()
    const blob = await exportSequenceArchive(all, done => setStatus(fillArchive(copy.exporting, { current: done, total: all.length })))
    downloadBlob(blob, 'free-sequence-archive.zip')
    message.success(fillArchive(copy.exported, { count: all.length }))
  })
  const restoreBackup = (file: File) => run(async () => {
    const result = await importEntries(await readSequenceArchive(file))
    await refresh()
    message.success(fillArchive(copy.imported, { count: result.imported, skipped: result.skipped }))
  }, copy.importFailed)
  const clear = () => modal.confirm({
    title: copy.clearTitle, content: copy.clearBody, okText: copy.clearConfirm, cancelText: copy.cancel, okButtonProps: { danger: true },
    onOk: () => run(async () => {
      await clearSequenceResults()
      try { localStorage.removeItem(promptKey) } catch { /* Prompt history may be unavailable. */ }
      window.dispatchEvent(new Event(promptKey))
      await refresh()
      message.success(copy.cleared)
    }),
  })
  const taken = entries.some(entry => entry.name === name.trim())
  return <Flex vertical gap={8} style={{ marginTop: 16 }}>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[2]} <select value="" onChange={e => changePrompt(e.target.value)}>
        <option value="">—</option>{prompts.map(p => <option key={p}>{p}</option>)}
      </select></label>
      <Button disabled={!prompt.trim() || busy} onClick={() => void run(async () => rememberSequencePrompt(prompt))}>{labels[3]}</Button>
    </Flex>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[0]} <Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
      <Button disabled={busy || !ready || !name.trim() || taken} onClick={() => void save()}>{labels[1]}</Button>
    </Flex>
    <Typography.Text strong>{copy.archive}</Typography.Text>
    <ArchiveBrowser entries={entries} busy={busy} copy={copy} locale={LOCALES[lang]}
      onOpen={entry => void run(() => restore(entry))}
      onDelete={entry => void run(async () => { await deleteSequenceResult(entry.name); await refresh() })} />
    <Flex gap={8} wrap="wrap">
      <Button disabled={busy || !entries.length} onClick={() => void backup()}>{copy.exportLocal}</Button>
      <Button disabled={busy} onClick={() => importInput.current?.click()}>{copy.importLocal}</Button>
      <input ref={importInput} type="file" hidden aria-label={copy.importLocal} accept=".zip,application/zip" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void restoreBackup(file)
      }} />
      <Button danger disabled={busy} onClick={clear}>{copy.clearCache}</Button>
    </Flex>
    {status && <Typography.Text role="status">{status}</Typography.Text>}
    {error && <Alert type="error" title={error} />}
  </Flex>
}
