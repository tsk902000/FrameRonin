import { useEffect, useState } from 'react'
import { CloseOutlined, DownOutlined, UpOutlined } from '@ant-design/icons'
import { App, Button, Flex, Progress, Tag, Typography, theme } from 'antd'
import type { Lang } from '../i18n/locales'
import { useLanguage } from '../i18n/context'
import ContinueBattle from '../components/ContinueBattle'
import { PRO_TEMPLATE_ID } from '../lib/battleContinuation'
import { useImageStash } from '../stash/context'
import { useAgentImageJobs } from './context'
import JobWorkflow from './JobWorkflow'
import { isActive, isFinished, jobCounts, type ImageJob, type ImageJobStatus } from './jobs'
import type { ImageJobRunner } from './jobRunner'

const dockText = {
  title: ['生成进程', 'Generation jobs', '生成ジョブ'],
  dock: ['后台生图进程', 'Background image jobs', 'バックグラウンド生成ジョブ'],
  clear: ['清除已结束', 'Clear finished', '終了分を消去'],
  collapseDock: ['收起进程栏', 'Collapse job dock', 'ジョブ欄をたたむ'],
  expandDock: ['展开进程栏', 'Expand job dock', 'ジョブ欄を広げる'],
  collapse: ['收起', 'Collapse', 'たたむ'],
  expand: ['展开', 'Expand', '広げる'],
  close: ['关闭', 'Close', '閉じる'],
  cancel: ['取消', 'Cancel', 'キャンセル'],
  retry: ['重试', 'Retry', '再試行'],
  deliver: ['加入当前工具', 'Add to tool', 'ツールに追加'],
  delivered: ['已加入工具', 'Added to the tool', 'ツールに追加済み'],
  saveHistory: ['保存到模板记录', 'Save to template history', 'テンプレート履歴に保存'],
  savedHistory: ['已保存到模板生成记录', 'Saved to template history', 'テンプレート履歴に保存済み'],
  download: ['下载', 'Download', 'ダウンロード'],
  stash: ['暂存', 'Stash', 'ストック'],
  stashed: ['已加入暂存框', 'Added to the stash', 'ストックに追加しました'],
  copy: ['复制提示词', 'Copy prompt', 'プロンプトをコピー'],
  copied: ['已复制提示词', 'Prompt copied', 'プロンプトをコピーしました'],
  copyFailed: ['复制失败，请手动复制', 'Copy failed; select the prompt manually', 'コピーできませんでした'],
  result: ['生成结果', 'result', '生成結果'],
  elapsed: ['已用时', 'Elapsed', '経過'],
  busy: ['智能体忙碌，排队重试', 'Agent busy, retrying', 'エージェント使用中、再試行待ち'],
  parallel: ['并行上限', 'Parallel limit', '同時実行数'],
  queued: ['排队中', 'Queued', '待機中'],
  waiting: ['等待智能体', 'Waiting for agent', 'エージェント待ち'],
  running: ['生成中', 'Generating', '生成中'],
  done: ['完成', 'Done', '完了'],
  failed: ['失败', 'Failed', '失敗'],
  cancelled: ['已取消', 'Cancelled', 'キャンセル済み'],
} as const

type DockKey = keyof typeof dockText
const langIndex: Record<Lang, number> = { zh: 0, en: 1, ja: 2 }
const statusColor: Record<ImageJobStatus, string> = {
  queued: 'default', waiting: 'gold', running: 'processing', done: 'success', failed: 'error', cancelled: 'default',
}
const EXPECTED_RUN_SECONDS = 90

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

interface JobCardProps {
  job: ImageJob
  runner: ImageJobRunner
  now: number
  tr: (key: DockKey) => string
}

function JobProgress({ job, now, tr }: Omit<JobCardProps, 'runner'>) {
  const seconds = job.startedAt ? Math.max(0, Math.round(((job.finishedAt ?? now) - job.startedAt) / 1000)) : 0
  const percent = job.status === 'done' ? 100 : isActive(job) ? Math.min(95, Math.round(seconds / EXPECTED_RUN_SECONDS * 100)) : 0
  const status = job.status === 'failed' ? 'exception' : job.status === 'done' ? 'success' : isActive(job) ? 'active' : 'normal'
  return <>
    <Progress percent={percent} size="small" status={status} showInfo={false} aria-label={tr(job.status)} />
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      {job.provider} · {tr('elapsed')} {seconds}s{job.status === 'waiting' && ` · ${tr('busy')} (${job.busyRetries})`}
    </Typography.Text>
  </>
}

