import type { ImageAgent } from '../api'
import type { AgentImageDraw } from './context'

/** Lifecycle of one background generation. `waiting` holds a slot while the bridge reports it is busy. */
export type ImageJobStatus = 'queued' | 'waiting' | 'running' | 'done' | 'failed' | 'cancelled'

/** What a caller hands the dock. The token and callbacks stay in memory and never enter saved state. */
export interface ImageJobRequest {
  title: string
  prompt: string
  provider: ImageAgent
  token: string
  references: readonly File[]
  draw: AgentImageDraw
  owner?: string
  /** Delivers a finished image to the tool that queued it. Throwing keeps the result in the dock. */
  onImage?: (file: File, draw: AgentImageDraw) => Promise<void>
  /** Reports a failed or cancelled run to the tool that queued it (e.g. for its history). */
  onFailure?: (message: string) => void
  /** Optional post-processing of the raw PNG (e.g. compositing a repaint patch). */
  finishImage?: (png: Blob) => Promise<Blob>
}

export interface ImageJobResult {
  file: File
  url: string
}

export interface ImageJob {
  id: string
  number: number
  title: string
  prompt: string
  provider: ImageAgent
  owner?: string
  status: ImageJobStatus
  /** Last error or busy notice shown on the card. */
  detail: string
  busyRetries: number
  createdAt: number
  startedAt?: number
  finishedAt?: number
  result?: ImageJobResult
  delivered: boolean
  canDeliver: boolean
  collapsed: boolean
}

/** Bridge statuses that mean "nothing ran, try again later". Others would spend agent quota again. */
export const BUSY_STATUSES: readonly number[] = [408, 409, 425]
export const MAX_BUSY_RETRIES = 40
const BASE_BACKOFF_MS = 1500
const MAX_BACKOFF_MS = 20_000

export function busyBackoff(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, Math.min(attempt, 8)))
}

export function isActive(job: ImageJob): boolean {
  return job.status === 'running' || job.status === 'waiting'
}

export function isFinished(job: ImageJob): boolean {
  return job.status === 'done' || job.status === 'failed' || job.status === 'cancelled'
}

export function newJob(id: string, number: number, request: ImageJobRequest, now: number): ImageJob {
  return {
    id, number, title: request.title, prompt: request.prompt, provider: request.provider, owner: request.owner,
    status: 'queued', detail: '', busyRetries: 0, createdAt: now, delivered: false, canDeliver: !!request.onImage, collapsed: false,
  }
}

export function patchJob(jobs: readonly ImageJob[], id: string, patch: Partial<ImageJob>): ImageJob[] {
  return jobs.map(job => job.id === id ? { ...job, ...patch } : job)
}

/** Next queued jobs to start so that at most `limit` jobs hold a bridge slot. */
export function jobsToStart(jobs: readonly ImageJob[], limit: number): ImageJob[] {
  const free = Math.max(0, limit - jobs.filter(isActive).length)
  return jobs.filter(job => job.status === 'queued').slice(0, free)
}

export function jobCounts(jobs: readonly ImageJob[]): Record<ImageJobStatus, number> {
  const counts: Record<ImageJobStatus, number> = { queued: 0, waiting: 0, running: 0, done: 0, failed: 0, cancelled: 0 }
  for (const job of jobs) counts[job.status] += 1
  return counts
}
