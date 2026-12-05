import { useState } from 'react'

import { useAgentImageSession } from '../agentImage/context'

import { decodeBoundedRaster } from './rasterDimensions'

export type Region = 'ap-southeast-1' | 'cn-beijing'
export type StudioCredentials = { token: string; apiKey: string; region: Region; workspace: string }
export function useStudioCredentials() {
  const { connection } = useAgentImageSession()
  return useState<StudioCredentials>({ token: connection.token, apiKey: '', region: 'ap-southeast-1', workspace: '' })
}
export function destination(c: Pick<StudioCredentials, 'region' | 'workspace'>) {
  if (c.workspace) return 'https://' + c.workspace + '.' + c.region + '.maas.aliyuncs.com'
  return c.region === 'ap-southeast-1' ? 'https://dashscope-intl.aliyuncs.com' : 'https://dashscope.aliyuncs.com'
}
export function canConnect(c: StudioCredentials, cloud: boolean) {
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
    !!c.token.trim() &&
    (!cloud ||
      (!!c.apiKey.trim() && /^([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])?$/.test(c.workspace) && c.workspace.length <= 63))
  )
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
  cloud: boolean,
  signal?: AbortSignal,
) {
  if (!canConnect(credentials, cloud)) throw Error('Check the local token and provider settings.')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-FrameRonin-Image-Agent-Token': credentials.token.trim(),
  }
  if (cloud) headers['X-Model-Studio-Key'] = credentials.apiKey.trim()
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
    throw Error('Start the local FrameRonin backend.')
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
