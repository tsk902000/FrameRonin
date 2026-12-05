import { Alert, Progress, Space, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { BatchProgress } from '../../lib/workflowBatchPool'
import { fillWorkflowCopy, workflowUiCopy } from './workflowUiCopy'

export interface BatchFailure {
  name: string
  error: string
}

interface BatchStatusProps {
  progress: BatchProgress | null
  running: boolean
  failures: readonly BatchFailure[]
}

/** Parallel batch progress while running, then a success or partial-failure summary. */
export default function WorkflowBatchStatus({ progress, running, failures }: BatchStatusProps) {
  const { lang } = useLanguage()
  const copy = workflowUiCopy[lang]
  if (!progress) return null
  const ok = progress.completed - progress.failed
  return (
    <Space direction="vertical" size={4} style={{ width: '100%' }} data-testid="workflow-batch-status">
      <Progress percent={Math.round((progress.completed / Math.max(1, progress.total)) * 100)} size="small"
        status={running ? 'active' : progress.failed ? 'exception' : 'success'} />
      <Typography.Text type="secondary">{fillWorkflowCopy(copy.batchProgress, { ...progress })}</Typography.Text>
      {!running && (
        <Alert
          type={progress.failed ? 'warning' : 'success'}
          showIcon
          message={fillWorkflowCopy(progress.failed ? copy.batchPartial : copy.batchDone, { ok, failed: progress.failed })}
          description={failures.length ? (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {failures.map(item => <li key={item.name}>{fillWorkflowCopy(copy.failedItem, { name: item.name, error: item.error })}</li>)}
            </ul>
          ) : undefined}
        />
      )}
    </Space>
  )
}
