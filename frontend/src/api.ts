import { recordGeneratedImage } from './agentImage/history'

const API_BASE = '/api'

export type ImageAgent = 'codex' | 'antigravity' | 'claude'

/** A failed local bridge response; `status` lets queues tell "busy" from a real failure. */
export class ImageAgentHttpError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function requestImageAgent(path: string, token: string, init: RequestInit) {
  const headers = new Headers(init.headers)
  headers.set('X-SpriteBook-Image-Agent-Token', token)
  const response = await fetch(`${API_BASE}/image-agents${path}`, { ...init, headers, redirect: 'error' })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new ImageAgentHttpError(
      typeof error?.detail === 'string' ? error.detail : `Local image agent request failed (${response.status}).`,
      response.status,
    )
  }
  return response
}

/** How many generations the local bridge runs at once; older backends without the route report 1. */
export async function getImageAgentConcurrency(token: string, signal?: AbortSignal): Promise<number> {
  try {
    const response = await requestImageAgent('/concurrency', token, { signal, cache: 'no-store' })
    const body: unknown = await response.json()
    const limit = typeof body === 'object' && body !== null ? (body as { limit?: unknown }).limit : undefined
    return typeof limit === 'number' && Number.isInteger(limit) ? Math.min(4, Math.max(1, limit)) : 1
  } catch {
    return 1
  }
}

export async function getImageAgents(token: string, signal?: AbortSignal): Promise<Record<ImageAgent, boolean>> {
  const response = await requestImageAgent('', token, { signal, cache: 'no-store' })
  if (!response.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new Error('Start the local SpriteBook backend to connect to the image agent bridge.')
  }
  return response.json()
}

export async function generateAgentImage(
  provider: ImageAgent,
  prompt: string,
  token: string,
  signal?: AbortSignal,
  referenceImage?: File | readonly File[],
  finishImage?: (png: Blob) => Promise<Blob>,
): Promise<Blob> {
  const references = referenceImage instanceof File ? [referenceImage] : referenceImage ?? []
  let response: Response
  if (references.length) {
    const form = new FormData()
    form.append('provider', provider)
    form.append('prompt', prompt)
    for (const reference of references) form.append('reference', reference)
    response = await requestImageAgent('/generate-with-reference', token, { method: 'POST', body: form, signal })
  } else {
    response = await requestImageAgent('/generate', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, prompt }),
      signal,
    })
  }
  if (response.headers.get('Content-Type') !== 'image/png') {
    throw new Error('The local image agent did not return a PNG.')
  }
  const raw = await response.blob()
  const png = finishImage ? await finishImage(raw) : raw
  signal?.throwIfAborted()
  void recordGeneratedImage(provider, png)
  return png
}

export interface JobParams {
  fps?: number
  frame_range?: { start_sec?: number; end_sec?: number }
  max_frames?: number
  target_size?: { w: number; h: number }
  bg_color?: string
  transparent?: boolean
  padding?: number
  spacing?: number
  layout_mode?: 'fixed_columns' | 'auto_square'
  columns?: number
  matte_strength?: number
  crop_mode?: 'none' | 'tight_bbox' | 'safe_bbox'
}

export interface Job {
  id: string
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'canceled'
  progress: number
  params?: JobParams
  result?: { frame_count?: number; width?: number; height?: number }
  error?: { code: string; message: string }
}

export async function createJob(file: File, params: JobParams): Promise<{ job_id: string }> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('params', JSON.stringify(params))
  const res = await fetch(`${API_BASE}/jobs`, {
    method: 'POST',
    body: formData,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || String(err))
  }
  return res.json()
}

export async function getJob(jobId: string): Promise<Job> {
  const res = await fetch(`${API_BASE}/jobs/${jobId}`)
  if (!res.ok) throw new Error('任务不存在')
  return res.json()
}

export function getResultUrl(jobId: string, format: 'png' | 'zip' = 'png'): string {
  return `${API_BASE}/jobs/${jobId}/result?format=${format}`
}

export function getIndexUrl(jobId: string): string {
  return `${API_BASE}/jobs/${jobId}/index`
}

export interface WatermarkJob {
  id: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  progress: number
  result?: { output?: string }
  error?: { code: string; message: string }
}

export async function createWatermarkJob(file: File): Promise<{ job_id: string }> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await fetch(`${API_BASE}/watermark`, {
    method: 'POST',
    body: formData,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || String(err))
  }
  return res.json()
}

export async function getWatermarkJob(jobId: string): Promise<WatermarkJob> {
  const res = await fetch(`${API_BASE}/watermark/${jobId}`)
  if (!res.ok) throw new Error('任务不存在')
  return res.json()
}

export function getWatermarkResultUrl(jobId: string): string {
  return `${API_BASE}/watermark/${jobId}/result`
}

/** AI 抠图：上传图片，返回透明背景 PNG Blob。首次调用需下载模型，可能较慢。 */
export async function removeBackground(file: File): Promise<Blob> {
  const formData = new FormData()
  formData.append('file', file)
  const ctrl = new AbortController()
  const timeout = setTimeout(() => ctrl.abort(), 120_000)
  try {
    const res = await fetch(`${API_BASE}/matte`, {
      method: 'POST',
      body: formData,
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text || res.statusText)
    }
    return res.blob()
  } finally {
    clearTimeout(timeout)
  }
}
