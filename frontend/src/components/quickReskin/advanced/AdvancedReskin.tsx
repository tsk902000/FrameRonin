import { useState } from 'react'
import { Alert, Button, Card, Flex, Typography } from 'antd'
import type { ReskinProject } from '../../../lib/reskinProject'
import { loadSheet } from '../../../lib/reskinProjectFrames'
import { addRuns, addTasks, countTaskCheck, extendRun, failTask, guardSource } from '../../../lib/reskinProjectOps'
import { continueRequests, designRequests, repairRequests, RequestError, sequenceRequests } from '../../../lib/reskinProjectRequests'
import { loadProject } from '../../../lib/reskinProjectStore'
import type { ReskinLang } from '../copy'
import { advancedCopy } from './advancedCopy'
import AgentConnection from './AgentConnection'
import CandidatesPanel from './CandidatesPanel'
import DesignPanel from './DesignPanel'
import ProjectBar from './ProjectBar'
import ResultPanel from './ResultPanel'
import SourcePanel from './SourcePanel'
import TaskList from './TaskList'
import { SubmitError, useProjectJobs } from './useProjectJobs'
import { useReskinProject } from './useReskinProject'

export interface AdvancedReskinProps {
  lang: ReskinLang
}

/** Fresh copy of the open project and its decoded source sheet, so requests use exactly what is stored. */
async function stored(id: string): Promise<{ project: ReskinProject; sheet: HTMLCanvasElement }> {
  const project = await loadProject(id)
  if (!project.source) throw new RequestError('noSource')
  return { project, sheet: await loadSheet(project.source.sheet) }
}

/** Quick Reskin 复杂版: browser-stored projects with design, full-sequence, candidate, repair and version steps. */
export default function AdvancedReskin({ lang }: AdvancedReskinProps) {
  const copy = advancedCopy[lang]
  const state = useReskinProject()
  const jobs = useProjectJobs()
  const [collapsed, setCollapsed] = useState(false)
  const [notice, setNotice] = useState('')
  const project = state.project

  function requireAgent(): void {
    if (!jobs.connected) throw new SubmitError('notConnected', copy.connectFirst)
  }

  async function generateDesign() {
    requireAgent()
    const { project: current, sheet } = await stored(project!.id)
    const specs = await designRequests(current, sheet)
    await jobs.submit(current.id, specs, next => addTasks(guardSource(next, current.source?.id), specs.map(spec => spec.task)))
  }

  async function generateSequence() {
    requireAgent()
    const { project: current, sheet } = await stored(project!.id)
    const { runs, specs, dedupeChecked } = await sequenceRequests(current, sheet)
    setNotice(dedupeChecked ? '' : copy.dedupeUnavailable)
    await jobs.submit(current.id, specs, next => addRuns(guardSource(next, current.source?.id), runs, specs.map(spec => spec.task)))
  }

  async function continueRun(runId: string) {
    requireAgent()
    const { project: current, sheet } = await stored(project!.id)
    const { chunks, specs } = await continueRequests(current, sheet, runId)
    await jobs.submit(current.id, specs, next => extendRun(guardSource(next, current.source?.id), runId, chunks, specs.map(spec => spec.task)))
  }

  async function repair(frames: number[], notes: string) {
    requireAgent()
    const { project: current, sheet } = await stored(project!.id)
    const { runs, specs } = await repairRequests(current, sheet, frames, notes)
    await jobs.submit(current.id, specs, next => addRuns(guardSource(next, current.source?.id), runs, specs.map(spec => spec.task)))
  }

  return <Flex vertical gap={16}>
    <Typography.Paragraph type="secondary" style={{ margin: 0 }}>{copy.intro}</Typography.Paragraph>
    <ProjectBar copy={copy} state={state} disabled={false} />
    {project && <>
      <AgentConnection copy={copy} disabled={false} />
      <Card size="small" title={copy.sourceTitle}
        extra={<Button size="small" onClick={() => setCollapsed(!collapsed)}>{collapsed ? copy.expand : copy.collapse}</Button>}>
        {!collapsed && <Flex vertical gap={16}>
          <SourcePanel key={project.id} copy={copy} project={project} disabled={false} update={state.update} />
          {project.source && <DesignPanel key={project.id} copy={copy} project={project} disabled={false} update={state.update} onGenerate={generateDesign} />}
        </Flex>}
      </Card>
      {project.source && <Card size="small">
        <CandidatesPanel copy={copy} lang={lang} project={project} disabled={false} update={state.update}
          onGenerate={generateSequence} onContinue={continueRun} />
        {notice && <Alert type="warning" showIcon title={notice} style={{ marginTop: 8 }} />}
      </Card>}
      <TaskList copy={copy} project={project} disabled={false} taskState={jobs.taskState}
        onCheck={taskId => { void state.update(current => countTaskCheck(current, taskId)).then(state.reload) }}
        onMarkFailed={taskId => { void state.update(current => failTask(current, taskId, copy.markedFailed)) }} />
      {project.source && <Card size="small">
        <ResultPanel key={project.id} copy={copy} project={project} disabled={false} update={state.update} onRepair={repair} />
      </Card>}
    </>}
  </Flex>
}
