import { App, Button, Flex, Typography } from 'antd'
import type { Lang } from '../i18n/locales'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'
import type { ImageJob, ImageJobResult } from './jobs'
import type { ImageJobRunner } from './jobRunner'

const TEXT = {
  running: ['生成完成，正在一键处理…', 'Generated; running one-click processing…', '生成完了、一括処理中…'],
  oneClick: ['一键处理：', 'One-click process: ', '一括処理：'],
  rerun: ['重新一键处理', 'Re-run processing', '再処理'],
  processed: ['处理结果', 'Processed', '処理結果'],
  failed: ['处理失败：', 'Processing failed: ', '処理に失敗しました：'],
  download: ['下载', 'Download', 'ダウンロード'],
  stash: ['暂存', 'Stash', 'ストック'],
  stashed: ['已加入暂存框', 'Added to the stash', 'ストックに追加しました'],
} as const

type WorkflowKey = keyof typeof TEXT
const INDEX: Record<Lang, number> = { zh: 0, en: 1, ja: 2 }

function ProcessedOutput({ output, tr }: { output: ImageJobResult; tr: (key: WorkflowKey) => string }) {
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  return <Flex vertical gap={4} align="start" data-job-output={output.file.name}>
    <img src={output.url} alt={`${tr('processed')}: ${output.file.name}`}
      style={{ maxWidth: '100%', maxHeight: 120, objectFit: 'contain', imageRendering: 'pixelated' }} />
    <Flex gap={6} wrap>
      <Button size="small" href={output.url} download={output.file.name}>{tr('download')}</Button>
      <Button size="small" onClick={() => {
        addImage(URL.createObjectURL(output.file), output.file.name)
        void message.success(tr('stashed'))
      }}>{tr('stash')}</Button>
    </Flex>
  </Flex>
}

/** A template job's one-click processing on its dock card: stage, outputs, errors and (re-)run. */
export default function JobWorkflow({ job, runner }: { job: ImageJob; runner: ImageJobRunner }) {
  const { lang } = useLanguage()
  const tr = (key: WorkflowKey) => TEXT[key][INDEX[lang]]
  const flow = job.workflow
  if (!flow || !job.result) return null
  const processing = flow.status === 'processing'
  return <Flex vertical gap={6} data-job-workflow={flow.status}>
    {processing && <Typography.Text type="secondary" role="status" style={{ fontSize: 12 }}>{tr('running')}</Typography.Text>}
    {flow.status === 'error' && <Typography.Text type="danger" role="alert" style={{ fontSize: 12 }}>{tr('failed')}{flow.error}</Typography.Text>}
    {flow.outputs.length > 0 && <>
      <Typography.Text strong style={{ fontSize: 12 }}>{tr('processed')}</Typography.Text>
      {flow.outputs.map(output => <ProcessedOutput key={output.url} output={output} tr={tr} />)}
    </>}
    {flow.warning && <Typography.Text type="warning" style={{ fontSize: 12 }}>{flow.warning}</Typography.Text>}
    <Button size="small" type={flow.status === 'done' ? 'default' : 'primary'} loading={processing} style={{ alignSelf: 'start' }}
      onClick={() => void runner.process(job.id)}>
      {flow.status === 'done' ? tr('rerun') : tr('oneClick') + flow.label}
    </Button>
  </Flex>
}
