import { readBoundedBlob, downloadPublicFile } from '../lib/downloadPublicFile'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

export const seedreamModel = 'doubao-seedream-5-5-261028'
const MAX_BYTES = 32 * 1024 * 1024
const taskPattern = /^[\w-]{1,256}$/
const storageKey = 'spritebook-hiai-task-ids'
const changes = new EventTarget()
let recent: string[] = []
try {
  const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
  if (Array.isArray(stored)) recent = stored.filter(id => typeof id === 'string' && taskPattern.test(id)).slice(0, 30)
} catch { /* Recovery also works in memory. */ }
export const recentHiAiTasks = () => recent
export function subscribeHiAiTasks(notify: () => void) {
  changes.addEventListener('change', notify)
  return () => changes.removeEventListener('change', notify)
}
function rememberTask(id: string) {
  recent = [id, ...recent.filter(item => item !== id)].slice(0, 30)
  try { localStorage.setItem(storageKey, JSON.stringify(recent)) } catch { /* Retain the in-memory list. */ }
  changes.dispatchEvent(new Event('change'))
}

const base = 'https://hiai1.com/api/v3'
type HiAiImage = { b64_json?: string; url?: string }
interface HiAiResponse {
  task_id?: string
  status?: string
  result?: { images?: HiAiImage[] }
  data?: HiAiImage[]
}

async function outputImage(item: HiAiImage, signal: AbortSignal) {
  let blob: Blob
  if (item.b64_json) {
    if (item.b64_json.length > 4 * Math.ceil(MAX_BYTES / 3)) throw new Error('HiAi image exceeds 32 MiB.')
    blob = new Blob([Uint8Array.from(atob(item.b64_json), char => char.charCodeAt(0))])
  } else {
    const url = new URL(item.url ?? '')
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid HiAi image URL.')
    blob = await downloadPublicFile(url.href, signal, MAX_BYTES, 'hiai-output', '')
  }
  const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer())
  const mime = header[0] === 137 ? 'image/png' : header[0] === 255 ? 'image/jpeg' : 'image/webp'
  const file = new File([blob], 'hiai-output', { type: mime })
  const bitmap = await decodeBoundedRaster(file, MAX_BYTES, 16_777_216)
  try {
    if (mime === 'image/png') return file
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally { bitmap.close() }
}

function waitToPoll(signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, 4000)
    signal.addEventListener('abort', abort, { once: true })
  })
}

const requestOptions = { credentials: 'omit', redirect: 'error', cache: 'no-store' } as const
const unknownOutcome = 'HiAi submission outcome is unknown. Check your HiAi task list before submitting again.'
function authorization(key: string) {
  return { Authorization: `Bearer ${key.replace(/^Bearer\s+/i, '').trim()}` }
}
async function readResponse(response: Response): Promise<HiAiResponse> {
  // A 504 body can carry the task ID even when CORS hides the headers.
  const payload = response.ok ? response : new Response(response.body, { headers: response.headers })
  const blob = await readBoundedBlob(payload, 4 * Math.ceil(MAX_BYTES / 3) + 128 * 1024)
  const parsed: unknown = JSON.parse(await blob.text())
  return parsed && typeof parsed === 'object' ? parsed as HiAiResponse : {}
}
function imageIn(body: HiAiResponse) {
  return (body.result?.images ?? body.data)?.find(item => item?.url || item?.b64_json)
}

export async function resumeHiAiTask(key: string, id: string, callerSignal: AbortSignal) {
  if (!taskPattern.test(id)) throw new Error('Invalid HiAi task ID.')
  const signal = AbortSignal.any([callerSignal, AbortSignal.timeout(30 * 60_000)])
  for (;;) {
    const response = await fetch(`${base}/tasks/${encodeURIComponent(id)}`, { ...requestOptions, signal, headers: authorization(key) })
    if (response.ok) {
      const body: HiAiResponse = await readResponse(response)
      const image = imageIn(body)
      if (image) return outputImage(image, signal)
      if (body.status === 'failed' || body.status === 'succeeded') throw new Error(`HiAi: ${body.status}, no image.`)
    } else if (response.status !== 429 && response.status < 500) throw new Error(`HiAi: HTTP ${response.status}.`)
    await waitToPoll(signal)
  }
}

export async function generateHiAiImage(key: string, prompt: string, references: string[], callerSignal: AbortSignal) {
  callerSignal.throwIfAborted()
  const signal = AbortSignal.any([callerSignal, AbortSignal.timeout(30 * 60_000)])
  const response = await fetch(`${base}/images/generations`, {
    ...requestOptions, signal, method: 'POST',
    headers: { ...authorization(key), 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ model: seedreamModel, prompt, size: '2K', n: 1, response_format: 'b64_json',
      background: 'auto', ...(references.length ? { image: references } : {}) }),
  }).catch(() => { throw new Error(unknownOutcome) })
  let task = response.headers.get('X-Task-Id') || response.headers.get('Location')?.match(/\/tasks\/([\w-]+)\/?(?:[?#].*)?$/)?.[1]
  if (task && taskPattern.test(task)) rememberTask(task)
  else task = undefined
  const body: HiAiResponse = await readResponse(response).catch(() => ({}))
  if (!task && body.task_id && taskPattern.test(body.task_id)) {
    task = body.task_id
    rememberTask(task)
  }
  if (response.ok) {
    const image = imageIn(body)
    if (image) return outputImage(image, signal)
  } else if (response.status < 500) throw new Error(`HiAi: HTTP ${response.status}.`)
  if (!task) throw new Error(unknownOutcome)
  return resumeHiAiTask(key, task, signal)
}
