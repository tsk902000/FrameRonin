import { recordGeneratedImage } from './history'

export const RECHARGE_MODELS = ['nano-banana-2.1', 'nano-banana-2', 'nano-banana-pro'] as const
export type RechargeModel = typeof RECHARGE_MODELS[number]
export type RechargeRoute = 'domestic' | 'global'
export type RechargeImageSize = '1K' | '2K' | '4K'
export type RechargeAspectRatio = 'auto' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3' | '21:9'

export const RECHARGE_ASPECT_RATIOS: readonly RechargeAspectRatio[] = [
  'auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9',
]

export const RECHARGE_IMAGE_SIZES: readonly RechargeImageSize[] = ['1K', '2K', '4K']

export interface RechargeConfig {
  mode: 'recharge' | 'local' | 'browser'
  apiKey: string
  route: RechargeRoute
  activated: boolean
  model: RechargeModel
  imageSize: RechargeImageSize
  aspectRatio: RechargeAspectRatio
  credits: number | null
}

export const DEFAULT_RECHARGE_CONFIG: RechargeConfig = {
  mode: 'local',
  apiKey: '',
  route: 'domestic',
  activated: false,
  model: 'nano-banana-2.1',
  imageSize: '1K',
  aspectRatio: 'auto',
  credits: null,
}

/**
 * The shared generator's 代充 tab stays hidden until it asks for approval before each paid run.
 * It submitted paid images without asking and paid for every draw of a batch from one click.
 * Free Image's 代充 panel keeps its own one-image approval.
 */
export const RECHARGE_GENERATOR_TAB = false

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read reference image.'))
    reader.readAsDataURL(file)
  })
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function queryRechargeBalance(
  apiKey: string,
  localToken: string,
  signal?: AbortSignal,
): Promise<number> {
  const response = await fetch('/api/studio/hosted-paid/account/balance', {
    method: 'POST',
    signal,
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    headers: {
      'X-SpriteBook-Hosted-Key': apiKey.trim(),
      'X-SpriteBook-Image-Agent-Token': localToken.trim(),
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : `HTTP ${response.status}`)
  }
  if (typeof data.credits !== 'number') {
    throw new Error('Invalid credit balance response.')
  }
  return data.credits
}

export interface GenerateRechargeOptions {
  apiKey: string
  localToken: string
  route: RechargeRoute
  model: RechargeModel
  prompt: string
  references?: readonly File[]
  imageSize?: RechargeImageSize
  aspectRatio?: RechargeAspectRatio
  signal: AbortSignal
  onTaskId?: (taskId: string) => void
}

/**
 * Generates one image via the local backend's GrsAI Recharge proxy (`/api/studio/recharge-image`),
 * polling until completion if the upstream provider returns a pending task ID.
 */
export async function generateRechargeImage(options: GenerateRechargeOptions): Promise<Blob> {
  const {
    apiKey,
    localToken,
    route,
    model,
    prompt,
    references = [],
    imageSize = '1K',
    aspectRatio = 'auto',
    signal,
    onTaskId,
  } = options

  const trimmedKey = apiKey.trim()
  const trimmedToken = localToken.trim()
  if (!trimmedKey) throw new Error('Enter your Recharge API Key in API Settings first.')
  if (!trimmedToken) throw new Error('Enter the Local connection token to use the Recharge proxy.')

  const images = await Promise.all(references.slice(0, 3).map(fileToDataUrl))
  const headers = {
    'Content-Type': 'application/json',
    'X-GrsAI-Key': trimmedKey,
    'X-SpriteBook-Image-Agent-Token': trimmedToken,
  }

  const submitRes = await fetch('/api/studio/recharge-image', {
    method: 'POST',
    signal,
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    headers,
    body: JSON.stringify({
      route,
      model,
      requestId: crypto.randomUUID(),
      prompt,
      images,
      imageSize,
      aspectRatio,
      authorizedOnePaidImage: true,
    }),
  })
  let result = await submitRes.json().catch(() => ({}))
  if (!submitRes.ok) {
    throw new Error(typeof result.detail === 'string' ? result.detail : `HTTP ${submitRes.status}`)
  }

  if (result.id) onTaskId?.(String(result.id))

  let attempts = 0
  while (result.status === 'pending' && result.id && attempts < 72) {
    attempts++
    await sleep(2500, signal)
    const pollRes = await fetch(`/api/studio/recharge-image/${encodeURIComponent(String(result.id))}`, {
      method: 'POST',
      signal,
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      headers,
      body: JSON.stringify({ route }),
    })
    result = await pollRes.json().catch(() => ({}))
    if (!pollRes.ok) {
      throw new Error(typeof result.detail === 'string' ? result.detail : `HTTP ${pollRes.status}`)
    }
  }

  if (result.status === 'failed') {
    throw new Error('The recharge provider reported a failed generation task.')
  }
  if (result.status === 'pending') {
    throw new Error(`Task ${result.id ?? ''} is still pending. Check task status later instead of resubmitting.`)
  }
  if (typeof result.image === 'string' && result.image.startsWith('data:image/')) {
    const blob = await (await fetch(result.image)).blob()
    void recordGeneratedImage(model, blob)
    return blob
  }
  if (typeof result.providerLink === 'string' && result.providerLink.startsWith('https://')) {
    throw new Error(`Image generated at provider link: ${result.providerLink}`)
  }
  throw new Error('The recharge provider returned no usable image.')
}
