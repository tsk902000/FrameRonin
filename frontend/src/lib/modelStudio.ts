import { useState } from 'react'

import { useAgentImageSession } from '../agentImage/context'

import { decodeBoundedRaster } from './rasterDimensions'

export type Region = 'ap-southeast-1' | 'cn-beijing'
export type StudioService = 'ollama' | 'qwen' | 'grsai'
export type GrsaiRoute = 'domestic' | 'global'
export const grsaiOrigins = {domestic: 'https://grsai.dakka.com.cn', global: 'https://grsaiapi.com'}
export const studioModels = {ollama: 'gemma3', qwen: 'qwen3-vl-plus', grsai: 'gemini-3.1-pro'}
export const hostedChatModels = ['gemini-3.1-pro', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash',
  'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-pro', 'gemini-3-flash', 'gemini-2.5-pro',
  'gemini-2.5-flash', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-astra', 'gpt-5.6-sol', 'gpt-5.6-terra']
export type StudioCredentials = { token: string; apiKey: string; region: Region; workspace: string; grsaiKey: string; grsaiRoute: GrsaiRoute }
export function useStudioCredentials() {
  const { connection } = useAgentImageSession()
  return useState<StudioCredentials>({ token: connection.token, apiKey: '', region: 'ap-southeast-1', workspace: '', grsaiKey: '', grsaiRoute: 'domestic' })
}
export function destination(c: Pick<StudioCredentials, 'region' | 'workspace'>) {
  if (c.workspace) return 'https://' + c.workspace + '.' + c.region + '.maas.aliyuncs.com'
  return c.region === 'ap-southeast-1' ? 'https://dashscope-intl.aliyuncs.com' : 'https://dashscope.aliyuncs.com'
}
export function canConnect(c: StudioCredentials, service: StudioService) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || !c.token.trim()) return false
  if (service === 'ollama') return true
  if (service === 'grsai') return !!c.grsaiKey.trim() && c.grsaiKey.trim() !== c.token.trim()
  return !!c.apiKey.trim() && c.apiKey.trim() !== c.token.trim() && /^([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])?$/.test(c.workspace) && c.workspace.length <= 63
}
export function studioAccountChanged(a: StudioCredentials, b: StudioCredentials) {
  return a.apiKey !== b.apiKey || a.workspace !== b.workspace || a.region !== b.region
    || a.grsaiKey !== b.grsaiKey || a.grsaiRoute !== b.grsaiRoute
}
export function studioSettings(c: StudioCredentials, service: StudioService) {
  if (service === 'qwen') return { workspace: c.workspace, region: c.region }
  if (service === 'grsai') return { route: c.grsaiRoute }
  return {}
}
export const studioBodyLimit = 32 * 1024 * 1024
export function serializeStudioPayload(value: unknown) {
  const body = JSON.stringify(value)
  if (new Blob([body]).size > studioBodyLimit)
    throw Error('The conversation and references exceed 32 MiB. Remove reference images or start a new conversation.')
  return body
}
export async function studioRequest(
  path: string,
  credentials: StudioCredentials,
  payload: unknown,
  service: StudioService,
  signal?: AbortSignal,
) {
  if (!canConnect(credentials, service)) throw Error('Check the local token and provider settings.')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-SpriteBook-Image-Agent-Token': credentials.token.trim(),
  }
  if (service === 'qwen') headers['X-Model-Studio-Key'] = credentials.apiKey.trim()
  if (service === 'grsai') headers['X-Grsai-Key'] = credentials.grsaiKey.trim()
  const response = await fetch('/api/studio/' + path, {
    method: 'POST',
    headers,
    body: serializeStudioPayload(payload),
    redirect: 'error',
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw Error(
      typeof error?.detail === 'string' ? error.detail : 'Studio request failed (HTTP ' + response.status + ').',
    )
  }
  if (!/^(application\/json|video\/mp4)\b/.test(response.headers.get('content-type') || ''))
    throw Error('Start the local SpriteBook backend.')
  return response
}
export async function referenceData(file: File, video = false) {
  const bitmap = await decodeBoundedRaster(file, 10 * 1024 * 1024, 32_000_000)
  try {
    if (
      video &&
      (Math.min(bitmap.width, bitmap.height) < 240 ||
        Math.max(bitmap.width, bitmap.height) > 8000 ||
        Math.max(bitmap.width, bitmap.height) / Math.min(bitmap.width, bitmap.height) > 8)
    )
      throw Error('Wan: 240-8000 px per side, aspect ratio 1:8 to 8:1.')
    if (video) {
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0)
      const data = canvas.toDataURL('image/jpeg', 0.95)
      if (data.length > 14 * 1024 * 1024) throw Error('Maximum encoded frame: 10 MiB.')
      return data
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(Error('File read failed'))
      reader.onload = () => resolve(String(reader.result))
      reader.readAsDataURL(file)
    })
  } finally {
    bitmap.close()
  }
}
