import { useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

type Job = { id: string; status: string }
type Props = { hostedKey: string; token: string; onSelect: (id: string) => void; disabled: boolean }
const copy = {
  en: ['Check credit balance (verification may cost 1 credit)', 'Load hosted paid tasks', 'Credits remaining', 'No hosted paid tasks.', 'Recharge guide', 'For Seedream 5.5, open the image generator, select Browser API and choose HiAi Seedream 5.5.'],
  zh: ['查询余额（验证可能消耗 1 点）', '查询云端付费任务', '剩余额度', '没有云端付费任务。', '代充指南', '使用 Seedream 5.5 时，在生图窗口选择浏览器 API，再选 HiAi Seedream 5.5。'],
  ja: ['残高を確認（認証で1クレジット消費する場合があります）', 'クラウドの有料タスクを取得', '残高', 'クラウドに有料タスクがありません。', 'チャージガイド', 'Seedream 5.5 は画像生成画面でブラウザー API → HiAi Seedream 5.5 を選択してください。'],
}

export function HostedAccount({ hostedKey, token, onSelect, disabled }: Props) {
  const { lang } = useLanguage()
  const t = copy[lang]
  const [jobs, setJobs] = useState<Job[]>()
  const [credits, setCredits] = useState<number>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load(kind: 'balance' | 'history') {
    setBusy(true)
    setError('')
    try {
      const url = kind === 'balance' ? '/account/balance' : '/sequence/history'
      const response = await fetch('/api/studio/hosted-paid' + url, {
        method: kind === 'balance' ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
        headers: {'X-FrameRonin-Hosted-Key': hostedKey.trim(), 'X-FrameRonin-Image-Agent-Token': token.trim()},
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      const data = await response.json()
      if (kind === 'balance') setCredits(data.credits)
      else setJobs(data.jobs)
    } catch (cause) {
      setError(String(cause))
    } finally { setBusy(false) }
  }
  const blocked = disabled || busy || !hostedKey.trim() || !token.trim()
  return <Flex vertical gap={6}>
    <p>{t[5]}</p>
    <a href="https://frameronin.com/tut" target="_blank" rel="noreferrer">{t[4]}</a>
    <Flex gap={6} wrap="wrap">
      <Button disabled={blocked} onClick={() => void load('balance')}>{t[0]}</Button>
      <Button disabled={blocked} onClick={() => void load('history')}>{t[1]}</Button>
    </Flex>
    {credits != null && <span role="status">{t[2]} · {credits}</span>}
    {jobs && (jobs.length ? <Flex gap={6} wrap="wrap">{jobs.map(job =>
      <Button key={job.id} disabled={blocked} onClick={() => onSelect(job.id)}>{job.id} · {job.status}</Button>)}</Flex> : <span role="status">{t[3]}</span>)}
    {error && <Alert role="alert" type="error" title={error} />}
  </Flex>
}
