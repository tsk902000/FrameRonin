import { recordGeneratedImage } from './history'
import { readBoundedBlob } from '../lib/downloadPublicFile'
import { generateHiAiImage, seedreamModel } from './hiaiImage'

export const browserImageModels = ['gemini-nano-banana-2.1', 'gemini-3-pro-image', seedreamModel] as const
export type BrowserImageModel = typeof browserImageModels[number]

export interface BrowserKeys { gemini: string; hiai: string }
export function browserKeyOwner(model: BrowserImageModel): keyof BrowserKeys {
  return model === seedreamModel ? 'hiai' : 'gemini'
}

async function inlineReference(file: File) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Could not read reference image'))
    reader.readAsDataURL(file)
  })
  return { type: 'image', mime_type: file.type, data }
}

interface OutputStep {
  type: string
  content?: { type: string; mime_type?: string; data?: string }[]
}

export async function generateBrowserImage(model: BrowserImageModel, keys: BrowserKeys, prompt: string,
  references: readonly File[], signal: AbortSignal): Promise<Blob> {
  const key = keys[browserKeyOwner(model)].trim()
  if (!key) throw new Error('Enter the selected provider’s API key.')
  const parts = await Promise.all(references.map(inlineReference))
  const image = model === seedreamModel
    ? await generateHiAiImage(key, prompt, parts.map(part => `data:${part.mime_type};base64,${part.data}`), signal)
    : await generateGeminiImage(model, key, prompt, parts, signal)
  signal.throwIfAborted()
  void recordGeneratedImage(model, image)
  return image
}

async function generateGeminiImage(model: Exclude<BrowserImageModel, typeof seedreamModel>, key: string, prompt: string,
  parts: Awaited<ReturnType<typeof inlineReference>>[], signal: AbortSignal) {
  const input = [{ type: 'text', text: prompt }, ...parts]
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Api-Revision': '2026-05-20' },
    body: JSON.stringify({ model, input, store: false, response_format: { type: 'image', mime_type: 'image/png' } }),
  })
  if (!response.ok) throw new Error(`Gemini API: HTTP ${response.status} ${response.statusText}`.trim())
  const body: { steps?: OutputStep[] } = JSON.parse(await (await readBoundedBlob(response, 48 * 1024 * 1024)).text())
  const images = body.steps?.filter(step => step.type === 'model_output')
    .flatMap(step => step.content ?? []).filter(part => part.type === 'image' && part.data)
  const output = images?.at(-1)
  if (!output?.data) throw new Error('Gemini returned no image.')
  return new Blob([Uint8Array.from(atob(output.data), char => char.charCodeAt(0))], { type: output.mime_type ?? 'image/png' })
}
