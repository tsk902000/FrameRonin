import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { canConnect, referenceData, studioRequest, useStudioCredentials, type Region } from '../lib/modelStudio'
import { StudioConnection } from './ModelStudioConnection'

type Status = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED' | 'UNKNOWN'
interface Job {
  id: string
  status: Status
  code?: string
  region: Region
  workspace: string
  created: number
  model: string
}
const storeKey = 'frameronin.wan.jobs.v1'
const states = ['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELED', 'UNKNOWN']
function readJobs(): Job[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey) || '[]')
    return Array.isArray(raw)
      ? raw.filter(
          (j) =>
            j &&
            typeof j.id === 'string' &&
            /^[\w-]{1,128}$/.test(j.id) &&
            states.includes(j.status) &&
            ['ap-southeast-1', 'cn-beijing'].includes(j.region) &&
            typeof j.workspace === 'string' &&
            typeof j.model === 'string' &&
            Number.isFinite(j.created),
        )
      : []
  } catch {
    return []
  }
}
export default function WanVideoStudio({
  onBack,
  onUseVideo,
}: {
  onBack: () => void
  onUseVideo?: (file: File) => void
}) {
  const { t, lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [credentials, setCredentials] = useStudioCredentials()
  const [prompt, setPrompt] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [resolution, setResolution] = useState('720P')
  const [duration, setDuration] = useState(5)
  const [jobs, setJobs] = useState<Job[]>(readJobs)
  const [active, setActive] = useState('')
  const [taskInput, setTaskInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [video, setVideo] = useState<{ file: File; id: string; url: string }>()
  const [volatile, setVolatile] = useState(false)
  const mounted = useRef(true)
  const controller = useRef<AbortController | null>(null)
  const jobsRef = useRef(jobs)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])
  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url)
    },
    [video],
  )
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== storeKey) return
      const records = readJobs()
      jobsRef.current = records
      setJobs(records)
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  async function storeJob(job: Job) {
    const merge = (records: Job[]) => {
      const matches = (r: Job) => r.id === job.id && r.region === job.region && r.workspace === job.workspace
      const old = records.find(matches)
      const stale = old && !['PENDING', 'RUNNING'].includes(old.status) && ['PENDING', 'RUNNING'].includes(job.status)
      return [stale ? old : job, ...records.filter((r) => !matches(r))]
    }
    let next = merge(jobsRef.current)
    try {
      await navigator.locks.request(storeKey, () => {
        next = merge(readJobs())
        localStorage.setItem(storeKey, JSON.stringify(next))
      })
      setVolatile(false)
    } catch {
      setVolatile(true)
    }
    jobsRef.current = next
    setJobs(next)
  }
  const selected = jobs.find((j) => j.id === active)
  const valid = canConnect(credentials, true)
  const sameRegion =
    !!selected && selected.region === credentials.region && selected.workspace === credentials.workspace
  const working = selected?.status === 'PENDING' || selected?.status === 'RUNNING'
  const [poll, setPoll] = useState(false)
  const [pollStep, setPollStep] = useState(0)
  const { token, apiKey, region, workspace } = credentials
  useEffect(() => {
    if (!poll || !selected || !working || !sameRegion || !valid || busy) return
    const abort = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await studioRequest(
          'video/' + selected.id + '/status',
          { token, apiKey, region, workspace },
          { region, workspace },
          true,
          abort.signal,
        )
        const update = await response.json()
        if (abort.signal.aborted) return
        if (update.id !== selected.id || !states.includes(update.status)) throw Error('Invalid status response')
        await storeJob({ ...selected, status: update.status, code: update.code })
        setPollStep((n) => n + 1)
      } catch (e) {
        if (!abort.signal.aborted) {
          setError(String(e))
          setPoll(false)
        }
      }
    }, 15000)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [poll, selected, working, sameRegion, valid, busy, token, apiKey, region, workspace, pollStep])
  async function action(work: (signal: AbortSignal) => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    const abort = new AbortController()
    controller.current = abort
    try {
      await work(abort.signal)
    } catch (e) {
      if (!abort.signal.aborted) setError(String(e))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  function reference(label: string, value: string, setValue: (v: string) => void) {
    return (
      <Flex align="center" gap={8}>
        <label>
          {label}{' '}
          <input
            disabled={busy}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void action(async () => setValue(await referenceData(f, true)))
              e.target.value = ''
            }}
          />
        </label>
        {value && (
          <>
            <img alt={label} src={value} style={{ maxWidth: 64, maxHeight: 64 }} />
            <Button disabled={busy} aria-label={l('Remove', '移除', '削除') + ' ' + label} onClick={() => setValue('')}>
              ×
            </Button>
          </>
        )}
      </Flex>
    )
  }
  const model = first ? 'wan2.7-i2v' : region === 'cn-beijing' ? 'wanx2.1-t2v-plus' : 'wan2.1-t2v-plus'
  async function submit(signal: AbortSignal) {
    const response = await studioRequest(
      'video',
      credentials,
      {
        prompt: prompt.trim(),
        first,
        last,
        workspace,
        region,
        duration: first ? duration : 5,
        resolution: first ? resolution : '720P',
      },
      true,
      signal,
    )
    const job = await response.json()
    if (typeof job.id !== 'string' || !/^[\w-]{1,128}$/.test(job.id) || !states.includes(job.status))
      throw Error('Invalid job response')
    await storeJob({
      id: job.id,
      status: job.status,
      code: job.code,
      region,
      workspace,
      created: Date.now(),
      model: typeof job.model === 'string' ? job.model : model,
    })
    setActive(job.id)
    setVideo(undefined)
    setPoll(true)
  }
  async function resume(signal: AbortSignal) {
    const id = taskInput.trim()
    const response = await studioRequest('video/' + id + '/status', credentials, { region, workspace }, true, signal)
    const update = await response.json()
    if (update.id !== id || !states.includes(update.status)) throw Error('Invalid status response')
    const existing = jobsRef.current.find((j) => j.id === id && j.region === region && j.workspace === workspace)
    await storeJob({
      ...existing,
      id,
      region,
      workspace,
      created: existing?.created ?? Date.now(),
      model: existing?.model ?? 'Wan',
      status: update.status,
      code: update.code,
    })
    setActive(id)
    setPoll(update.status === 'PENDING' || update.status === 'RUNNING')
    setTaskInput('')
    setVideo(undefined)
  }
  async function refresh(signal: AbortSignal) {
    if (!selected || !sameRegion) return
    const response = await studioRequest(
      'video/' + selected.id + '/status',
      credentials,
      { region, workspace },
      true,
      signal,
    )
    const update = await response.json()
    if (update.id !== selected.id || !states.includes(update.status)) throw Error('Invalid status response')
    await storeJob({ ...selected, status: update.status, code: update.code })
    setPoll(update.status === 'PENDING' || update.status === 'RUNNING')
  }
  async function loadResult(signal: AbortSignal) {
    if (!selected || !sameRegion) return
    const response = await studioRequest(
      'video/' + selected.id + '/download',
      credentials,
      { region, workspace },
      true,
      signal,
    )
    if (!response.headers.get('content-type')?.startsWith('video/mp4')) throw Error('Expected MP4.')
    const file = new File([await response.blob()], 'wan-' + selected.id + '.mp4', { type: 'video/mp4' })
    setVideo({ file, url: URL.createObjectURL(file), id: selected.id })
  }
  return (
    <Card>
      <Button onClick={onBack} disabled={busy}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4}>{l('Video Generation', '视频生成', '動画生成')}</Typography.Title>
      <Flex vertical gap={12}>
        <StudioConnection value={credentials} change={setCredentials} cloud disabled={busy} />
        <Input.TextArea
          rows={3}
          maxLength={1500}
          disabled={busy}
          aria-label={l('Video prompt', '视频提示词', '動画プロンプト')}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        {reference(l('First frame', '首帧', '開始フレーム'), first, setFirst)}
        {reference(l('Last frame (optional)', '尾帧（可选）', '終了フレーム（任意）'), last, setLast)}
        <Typography.Text type="secondary">
          {l(
            'Reference images are sent with white behind transparent pixels.',
            '参考图的透明区域将填充白色后发送。',
            '参照画像の透明部分は白色で送信されます。',
          )}
        </Typography.Text>
        <Flex align="center" wrap="wrap" gap={8}>
          <span>{model}</span>
          <label>
            {l('Duration (s)', '时长（秒）', '長さ（秒）')}{' '}
            <InputNumber
              min={2}
              max={15}
              precision={0}
              disabled={!first || busy}
              value={first ? duration : 5}
              onChange={(v) => {
                if (v !== null && v >= 2 && v <= 15) setDuration(v)
              }}
            />
          </label>
          <select
            aria-label={l('Resolution', '分辨率', '解像度')}
            value={first ? resolution : '720P'}
            disabled={!first || busy}
            onChange={(e) => setResolution(e.target.value)}
          >
            <option>720P</option>
            <option>1080P</option>
          </select>
          <Button
            type="primary"
            loading={busy}
            disabled={!valid || !prompt.trim() || (!!last && !first) || busy}
            onClick={() => void action(submit)}
          >
            {l('Submit billable Wan job', '提交阿里云计费任务', 'Wan の課金ジョブを送信')}
          </Button>
        </Flex>
        <a href="https://www.alibabacloud.com/help/en/model-studio/model-pricing" target="_blank" rel="noreferrer">
          {l('Alibaba Model Studio pricing', '阿里云百炼定价', 'Alibaba Model Studio の料金')}
        </a>
        <Flex gap={8} align="center" wrap="wrap">
          <label>
            {l('Task ID from this workspace', '当前业务空间的任务 ID', 'このワークスペースのタスク ID')}{' '}
            <Input value={taskInput} disabled={busy} maxLength={128} onChange={(e) => setTaskInput(e.target.value)} />
          </label>
          <Button
            disabled={busy || !valid || !/^[\w-]{1,128}$/.test(taskInput.trim())}
            onClick={() => void action(resume)}
          >
            {l('Resume by task ID', '按任务 ID 恢复', 'タスク ID から再開')}
          </Button>
        </Flex>
        {jobs.length > 0 && (
          <Flex vertical gap={8}>
            <label>
              {l('Local job history', '本机任务记录', 'ローカルジョブ履歴')}{' '}
              <select
                disabled={busy}
                value={active}
                onChange={(e) => {
                  const saved = jobs.find((j) => j.id === e.target.value)
                  if (saved && (region !== saved.region || workspace !== saved.workspace))
                    setCredentials({ ...credentials, region: saved.region, workspace: saved.workspace, apiKey: '' })
                  setActive(e.target.value)
                  setPoll(false)
                  setVideo(undefined)
                  setError('')
                }}
              >
                <option value="">—</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {new Date(j.created).toLocaleString()} · {j.model} · {j.status} · {j.id}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <>
                <span>
                  {selected.status} {selected.code} · {selected.region} {selected.workspace}
                </span>
                {!sameRegion && (
                  <Alert
                    type="info"
                    title={l(
                      'Select the workspace and region that created this task.',
                      '请切换到创建任务的地域和业务空间。',
                      'ジョブを作成したリージョンとワークスペースを選択してください。',
                    )}
                  />
                )}
                <Flex gap={8}>
                  <Button disabled={!valid || !sameRegion || busy} onClick={() => void action(refresh)}>
                    {l('Refresh status', '查询状态', '状態を更新')}
                  </Button>
                  {poll && working && (
                    <Button onClick={() => setPoll(false)}>
                      {l('Pause polling', '暂停轮询', '状態確認を一時停止')}
                    </Button>
                  )}
                  {selected.status === 'SUCCEEDED' && (
                    <Button disabled={!valid || !sameRegion || busy} onClick={() => void action(loadResult)}>
                      {l('Fetch video result', '获取视频结果', '動画を取得')}
                    </Button>
                  )}
                </Flex>
              </>
            )}
          </Flex>
        )}
        {video && video.id === active && (
          <>
            <video controls src={video.url} style={{ maxWidth: '100%', maxHeight: 360 }} />
            <Flex gap={8}>
              <a href={video.url} download={video.file.name}>
                {l('Download MP4', '下载 MP4', 'MP4 を保存')}
              </a>
              {onUseVideo && (
                <Button onClick={() => onUseVideo(video.file)}>
                  {l('Open in Video to Frames', '转到视频拆帧', '動画をフレームに変換')}
                </Button>
              )}
            </Flex>
          </>
        )}
        {volatile && (
          <Alert
            type="warning"
            title={l(
              'The browser could not save this job. Copy the task ID before leaving.',
              '浏览器存储空间不足。离开前请复制任务 ID。',
              '保存できません。閉じる前にタスク ID をコピーしてください。',
            )}
          />
        )}
        {error && <Alert type="error" title={error} />}
      </Flex>
    </Card>
  )
}
