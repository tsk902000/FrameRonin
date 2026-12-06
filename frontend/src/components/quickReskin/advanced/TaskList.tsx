import { Button, Flex, Popconfirm, Tag, Typography } from 'antd'
import type { ProjectTask, ReskinProject } from '../../../lib/reskinProject'
import type { AdvancedCopy } from './advancedCopy'
import type { TaskState } from './useProjectJobs'

/** "Check again" presses before local checks end and only "Mark as failed" remains. */
const MAX_TASK_CHECKS = 3
const SHOWN_FAILURES = 8

export interface TaskListProps {
  copy: AdvancedCopy
  project: ReskinProject
  disabled: boolean
  taskState: (task: ProjectTask) => TaskState
  onCheck: (taskId: string) => void
  onMarkFailed: (taskId: string) => void
}

/** Open and failed generation tasks; unconfirmed ones (e.g. after a reload) can be re-checked or marked as failed. */
export default function TaskList({ copy, project, disabled, taskState, onCheck, onMarkFailed }: TaskListProps) {
  const open = project.tasks.filter(task => task.status === 'submitted')
  const failed = project.tasks.filter(task => task.status === 'failed').slice(-SHOWN_FAILURES)
  if (!open.length && !failed.length) return null
  return <Flex vertical gap={6} role="region" aria-label={copy.tasksTitle}>
    <Typography.Text strong>{copy.tasksTitle}</Typography.Text>
    {open.map(task => <OpenTask key={task.id} copy={copy} task={task} state={taskState(task)} disabled={disabled}
      onCheck={() => onCheck(task.id)} onMarkFailed={() => onMarkFailed(task.id)} />)}
    {failed.map(task => <Flex key={task.id} gap={8} wrap align="center">
      <Tag color="error">{copy.failed}</Tag><span>{task.title}</span>
      {task.error && <Typography.Text type="secondary">{task.error}</Typography.Text>}
    </Flex>)}
  </Flex>
}

interface OpenTaskProps {
  copy: AdvancedCopy
  task: ProjectTask
  state: TaskState
  disabled: boolean
  onCheck: () => void
  onMarkFailed: () => void
}

function OpenTask({ copy, task, state, disabled, onCheck, onMarkFailed }: OpenTaskProps) {
  if (state !== 'unconfirmed') {
    return <Flex gap={8} wrap align="center">
      <Tag color="processing">{copy.generating}</Tag><span>{task.title}</span>
      <Typography.Text type="secondary">{copy.running}</Typography.Text>
    </Flex>
  }
  const ended = task.checks >= MAX_TASK_CHECKS
  return <Flex gap={8} wrap align="center">
    <Tag color="warning">{copy.incomplete}</Tag><span>{task.title}</span>
    <Typography.Text type="secondary">{ended ? copy.checksEnded : copy.unconfirmed}</Typography.Text>
    {!ended && <Button size="small" disabled={disabled} onClick={onCheck}>{copy.checkAgain}</Button>}
    <Popconfirm title={copy.markFailedTitle} description={copy.markFailedBody} okText={copy.confirm} cancelText={copy.cancel} onConfirm={onMarkFailed}>
      <Button size="small" danger disabled={disabled}>{copy.markFailed}</Button>
    </Popconfirm>
  </Flex>
}
