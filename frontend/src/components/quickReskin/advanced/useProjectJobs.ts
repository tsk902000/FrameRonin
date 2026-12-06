/** Sends advanced reskin requests to the app's background job queue, recording each task before it is submitted. */
import { useCallback } from 'react'
import { useAgentImageJobs, useAgentImageSession } from '../../../agentImage/context'
import type { ImageJob, ImageJobRequest } from '../../../agentImage/jobs'
import type { ProjectTask, ReskinProject } from '../../../lib/reskinProject'
import { ProjectOpError, setTaskJobs } from '../../../lib/reskinProjectOps'
import type { AgentRequestSpec } from '../../../lib/reskinProjectRequests'
import { deliverTaskImage, reportTaskFailure } from '../../../lib/reskinProjectSink'
import { updateProject } from '../../../lib/reskinProjectStore'

const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]']
const OWNER = 'quick-reskin-advanced'

export function isLocalHost(): boolean {
  return LOCAL_HOSTS.includes(window.location.hostname)
}

/** Why a submission did not reach the queue; `kind` maps to a message in the UI. */
export class SubmitError extends Error {
  readonly kind: 'notConnected' | 'record'
  constructor(kind: SubmitError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

export type TaskState = 'running' | 'unconfirmed' | 'done' | 'failed'

export interface ProjectJobs {
  connected: boolean
  /** Save the tasks (and runs) with `record`, then queue one job per spec and remember the job ids. */
  submit: (projectId: string, specs: readonly AgentRequestSpec[], record: (project: ReskinProject) => ReskinProject) => Promise<void>
  taskState: (task: ProjectTask) => TaskState
}

export function useProjectJobs(): ProjectJobs {
  const { runner, jobs } = useAgentImageJobs()
  const { provider, connection } = useAgentImageSession()
  const token = connection.token.trim()
  const connected = isLocalHost() && !!token && !!connection.agents?.[provider]

  const submit = useCallback(async (projectId: string, specs: readonly AgentRequestSpec[], record: (project: ReskinProject) => ReskinProject) => {
    if (!connected) throw new SubmitError('notConnected', 'Connect a local agent first.')
    try {
      await updateProject(projectId, record)
    } catch (cause) {
      if (cause instanceof ProjectOpError) throw cause
      throw new SubmitError('record', cause instanceof Error ? cause.message : String(cause))
    }
    const requests: ImageJobRequest[] = specs.map(spec => ({
      title: spec.task.title, prompt: spec.prompt, provider, token, references: spec.references, owner: OWNER,
      draw: { index: 0, prompt: spec.prompt, source: 'agent' },
      onImage: file => deliverTaskImage(projectId, spec.task.id, file),
      onFailure: message => { void reportTaskFailure(projectId, spec.task.id, message) },
    }))
    let ids: string[]
    try {
      ids = await runner.enqueue(requests)
    } catch (cause) {
      // Nothing reached the queue: close the recorded tasks so their runs can be continued instead of waiting forever.
      const message = cause instanceof Error ? cause.message : String(cause)
      await Promise.all(specs.map(spec => reportTaskFailure(projectId, spec.task.id, message)))
      throw cause
    }
    const jobs = new Map(specs.flatMap((spec, i) => ids[i] ? [[spec.task.id, ids[i]] as const] : []))
    // If the ids cannot be saved (e.g. the project was just deleted), the tasks show as unconfirmed and can be marked failed.
    await updateProject(projectId, project => setTaskJobs(project, jobs)).catch(() => undefined)
  }, [connected, provider, runner, token])

  const taskState = useCallback((task: ProjectTask): TaskState => {
    if (task.status !== 'submitted') return task.status
    const job: ImageJob | undefined = task.jobId ? jobs.find(item => item.id === task.jobId) : undefined
    if (!job) return 'unconfirmed'
    return job.status === 'failed' || job.status === 'cancelled' ? 'failed' : 'running'
  }, [jobs])

  return { connected, submit, taskState }
}
