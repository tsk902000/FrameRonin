import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Flex, Input } from 'antd'
import { useLanguage } from '../i18n/context'
import { recentHiAiTasks, resumeHiAiTask, seedreamModel, subscribeHiAiTasks } from './hiaiImage'
import { recordGeneratedImage } from './history'

const labels = {
  en: ['Recover a HiAi task', 'HiAi task ID', 'Retrieve result', 'Download PNG', 'Recent task IDs', 'If submission was interrupted before an ID appeared, check your HiAi task list before generating again.'],
  zh: ['恢复 HiAi 任务', 'HiAi 任务 ID', '取回结果', '下载 PNG', '最近任务 ID', '若提交中断且未显示任务 ID，请先检查 HiAi 任务列表。'],
  ja: ['HiAi タスクの復元', 'HiAi タスク ID', '結果を取得', 'PNG を保存', '最近のタスク ID', 'ID の表示前に送信が中断した場合は、再生成する前に HiAi のタスク一覧を確認してください。'],
}

export default function HiAiRecovery({ apiKey, disabled }: { apiKey: string; disabled: boolean }) {
  const { lang } = useLanguage()
  const [title, idLabel, retrieve, download, recentLabel, hint] = labels[lang]
  const field = useId()
  const recent = useSyncExternalStore(subscribeHiAiTasks, recentHiAiTasks)
  const [manual, setManual] = useState<string>()
  const id = manual ?? recent[0] ?? ''
  const [result, setResult] = useState<{ url: string; id: string }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  async function recover() {
    if (active.current || !apiKey.trim() || !id.trim()) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setResult(undefined)
    try {
      const image = await resumeHiAiTask(apiKey.trim(), id.trim(), controller.signal)
      controller.signal.throwIfAborted()
      setResult({ url: URL.createObjectURL(image), id: id.trim() })
      void recordGeneratedImage(seedreamModel, image)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return <details>
    <summary>{title}{recent.length ? ' · ' + recent[0] : ''}</summary>
    <Flex vertical gap={6}>
      {recent.length > 1 && <label>{recentLabel} <select value={recent.includes(id) ? id : ''} disabled={busy}
        onChange={event => setManual(event.target.value)}>
        <option value="" />{recent.map(task => <option key={task}>{task}</option>)}
      </select></label>}
      <label htmlFor={field}>{idLabel}</label>
      <Input id={field} value={id} onChange={event => setManual(event.target.value)} disabled={busy} />
      <small>{hint}</small>
      <Button disabled={disabled || busy || !apiKey.trim() || !id.trim()} loading={busy} onClick={recover}>{retrieve}</Button>
      {error && <span role="alert">{error}</span>}
      {result && <a download={result.id + '.png'} href={result.url}>{download}</a>}
    </Flex>
  </details>
}
