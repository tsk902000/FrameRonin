import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { HostedPaidSequence } from './HostedPaidSequence'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'

type Kind = 'sequence' | 'max' | 'reskin' | 'npc2000' | 'directions' | 'starter'
/** Hosted task IDs: Starter claims use tg_… IDs, every other kind the shorter job IDs. */
const JOB_ID: Record<'starter' | 'other', RegExp> = { starter: /^tg_[A-Za-z0-9_-]{1,140}$/, other: /^[A-Za-z0-9_-]{1,100}$/ }
type SheetLayout = { columns: number; rows: number; frames: number; frameWidth?: number; frameHeight?: number; durationsMs?: number[] }
type Job = {
  id: string
  status: string
  queueAhead?: number
  template?: string
  /** Perfect Directions: 'complex' jobs recover a diagonal sheet and, once complete, the full grid. */
  mode?: string
  directory?: string
  files?: string[]
  receiptPending?: boolean
  layout?: SheetLayout
  layouts?: Record<string, SheetLayout>
}
type Props = {
  kind?: Kind
  /** Whether a recovered file can be opened; it gets the job (with that file's layout), the job type and the file name. */
  canOpen?: (job: Job, kind: Kind, filename: string) => boolean
  onOpenImage?: (file: File, job: Job, getFile: (name: string) => Promise<File>) => Promise<unknown>
  /** Label of the open button when the file opens somewhere other than the current editor. */
  openLabel?: string
}

const strings = {
  en: {
    title: 'Recover a hosted job',
    type: 'Job type',
    sequence: 'Free Sequence / Effects',
    max: 'One Image Max',
    reskin: 'Quick Reskin',
    npc2000: 'Full Action 2000',
    directions: 'Perfect Eight Directions',
    starter: 'Starter Character',
    unconfirmed: 'The hosted service has no record of this task yet. Check again later; recovering never generates or charges again.',
    jobId: 'Hosted job ID',
    hostedKey: 'SpriteBook recharge key',
    localToken: 'Local connection token',
    check: 'Check status',
    recover: 'Recover files',
    download: 'Download',
    open: 'Open in this editor',
    ahead: 'Jobs ahead',
    directory: 'Saved folder',
    purpose: 'The local backend sends your recharge key to api.geminironin.com to retrieve an existing job. Recovered files are saved on this computer.',
    requiresLocal: 'Open the local app on localhost to recover a hosted job.',
    retryReceipt: 'The files are saved. Recover again to retry the delivery receipt.',
  },
  zh: {
    title: '领取已有云端成果',
    type: '任务类型',
    sequence: '自由序列 / 特效',
    max: '一图 Max',
    reskin: '快速换皮',
    npc2000: '全动作 2000',
    directions: '完美八方向',
    starter: '入门角色',
    unconfirmed: '云端暂未查到这次任务，请稍后再查。领取不会重新生图或扣费。',
    jobId: '云端任务 ID',
    hostedKey: 'SpriteBook 代充 Key',
    localToken: '本地连接令牌',
    check: '查询状态',
    recover: '领取文件',
    download: '下载',
    open: '在此编辑器打开',
    ahead: '前方排队',
    directory: '保存目录',
    purpose: '本地后端将代充 Key 发送至 api.geminironin.com 以提取已有任务。领取的文件保存在本机。',
    requiresLocal: '请在 localhost 打开本地应用以领取云端成果。',
    retryReceipt: '文件已保存。再次领取可重试签收。',
  },
  ja: {
    title: 'クラウドの成果を受け取る',
    type: 'ジョブの種類',
    sequence: '自由シーケンス / エフェクト',
    max: '一枚 Max',
    reskin: '簡易リスキン',
    npc2000: '全アクション 2000',
    directions: 'パーフェクト8方向',
    starter: 'キャラクター入門',
    unconfirmed: 'クラウド側でまだこのタスクを確認できません。後でもう一度確認してください。受け取りで再生成や課金は発生しません。',
    jobId: 'クラウドのジョブ ID',
    hostedKey: 'SpriteBook チャージキー',
    localToken: 'ローカル接続トークン',
    check: '状態を確認',
    recover: 'ファイルを取得',
    download: 'ダウンロード',
    open: 'このエディターで開く',
    ahead: '待ち件数',
    directory: '保存先',
    purpose: '既存ジョブを取得するため、ローカルサーバーがチャージキーを api.geminironin.com に送信します。取得したファイルはこの端末に保存されます。',
    requiresLocal: 'クラウドの成果を取得するには localhost でアプリを開いてください。',
    retryReceipt: 'ファイルを保存しました。受領通知は再取得で再試行できます。',
  },
}
const kinds: Kind[] = ['sequence', 'max', 'reskin', 'npc2000', 'directions', 'starter']

function fileJob(job: Job, filename: string): Job {
  return job.layouts ? { ...job, layout: job.layouts[filename] } : job
}

export function HostedJobRecovery(props: Props) {
  const { lang } = useLanguage()
  const [open, setOpen] = useState(false)
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{strings[lang].title}</summary>
    {open && <RecoveryForm {...props} />}
  </details>
}

