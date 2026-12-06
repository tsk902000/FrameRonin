import { useEffect, useState } from 'react'
import { Alert, Button, Flex, Input, Popconfirm, Select, Typography } from 'antd'
import { projectBytes } from '../../../lib/reskinProject'
import { MAX_PROJECT_BYTES, storageEstimate } from '../../../lib/reskinProjectStore'
import { formatBytes, type AdvancedCopy } from './advancedCopy'
import { errorMessage } from './advancedErrors'
import type { ReskinProjectState } from './useReskinProject'

export interface ProjectBarProps {
  copy: AdvancedCopy
  state: ReskinProjectState
  disabled: boolean
}

type Naming = { mode: 'create' | 'rename'; name: string } | null

/** Create, rename, switch and delete local projects, with storage use for this browser and this project. */
export default function ProjectBar({ copy, state, disabled }: ProjectBarProps) {
  const { summaries, project } = state
  const [naming, setNaming] = useState<Naming>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)
  useEffect(() => {
    let current = true
    void storageEstimate().then(estimate => { if (current) setUsage(estimate) })
    return () => { current = false }
  }, [project?.updatedAt])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    try { await task(); setError(''); setNaming(null) }
    catch (cause) { setError(errorMessage(copy, cause)) }
    finally { setBusy(false) }
  }

  const submitName = () => naming && run(() => naming.mode === 'create'
    ? state.create(naming.name.trim() || copy.untitled) : state.rename(naming.name))
  const locked = disabled || busy
  return <Flex vertical gap={6}>
    <Flex gap={8} wrap align="center">
      <label>{copy.currentProject}{' '}
        <Select aria-label={copy.currentProject} style={{ minWidth: 220 }} value={project?.id} disabled={locked || !summaries.length}
          onChange={state.open}
          options={summaries.map(item => ({ value: item.id, label: `${item.name} · ${item.frames}` }))} /></label>
      <Button disabled={locked} onClick={() => setNaming({ mode: 'create', name: copy.untitled })}>{copy.newProject}</Button>
      <Button disabled={locked || !project} onClick={() => setNaming({ mode: 'rename', name: project?.name ?? '' })}>{copy.renameProject}</Button>
      <Popconfirm title={copy.deleteConfirm} okText={copy.confirm} cancelText={copy.cancel} disabled={locked || !project}
        onConfirm={() => run(state.remove)}>
        <Button danger disabled={locked || !project}>{copy.deleteProject}</Button>
      </Popconfirm>
    </Flex>
    {naming && <Flex gap={8} wrap align="center">
      <label>{copy.projectName}{' '}
        <Input aria-label={copy.projectName} maxLength={80} value={naming.name} style={{ width: 260 }}
          onChange={event => setNaming({ ...naming, name: event.target.value })} onPressEnter={() => void submitName()} /></label>
      <Button type="primary" disabled={locked} onClick={() => void submitName()}>{naming.mode === 'create' ? copy.createProject : copy.saveName}</Button>
      <Button disabled={busy} onClick={() => setNaming(null)}>{copy.cancel}</Button>
    </Flex>}
    <Typography.Text type="secondary">
      {copy.autosave}{usage && <> · {copy.usage(formatBytes(usage.usage), formatBytes(usage.quota))}</>}
      {project && <> · {copy.projectSize(formatBytes(projectBytes(project)), formatBytes(MAX_PROJECT_BYTES))}</>}
    </Typography.Text>
    {!summaries.length && !naming && <Typography.Text>{copy.noProjects}</Typography.Text>}
    {error && <Alert type="error" showIcon title={error} />}
    {state.error !== null && <StorageIssue copy={copy} error={state.error} onReload={state.reload} />}
  </Flex>
}

function StorageIssue({ copy, error, onReload }: { copy: AdvancedCopy; error: unknown; onReload: () => void }) {
  return <Alert type="warning" showIcon title={copy.storageIssue} description={errorMessage(copy, error)}
    action={<Button size="small" onClick={onReload}>{copy.reloadProject}</Button>} />
}
