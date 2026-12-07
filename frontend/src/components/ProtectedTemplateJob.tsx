import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageSession } from '../agentImage/context'
import { protectedAccounts, protectedReference, protectedResult } from '../lib/protectedTemplate'
import type { TemplateSettings } from '../lib/templateSettings'

type Props = {
  id: string; settings: TemplateSettings; role?: File; disabled: boolean
  onImage: (file: File) => void; onBusy: (value: boolean) => void
}

const strings = {
  en: ['Publisher template', 'Account mode', 'Publisher API key', 'Local token for publisher requests', 'Prepare one hosted image',
    'The publisher gives no price quote or spending cap for this request. Approving sends one paid image request.',
    'Approve one image at unknown cost', 'Task ID', 'Check existing task', 'Pending', 'Publisher rejected the job.',
    'Submission outcome unknown. Check the existing job before another submission.', 'Could not retrieve the image.', 'Open publisher image', 'Prepared description', 'Clear request', 'Completed'],
  zh: ['官方模板', '账户模式', '官方 API Key', '官方请求的本地连接令牌', '准备一张云端图片', '此请求没有官方报价或消费上限。确认后将提交一次付费生图。', '接受未知费用并生成一张', '任务 ID', '查询已有任务', '处理中', '官方任务失败。', '提交结果未知。请先查询已有任务。', '无法获取图片。', '打开官方图片', '已准备的描述', '清除本次请求', '已完成'],
  ja: ['公式テンプレート', 'アカウントモード', '公式 API キー', '公式リクエスト用ローカルトークン', 'クラウド画像を1枚準備', '公式サービスは料金見積もり・上限を提供していません。承認すると有料生成を1回実行します。', '料金未確定で1枚を承認', 'タスク ID', '既存タスクを確認', '処理中', '公式タスクが失敗しました。', '送信結果不明。再送前に既存タスクを確認してください。', '画像を取得できませんでした。', '公式画像を開く', '準備した説明', 'リクエストをクリア', '完了'],
}

const isLoopback = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

export default function ProtectedTemplateJob(props: Props) {
  const { lang } = useLanguage()
  if (!isLoopback()) return <details><summary>{strings[lang][0]}</summary>
    <p>{{ en: 'Open the local SpriteBook app to use publisher credentials.', zh: '请打开本机 SpriteBook 应用以使用官方密钥。', ja: '公式キーを使用するにはローカルの SpriteBook を開いてください。' }[lang]}</p>
  </details>
  return <LocalProtectedTemplateJob {...props} />
}

