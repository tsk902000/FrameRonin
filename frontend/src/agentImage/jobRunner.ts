import { generateAgentImage, getImageAgentConcurrency, ImageAgentHttpError } from '../api'
import {
  BUSY_STATUSES, MAX_BUSY_RETRIES, busyBackoff, isFinished, jobsToStart, newJob, patchJob,
  type ImageJob, type ImageJobRequest,
} from './jobs'

interface RunnerDeps {
  generate: typeof generateAgentImage
  concurrency: typeof getImageAgentConcurrency
  createId: () => string
}

const defaultDeps: RunnerDeps = {
  generate: generateAgentImage,
  concurrency: getImageAgentConcurrency,
  createId: () => crypto.randomUUID(),
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Image generation failed.'
}

function revokeOutputs(job: ImageJob | undefined): void {
  for (const output of job?.workflow?.outputs ?? []) URL.revokeObjectURL(output.url)
}

/**
 * Background generation queue shared by the whole app. Jobs keep running while dialogs are closed;
 * at most `limit` jobs (the bridge's configured concurrency) hold a slot, and "busy" answers are retried
 * with backoff instead of spending agent quota again.
 */
export class ImageJobRunner {
  private jobs: readonly ImageJob[] = []
  private readonly requests = new Map<string, ImageJobRequest>()
  private readonly controllers = new Map<string, AbortController>()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly listeners = new Set<() => void>()
  private limit = 1
  private counter = 0
  private readonly deps: RunnerDeps

