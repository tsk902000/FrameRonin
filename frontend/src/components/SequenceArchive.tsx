import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input } from 'antd'
import { useLanguage } from '../i18n/context'
import { deleteSequenceResult, listSequenceResults, openSequenceResult, promptKey, rememberSequencePrompt, saveSequenceResult, sequencePrompts, type SequenceResultArchive } from '../lib/sequenceResultArchive'

interface Props {
  capture: () => Promise<Omit<SequenceResultArchive, 'name'> | null>
  ready: boolean
  restore: (entry: SequenceResultArchive) => Promise<void>
  prompt: string
  changePrompt: (value: string) => void
}

export function SequenceArchive({ capture, ready, restore, prompt, changePrompt }: Props) {
  const { lang } = useLanguage()
  const labels = {
    en: ['Archive name', 'Archive current result', 'Archived results', 'Reopen result', 'Delete archive', 'Prompt history', 'Save motion prompt'],
    zh: ['归档名称', '归档当前成果', '归档成果', '重新打开成果', '删除归档', '提示词记录', '保存动作提示词'],
    ja: ['保存名', '現在の結果を保存', '保存した結果', '結果を開く', '保存を削除', 'プロンプト履歴', '動作プロンプトを保存'],
  }[lang]
  const [name, setName] = useState('')
  const [names, setNames] = useState<string[]>([])
  const [selected, setSelected] = useState('')
  const [prompts, setPrompts] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function refresh() { setNames((await listSequenceResults()).map(String)) }
  useEffect(() => {
    void refresh().catch(e => setError(String(e)))
    const reload = () => { try { setPrompts(sequencePrompts()) } catch (e) { setError(String(e)) } }
    reload()
    window.addEventListener(promptKey, reload)
    window.addEventListener('storage', reload)
    return () => { window.removeEventListener(promptKey, reload); window.removeEventListener('storage', reload) }
  }, [])
  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(String(e)) }
    finally { lock.current = false; setBusy(false) }
  }
  return <Flex vertical gap={8} style={{ marginTop: 16 }}>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[5]} <select value="" onChange={e => changePrompt(e.target.value)}>
        <option value="">—</option>{prompts.map(p => <option key={p}>{p}</option>)}
      </select></label>
      <Button disabled={!prompt.trim() || busy} onClick={() => void run(async () => rememberSequencePrompt(prompt))}>{labels[6]}</Button>
    </Flex>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{labels[0]} <Input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
      <Button disabled={busy || !ready || !name.trim() || names.includes(name.trim())} onClick={() => void run(async () => {
        const snapshot = await capture()
        if (!snapshot) return
        const key = name.trim()
        await saveSequenceResult({ ...snapshot, name: key, createdAt: Date.now() })
        await refresh()
        setSelected(key)
      })}>{labels[1]}</Button>
      <label>{labels[2]} <select value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">—</option>{names.map(key => <option key={key}>{key}</option>)}
      </select></label>
      <Button disabled={busy || !selected} onClick={() => void run(async () => {
        const entry = await openSequenceResult(selected)
        if (!entry) throw Error(selected)
        await restore(entry)
      })}>{labels[3]}</Button>
      <Button disabled={busy || !selected} onClick={() => void run(async () => {
        await deleteSequenceResult(selected)
        setSelected('')
        await refresh()
      })}>{labels[4]}</Button>
    </Flex>
    {error && <Alert type="error" title={error} />}
  </Flex>
}
