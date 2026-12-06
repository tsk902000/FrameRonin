import { decodeBoundedRaster } from './rasterDimensions'
import { studioRequest, type StudioCredentials, type StudioService } from './modelStudio'

/** Infer a transferable art-style description from a picture through a local or keyed vision chat route. */

export const STYLE_TEXT_LIMIT = 1200
export const MAX_STYLE_SOURCE_BYTES = 30 * 1024 * 1024
const MAX_STYLE_SOURCE_PIXELS = 64 * 1024 * 1024
/** Longest side sent to the vision model; enough to read style while keeping the request small. */
const VISION_SIDE = 1024
const JPEG_QUALITY = 0.9

/** Original instruction for the vision model. */
export const STYLE_INFERENCE_INSTRUCTION = [
  'You are helping an artist keep a game map consistent.',
  'Study the attached picture and write one paragraph of at most 120 words that another image model can follow to paint a different map region in the same visual style.',
  'Cover the medium and rendering technique, colour palette and contrast, lighting and shadows, edge and line treatment, texture and level of detail, and the camera angle.',
  'Describe only qualities that transfer to other scenes. Do not name or describe the specific places, objects or layout shown.',
  'Reply with the paragraph only: no title, list, quotes or Markdown.',
].join(' ')

/** Remove headings, list markers, quotes and Markdown emphasis, collapse whitespace and cap the length. */
export function cleanStyleText(raw: string): string {
  const text = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
    .split(/\r?\n/)
    // Heading lines ("## Style") are labels, not description.
    .filter(line => !/^\s*#{1,6}\s/.test(line))
    .map(line => line.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+|>\s*)/, ''))
    .join(' ')
    .replace(/^\s*(?:style(?: description)?|画风(?:描述)?)\s*[:：]\s*/i, '')
    .replace(/[*_`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”「『]+|["'“”」』]+$/g, '')
    .trim()
  if (text.length <= STYLE_TEXT_LIMIT) return text
  const cut = text.slice(0, STYLE_TEXT_LIMIT)
  const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('。'))
  return (sentenceEnd > STYLE_TEXT_LIMIT * 0.6 ? cut.slice(0, sentenceEnd + 1) : cut).trim()
}

/** Downscale a picture to a JPEG data URL for the vision route, after checking its size and pixel count. */
export async function styleImageDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP picture.')
  const bitmap = await decodeBoundedRaster(file, MAX_STYLE_SOURCE_BYTES, MAX_STYLE_SOURCE_PIXELS)
  try {
    const scale = Math.min(1, VISION_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
    canvas.width = 0
    canvas.height = 0
    return data
  } finally {
    bitmap.close()
  }
}

export interface StyleInferenceRequest {
  file: File
  service: StudioService
  model: string
  credentials: StudioCredentials
  signal?: AbortSignal
}

function settingsFor(service: StudioService, credentials: StudioCredentials): Record<string, string> {
  if (service === 'qwen') return { workspace: credentials.workspace, region: credentials.region }
  if (service === 'grsai') return { route: credentials.grsaiRoute }
  return {}
}

/** Ask the chosen vision chat route for a style description. Throws with the route's error message on failure. */
export async function inferStyleDescription(request: StyleInferenceRequest): Promise<string> {
  const model = request.model.trim()
  if (!/^[a-zA-Z0-9_./:-]{1,128}$/.test(model)) throw new Error('Enter a valid model name.')
  const image = await styleImageDataUrl(request.file)
  request.signal?.throwIfAborted()
  const payload = {
    provider: request.service,
    model,
    temperature: 0.3,
    messages: [{ role: 'user', text: STYLE_INFERENCE_INSTRUCTION, images: [image] }],
    ...settingsFor(request.service, request.credentials),
  }
  const response = await studioRequest('chat', request.credentials, payload, request.service, request.signal)
  const body: unknown = await response.json()
  const text = typeof body === 'object' && body !== null ? (body as { text?: unknown }).text : undefined
  if (typeof text !== 'string' || !text.trim()) throw new Error('The vision route returned no text.')
  const cleaned = cleanStyleText(text)
  if (!cleaned) throw new Error('The vision route returned no text.')
  return cleaned
}