function RecoveryForm({ kind: fixedKind, canOpen, onOpenImage, openLabel }: Props) {
  const { lang } = useLanguage()
  const labels = strings[lang]
  const { connection } = useAgentImageSession()
  const [kind, setKind] = useState<Kind>(fixedKind ?? 'sequence')
  const [id, setId] = useState('')
  const [key, setKey] = useState('')
  const [token, setToken] = useState(connection.token)
  const [retained, setRetained] = useState(false)
  const [paidBusy, setPaidBusy] = useState(false)
  const [accountVersion, setAccountVersion] = useState(0)
  const [job, setJob] = useState<Job>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  const native = ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)
  const base = '/api/studio/hosted-results/' + kind + '/' + encodeURIComponent(id.trim())
  const ready = native && /^[!-~]{1,4096}$/.test(key.trim()) && !!token.trim() && key.trim() !== token.trim() && JOB_ID[kind === 'starter' ? 'starter' : 'other'].test(id.trim())
  async function request(action: 'check' | 'recover' | 'download' | 'open', filename?: string) {
    if (!ready || active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      async function fetchResult(path: string, method = 'GET') {
        const query = retained && !filename ? '?retained=true' : ''
        const response = await fetch(base + path + query, {
          method, signal: controller.signal, redirect: 'error', cache: 'no-store', credentials: 'omit',
          headers: { 'X-SpriteBook-Hosted-Key': key.trim(), 'X-SpriteBook-Image-Agent-Token': token.trim() },
        })
        if (!response.ok) {
          const detail = await response.json().catch(() => null)
          throw Error(typeof detail?.detail === 'string' ? detail.detail : 'HTTP ' + response.status)
        }
        return response
      }
      if (!filename) {
        const response = action === 'recover' ? await fetchResult('/recover', 'POST') : await fetchResult('')
        const result: Job = await response.json()
        if (result.id !== id.trim() || !result.status) throw Error('Unexpected job response')
        setJob(previous => action === 'recover' || !previous?.files?.length
          ? result : { ...previous, ...result, queueAhead: result.queueAhead })
      } else {
        async function getFile(name: string) {
          if (!job?.files?.includes(name)) throw Error('Unknown result file')
          const blob = await (await fetchResult('/download/' + encodeURIComponent(name))).blob()
          return new File([blob], name, { type: blob.type })
        }
        const file = await getFile(filename)
        if (action === 'open' && onOpenImage && job) {
          await onOpenImage(file, fileJob(job, filename), getFile)
        } else {
          const a = document.createElement('a')
          const url = URL.createObjectURL(file)
          a.href = url
          a.download = filename
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  function reset() { setRetained(false); setJob(undefined); setError('') }
  if (!native) return <p>{labels.requiresLocal}</p>
  return <Flex vertical gap={8}>
    <p>{labels.purpose}</p>
    {!fixedKind && <label>{labels.type} <select value={kind} disabled={busy || paidBusy} onChange={event => { reset(); setKind(event.target.value as Kind) }}>
      {kinds.map(item => <option key={item} value={item}>{labels[item]}</option>)}
    </select></label>}
    <label>{labels.jobId} <input value={id} maxLength={kind === 'starter' ? 143 : 100} disabled={busy || paidBusy} onChange={e => { reset(); setId(e.target.value) }} /></label>
    <label>{labels.hostedKey} <input type="password" maxLength={4096} autoComplete="off" value={key} disabled={busy || paidBusy} onChange={e => { reset(); setAccountVersion(v => v + 1); setKey(e.target.value) }} /></label>
    <label>{labels.localToken} <input type="password" maxLength={4096} autoComplete="off" value={token} disabled={busy || paidBusy} onChange={e => { reset(); setAccountVersion(v => v + 1); setToken(e.target.value) }} /></label>
    <Flex gap={8} wrap="wrap">
      <Button disabled={!ready || busy || paidBusy} onClick={() => void request('check')}>{labels.check}</Button>
      <Button disabled={!ready || busy || paidBusy} onClick={() => void request('recover')}>{labels.recover}</Button>
    </Flex>
    {kind === 'sequence' && <HostedPaidSequence key={accountVersion} recoveryBusy={busy} onBusyChange={setPaidBusy} hostedKey={key} token={token} onSubmit={(submitted, fromHistory) => { reset(); setRetained(!!fromHistory); setId(submitted) }} />}
    {error && <Alert type="error" title={error} role="alert" />}
    {job && <div role="status">
      <div>{job.id} · {job.status}{job.queueAhead != null && ` · ${labels.ahead} ${job.queueAhead}`}</div>
      {job.directory && <div>{labels.directory} <code>{job.directory}</code></div>}
      {job.receiptPending && <p>{labels.retryReceipt}</p>}
      {job.status === 'unconfirmed' && <p>{labels.unconfirmed}</p>}
      {job.files?.map(file => <Flex gap={8} key={file} align="center" wrap="wrap">
        <span>{file}</span>
        <Button size="small" disabled={busy || paidBusy} onClick={() => void request('download', file)}>{labels.download}</Button>
        {onOpenImage && (!canOpen || canOpen(fileJob(job, file), kind, file)) && /\.(png|jpg|jpeg)$/i.test(file) && <Button size="small" disabled={busy || paidBusy} onClick={() => void request('open', file)}>{openLabel ?? labels.open}</Button>}
      </Flex>)}
    </div>}
  </Flex>
}