function LocalProtectedTemplateJob({ id, settings, role, disabled, onImage, onBusy }: Props) {
  const { lang } = useLanguage()
  const t = strings[lang]
  const { connection } = useAgentImageSession()
  const accounts = protectedAccounts[id]
  const [account, setAccount] = useState(accounts[0])
  const [key, setKey] = useState('')
  const [token, setToken] = useState(connection.token)
  const [prepared, setReview] = useState<{ ticket: string; description: string; settings: TemplateSettings; role?: File }>()
  const review = prepared?.settings === settings && prepared.role === role ? prepared : undefined
  const [job, setJob] = useState('')
  const [resultUrl, setResultUrl] = useState('')
  const [message, setMessage] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [poll, setPoll] = useState(false)
  const active = useRef<AbortController | null>(null)
  const deliver = useRef(onImage)
  useEffect(() => () => { active.current?.abort() }, [])
  const credentials = !!key.trim() && !!token.trim() && key.trim() !== token.trim()
  function clear() {
    setReview(undefined); setJob(''); setResultUrl(''); setMessage(''); setAttempted(false); setPoll(false)
  }
  async function run(action: 'prepare' | 'submit' | 'status') {
    if (!isLoopback() || active.current || !credentials) return
    const controller = new AbortController()
    active.current = controller
    setPoll(false); setBusy(true); onBusy(true); setMessage('')
    const signal = controller.signal
    const headers = { 'Content-Type': 'application/json', 'X-SpriteBook-Hosted-Key': key.trim(), 'X-SpriteBook-Image-Agent-Token': token.trim() }
    async function call(path: string, body?: object) {
      const response = await fetch('/api/studio/protected-templates/' + path, {
        method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
        signal, cache: 'no-store', redirect: 'error', credentials: 'omit',
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      return response.json()
    }
    try {
      if (action === 'prepare') {
        clear()
        const response = await call('prepare', { template: id, account, description: settings.description,
          style: settings.style, background: settings.background, aspect: settings.aspectRatio,
          size: settings.resolution, items: settings.hasItems, role: role ? await protectedReference(role) : '' })
        if (typeof response.ticket !== 'string' || response.count !== 1 || response.price !== null) throw Error('Invalid preparation')
        deliver.current = onImage
        setReview({ ticket: response.ticket, description: settings.description, settings, role })
      } else {
        if (action === 'submit') { setReview(undefined); setAttempted(true) }
        const response = action === 'submit'
          ? await call('submit', { ticket: review?.ticket, acceptUnknownCharge: true })
          : await call('jobs/' + encodeURIComponent(job.trim()))
        if (typeof response.id === 'string') setJob(response.id)
        if (response.status === 'pending') { setMessage(t[9]); setPoll(true) }
        else if (response.status === 'failed') setMessage(t[10])
        else if (response.status === 'completed' && typeof response.source === 'string') {
          if (response.source.startsWith('https://')) setResultUrl(response.source)
          let file: File
          try { file = await protectedResult(response.source, signal) } catch { setMessage(t[12]); return }
          if (signal.aborted) return
          deliver.current(file)
          setMessage(t[16])
        } else throw Error('Invalid task response')
      }
    } catch (error) {
      if (!signal.aborted) setMessage(action === 'submit' ? t[11] : error instanceof Error ? error.message : t[12])
    } finally {
      active.current = null
      if (!signal.aborted) { setBusy(false); onBusy(false) }
    }
  }
  const checkPending = useEffectEvent(() => { void run('status') })
  useEffect(() => {
    if (!poll || busy || disabled) return
    const timer = window.setTimeout(checkPending, 5000)
    return () => window.clearTimeout(timer)
  }, [poll, busy, disabled])
  return <details><summary>{t[0]}</summary><Flex vertical gap={6}>
    <label>{t[1]} <select aria-label={t[1]} value={account} disabled={busy} onChange={e => { clear(); setAccount(e.target.value) }}>
      {accounts.map(mode => <option key={mode}>{mode}</option>)}</select></label>
    <span>{{ en: 'Publisher key destination', zh: '官方密钥发送目标', ja: '公式キーの送信先' }[lang]} · https://api.geminironin.com</span>
    <label>{t[2]} <input type="password" autoComplete="off" value={key} disabled={busy} onChange={e => { clear(); setKey(e.target.value) }} /></label>
    <label>{t[3]} <input type="password" autoComplete="off" value={token} disabled={busy} onChange={e => { clear(); setToken(e.target.value) }} /></label>
    {!review && !attempted && <Button disabled={disabled || busy || !credentials || !settings.description.trim()} onClick={() => void run('prepare')}>{t[4]}</Button>}
    {review && <><span>{t[14]} · {review.description}</span><span>{t[5]}</span>
      <Button disabled={busy || disabled} onClick={() => void run('submit')}>{t[6]}</Button></>}
    <label>{t[7]} <input value={job} disabled={busy} onChange={e => { setJob(e.target.value); setPoll(false); setResultUrl(''); setReview(undefined); setMessage(''); deliver.current = onImage }} /></label>
    <Button disabled={busy || disabled || !credentials || !/^[\w-]{1,128}$/.test(job.trim()) || message === t[16]} onClick={() => void run('status')}>{t[8]}</Button>
    {(review || attempted) && <Button disabled={busy} onClick={clear}>{t[15]}</Button>}
    {message && <span role="status">{message}</span>}
    {resultUrl && <a href={resultUrl} target="_blank" rel="noreferrer">{t[13]} · {new URL(resultUrl).hostname}</a>}
  </Flex></details>
}
