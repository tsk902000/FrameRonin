import { HostedAccount } from './HostedAccount'
import HostedPresetPicker from './HostedPresetPicker'
import { useRef, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

const labels = {
  en: ['Paid hosted sequence', 'Action prompt', 'Reference PNG (white background)', 'Quality tier', 'Duration', 'Get quote', 'Approve and submit', 'uses', 'Open FrameRonin → API Settings for Studio or recharge mode', 'Save the task ID to recover the result', 'Submission outcome unknown. Check your hosted tasks before trying again.', 'Quote unavailable.', 'Load the last 100 paid jobs submitted on this computer', 'No saved tasks for this key.', 'Local history could not be saved. Copy this task ID.'],
  zh: ['云端付费自由序列', '动作提示词', '参考 PNG（白底）', '线路', '时长', '查询报价', '授权并提交', '次额度', '打开 FrameRonin → API 设置，选择工作室或代充模式', '保存任务 ID 以领取结果', '提交结果未知。请先检查云端任务再重试。', '无法取得报价。', '查看本机提交的最近 100 个付费任务', '此 Key 没有已保存任务。', '本机历史未能保存，请复制任务 ID。'],
  ja: ['有料クラウドシーケンス', '動作プロンプト', '参照 PNG（白背景）', '品質', '長さ', '見積もり', '承認して送信', '回分', 'FrameRonin → API 設定でスタジオ・チャージモードを選択', '結果の取得用にタスク ID を保存してください', '送信結果が不明です。再試行の前にクラウドのタスクを確認してください。', '見積もりを取得できませんでした。', 'この端末で送信した直近100件の有料タスク', 'このキーで保存されたタスクはありません。', 'ローカル履歴を保存できませんでした。タスク ID をコピーしてください。'],
}
type Props = { hostedKey: string; token: string; recoveryBusy: boolean; onBusyChange: (busy: boolean) => void; onSubmit: (id: string, retained?: boolean) => void }
type Quote = {ticket: string; uses: number}

export function HostedPaidSequence({ hostedKey, token, onSubmit, recoveryBusy, onBusyChange }: Props) {
  const { lang } = useLanguage()
  const t = labels[lang]
  const [line, setLine] = useState('optus')
  const [duration, setDuration] = useState('two-seconds')
  const [prompt, setPrompt] = useState('')
  const [file, setFile] = useState<File>()
  const [quote, setQuote] = useState<Quote>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [ids, setIds] = useState<string[]>()
  async function listJobs() {
    if (active.current) return
    active.current = true
    setBusy(true)
    onBusyChange(true)
    setMessage('')
    try {
      const response = await fetch('/api/studio/hosted-paid/sequence/jobs', {
        cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: {'X-FrameRonin-Hosted-Key': hostedKey.trim(), 'X-FrameRonin-Image-Agent-Token': token.trim()},
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      const data = await response.json()
      setIds(data.ids)
    } catch (error) { setMessage(String(error)) }
    finally { active.current = false; setBusy(false); onBusyChange(false) }
  }
  const active = useRef(false)
  function reset() { setQuote(undefined); setMessage('') }
  async function run() {
    if (!file || active.current) return
    active.current = true
    setBusy(true)
    onBusyChange(true)
    setMessage('')
    const approval = quote
    setQuote(undefined)
    try {
      const form = new FormData()
      form.set('image', file)
      form.set('prompt', prompt)
      form.set('line', line)
      form.set('duration', duration)
      const response = await fetch('/api/studio/hosted-paid/sequence/' + (approval ? 'submit' : 'quote'), {
        method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: { 'X-FrameRonin-Hosted-Key': hostedKey.trim(), 'X-FrameRonin-Image-Agent-Token': token.trim(),
          ...(approval ? { 'Content-Type': 'application/json' } : {}) },
        body: approval ? JSON.stringify({ticket: approval.ticket, approvedUses: approval.uses}) : form,
      })
      const result = await response.json()
      if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : t[approval ? 10 : 11])
      if (approval) {
        if (typeof result.id !== 'string') throw Error(t[10])
        if (result.historySaved === true) setIds(previous => previous ? [result.id, ...previous.filter(id => id !== result.id)].slice(0, 100) : undefined)
        onSubmit(result.id)
        setMessage(t[result.historySaved === false ? 14 : 9] + ' · ' + result.id)
      } else {
        if (typeof result.ticket !== 'string' || !Number.isInteger(result.uses) || result.uses < 1) throw Error(t[11])
        setQuote(result)
      }
    } catch (error) {
      setMessage(error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError) ? error.message : t[approval ? 10 : 11])
    } finally { active.current = false; setBusy(false); onBusyChange(false) }
  }
  const blocked = busy || recoveryBusy
  return <details><summary>{t[0]}</summary>
    <Flex vertical gap={8}>
      <a href="https://frameronin.com" target="_blank" rel="noreferrer">{t[8]}</a>
      <HostedAccount hostedKey={hostedKey} token={token} onSelect={id => onSubmit(id, true)} disabled={blocked} />
      <Button disabled={blocked || !hostedKey.trim() || !token.trim()} onClick={() => void listJobs()}>{t[12]}</Button>
      {ids && (ids.length ? <Flex gap={6} wrap="wrap">{ids.map(id => <Button key={id} size="small" disabled={blocked} onClick={() => onSubmit(id)}>{id}</Button>)}</Flex> : <span>{t[13]}</span>)}
      <HostedPresetPicker hostedKey={hostedKey} token={token} disabled={blocked} onPick={preset => {
        reset()
        setPrompt(current => [preset, current.replace(/(?<!\S)##\S+/gu, '').trim()].filter(Boolean).join('\n'))
      }} />
      <label>{t[1]} <textarea value={prompt} maxLength={8000} disabled={blocked} onChange={e => {reset(); setPrompt(e.target.value)}} /></label>
      <label>{t[2]} <input type="file" accept="image/png" disabled={blocked} onChange={e => {reset(); setFile(e.target.files?.[0])}} /></label>
      <label>{t[3]} <select value={line} disabled={blocked} onChange={e => {reset(); setLine(e.target.value)}}>
        {['Optus', 'Sol', 'Terra', 'Luna', 'Astra'].map(l => <option key={l} value={l.toLowerCase()}>{l}</option>)}
      </select></label>
      <label>{t[4]} <select value={duration} disabled={blocked} onChange={e => {reset(); setDuration(e.target.value)}}>
        <option value="one-second">1 s</option><option value="one-half-seconds">1.5 s</option><option value="two-seconds">2 s</option>
      </select></label>
      <Button disabled={blocked || !file || !prompt.trim() || !hostedKey.trim() || !token.trim()} onClick={() => void run()}>
        {quote ? t[6] + ' · ' + quote.uses + ' ' + t[7] : t[5]}
      </Button>
      {message && <Alert role="status" title={message} />}
    </Flex>
  </details>
}