function JobResult({ job, runner, tr }: Omit<JobCardProps, 'now'>) {
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  if (!job.result) return null
  const { url, file } = job.result
  return <Flex vertical gap={6}>
    <img src={url} alt={`#${job.number} ${tr('result')}`} style={{ maxWidth: '100%', maxHeight: 140, objectFit: 'contain', imageRendering: 'pixelated' }} />
    <Flex gap={6} wrap>
      <Button size="small" href={url} download={file.name}>{tr('download')}</Button>
      <Button size="small" onClick={() => {
        addImage(URL.createObjectURL(file), file.name)
        void message.success(tr('stashed'))
      }}>{tr('stash')}</Button>
      {job.canDeliver && !job.delivered && <Button size="small" type="primary" onClick={() => void runner.deliver(job.id)}>
        {tr(job.templateId ? 'saveHistory' : 'deliver')}</Button>}
    </Flex>
    {job.delivered && <Typography.Text type="success">{tr(job.templateId ? 'savedHistory' : 'delivered')}</Typography.Text>}
  </Flex>
}

function JobCard({ job, runner, now, tr }: JobCardProps) {
  const { message } = App.useApp()
  const label = `#${job.number} ${job.title}`
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(job.prompt)
      void message.success(tr('copied'))
    } catch {
      void message.error(tr('copyFailed'))
    }
  }
  return <div role="group" aria-label={label} data-job-status={job.status}
    style={{ borderTop: '1px solid rgba(128,128,128,.25)', padding: '8px 0' }}>
    <Flex align="center" gap={6}>
      <Typography.Text strong ellipsis style={{ flex: 1, minWidth: 0 }}>{label}</Typography.Text>
      <Tag color={statusColor[job.status]}>{tr(job.status)}</Tag>
      <Button size="small" type="text" aria-label={`${tr(job.collapsed ? 'expand' : 'collapse')} #${job.number}`}
        icon={job.collapsed ? <DownOutlined /> : <UpOutlined />} onClick={() => runner.setCollapsed(job.id, !job.collapsed)} />
      <Button size="small" type="text" aria-label={`${tr(isFinished(job) ? 'close' : 'cancel')} #${job.number}`}
        icon={<CloseOutlined />} onClick={() => runner.remove(job.id)} />
    </Flex>
    {!job.collapsed && <Flex vertical gap={6}>
      <JobProgress job={job} now={now} tr={tr} />
      {job.detail && <Typography.Text type={job.status === 'failed' ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>{job.detail}</Typography.Text>}
      <JobResult job={job} runner={runner} tr={tr} />
      <JobWorkflow job={job} runner={runner} />
      {job.templateId === PRO_TEMPLATE_ID && job.result && <ContinueBattle sheet={job.result.file} size="small" />}
      <Flex gap={6} wrap>
        {(job.status === 'failed' || job.status === 'cancelled') && <Button size="small" onClick={() => runner.retry(job.id)}>{tr('retry')}</Button>}
        <Button size="small" type="link" onClick={() => void copyPrompt()}>{tr('copy')}</Button>
      </Flex>
    </Flex>}
  </div>
}

/** Floating dock listing background generations; rendered once by AgentImageProvider. */
export default function JobDock() {
  const { lang } = useLanguage()
  const { token } = theme.useToken()
  const { runner, jobs } = useAgentImageJobs()
  const [collapsed, setCollapsed] = useState(false)
  const counts = jobCounts(jobs)
  const now = useNow(counts.running + counts.waiting > 0)
  if (!jobs.length) return null
  const tr = (key: DockKey) => dockText[key][langIndex[lang]]
  const summary = (['running', 'waiting', 'queued', 'done', 'failed'] as const)
    .filter(status => counts[status] > 0).map(status => `${tr(status)} ${counts[status]}`).join(' · ')
  return <section className="global-api-job-dock" aria-label={tr('dock')} style={{
    position: 'fixed', right: 16, bottom: 16, zIndex: 990, width: 'min(340px, calc(100vw - 32px))',
    maxHeight: 'min(70vh, 640px)', overflowY: 'auto', padding: '10px 12px', borderRadius: token.borderRadiusLG,
    background: token.colorBgElevated, boxShadow: token.boxShadowSecondary, border: `1px solid ${token.colorBorderSecondary}`,
  }}>
    <Flex align="center" gap={6}>
      <Typography.Text strong style={{ flex: 1 }}>{tr('title')}</Typography.Text>
      <Button size="small" disabled={!jobs.some(isFinished)} onClick={() => runner.clearFinished()}>{tr('clear')}</Button>
      <Button size="small" type="text" aria-label={tr(collapsed ? 'expandDock' : 'collapseDock')}
        icon={collapsed ? <UpOutlined /> : <DownOutlined />} onClick={() => setCollapsed(value => !value)} />
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }} data-testid="job-dock-summary">
      {summary} · {tr('parallel')} {runner.concurrency}
    </Typography.Text>
    {!collapsed && jobs.map(job => <JobCard key={job.id} job={job} runner={runner} now={now} tr={tr} />)}
  </section>
}