  constructor(deps: Partial<RunnerDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  snapshot = (): readonly ImageJob[] => this.jobs

  get concurrency(): number {
    return this.limit
  }

  async enqueue(requests: readonly ImageJobRequest[]): Promise<string[]> {
    if (!requests.length) return []
    this.limit = await this.deps.concurrency(requests[0].token)
    const now = Date.now()
    const created = requests.map(request => {
      const id = this.deps.createId()
      this.requests.set(id, request)
      return newJob(id, ++this.counter, request, now)
    })
    this.commit(jobs => [...jobs, ...created])
    this.pump()
    return created.map(job => job.id)
  }

  cancel(id: string): void {
    const job = this.find(id)
    if (!job || isFinished(job)) return
    this.controllers.get(id)?.abort()
    this.clearTimer(id)
    this.commit(jobs => patchJob(jobs, id, { status: 'cancelled', finishedAt: Date.now() }))
    this.requests.get(id)?.onFailure?.('cancelled')
    this.pump()
  }

  retry(id: string): void {
    const job = this.find(id)
    if (!job || (job.status !== 'failed' && job.status !== 'cancelled')) return
    this.commit(jobs => patchJob(jobs, id, { status: 'queued', detail: '', busyRetries: 0, finishedAt: undefined }))
    this.pump()
  }

  remove(id: string): void {
    const job = this.find(id)
    if (!job) return
    if (!isFinished(job)) this.cancel(id)
    if (job.result) URL.revokeObjectURL(job.result.url)
    revokeOutputs(job)
    this.requests.delete(id)
    this.commit(jobs => jobs.filter(item => item.id !== id))
  }

  clearFinished(): void {
    for (const job of this.jobs.filter(isFinished)) this.remove(job.id)
  }

  setCollapsed(id: string, collapsed: boolean): void {
    this.commit(jobs => patchJob(jobs, id, { collapsed }))
  }

  async deliver(id: string): Promise<void> {
    const job = this.find(id)
    const request = this.requests.get(id)
    if (!job?.result || !request?.onImage || job.delivered) return
    try {
      await request.onImage(job.result.file, request.draw)
      this.commit(jobs => patchJob(jobs, id, { delivered: true, detail: '' }))
    } catch (error) {
      this.commit(jobs => patchJob(jobs, id, { detail: errorText(error) }))
      return
    }
    if (request.workflow?.auto) await this.process(id)
  }

  /** Runs (or re-runs) the job's one-click processing on its generated image and shows the outputs on the card. */
  async process(id: string): Promise<void> {
    const job = this.find(id)
    const workflow = this.requests.get(id)?.workflow
    const draw = this.requests.get(id)?.draw
    if (!job?.result || !job.workflow || !workflow || !draw || job.workflow.status === 'processing') return
    const label = job.workflow.label
    this.commit(jobs => patchJob(jobs, id, { workflow: { ...job.workflow!, status: 'processing', error: undefined, warning: undefined } }))
    try {
      const outcome = await workflow.run(job.result.file, draw)
      const outputs = outcome.files.map(file => ({ file, url: URL.createObjectURL(file) }))
      if (!this.find(id)) { outputs.forEach(output => URL.revokeObjectURL(output.url)); return }
      revokeOutputs(this.find(id))
      this.commit(jobs => patchJob(jobs, id, { workflow: { label, status: 'done', outputs, warning: outcome.warning } }))
    } catch (error) {
      const outputs = this.find(id)?.workflow?.outputs ?? []
      this.commit(jobs => patchJob(jobs, id, { workflow: { label, status: 'error', outputs, error: errorText(error) } }))
    }
  }

  dispose(): void {
    for (const controller of this.controllers.values()) controller.abort()
    for (const id of [...this.timers.keys()]) this.clearTimer(id)
  }

  private find(id: string): ImageJob | undefined {
    return this.jobs.find(job => job.id === id)
  }

  private commit(update: (jobs: readonly ImageJob[]) => readonly ImageJob[]): void {
    this.jobs = update(this.jobs)
    for (const listener of this.listeners) listener()
  }

  private clearTimer(id: string): void {
    const timer = this.timers.get(id)
    if (timer !== undefined) clearTimeout(timer)
    this.timers.delete(id)
  }

  private pump(): void {
    for (const job of jobsToStart(this.jobs, this.limit)) {
      this.commit(jobs => patchJob(jobs, job.id, { status: 'running', startedAt: Date.now(), detail: '' }))
      void this.attempt(job.id)
    }
  }

  private async attempt(id: string): Promise<void> {
    const request = this.requests.get(id)
    if (!request) return
    const controller = new AbortController()
    this.controllers.set(id, controller)
    let generated = false
    try {
      const blob = await this.deps.generate(request.provider, request.prompt, request.token, controller.signal, request.references, request.finishImage)
      const number = this.find(id)?.number ?? 0
      const file = new File([blob], `spritebook-${request.provider}-job-${number}.png`, { type: blob.type || 'image/png' })
      this.commit(jobs => patchJob(jobs, id, { status: 'done', result: { file, url: URL.createObjectURL(file) }, finishedAt: Date.now(), detail: '' }))
      generated = true
    } catch (error) {
      if (!controller.signal.aborted) this.handleFailure(id, request, error)
    } finally {
      this.controllers.delete(id)
      this.pump()
    }
    // The bridge slot is free again, so delivery and one-click processing run beside the next queued draw.
    if (generated) await this.deliver(id)
  }

  private handleFailure(id: string, request: ImageJobRequest, error: unknown): void {
    const job = this.find(id)
    if (!job || job.status !== 'running') return
    const busy = error instanceof ImageAgentHttpError && BUSY_STATUSES.includes(error.status)
    if (busy && job.busyRetries < MAX_BUSY_RETRIES) {
      this.commit(jobs => patchJob(jobs, id, { status: 'waiting', busyRetries: job.busyRetries + 1, detail: errorText(error) }))
      this.timers.set(id, setTimeout(() => this.resume(id), busyBackoff(job.busyRetries)))
      return
    }
    const message = errorText(error)
    this.commit(jobs => patchJob(jobs, id, { status: 'failed', detail: message, finishedAt: Date.now() }))
    request.onFailure?.(message)
  }

  private resume(id: string): void {
    this.timers.delete(id)
    const job = this.find(id)
    if (!job || job.status !== 'waiting') return
    this.commit(jobs => patchJob(jobs, id, { status: 'running' }))
    void this.attempt(id)
  }
}
