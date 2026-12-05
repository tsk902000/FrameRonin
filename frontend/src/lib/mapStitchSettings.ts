import type { ImageAgent } from '../api'
import { canvasToBlob, isRecord, loadImageFile, numberOr, type ExpandSplit, type LoadedImage } from './mapStitchCore'
import { findMapStyle, type MapAspect } from './mapStylePresets'
import type { LayerPromptSettings } from './mapTileLayers'
import { readMapView, type MapView } from './mapView'

export const SETTINGS_SCOPE = 'map-stitch-settings'
export const CONCURRENCY_OPTIONS = [1, 2, 3, 4] as const
/** Memory guard limits for auto expansion, in MB of decoded RGBA pixels. */
export const MEMORY_LIMIT_MIN_MB = 128
export const MEMORY_LIMIT_MAX_MB = 16384
export const MEMORY_LIMIT_STEP_MB = 128
export const DEFAULT_MEMORY_LIMIT_MB = 2048
/** Version 2 added the memory guard; version 1 files read with it switched off. */
const SETTINGS_VERSION = 2
const MAX_TEXT = 4000

/** Generation settings that can be shared separately from a map. Never holds the local connection token. */
export interface MapStitchSettings {
  provider: ImageAgent
  queuePrompt: string
  styleId: string
  view: MapView
  aspect: MapAspect
  layerPrompts: LayerPromptSettings
  concurrency: number
  expandSplit: ExpandSplit
  horizontalOverlapPercent: number
  verticalOverlapPercent: number
  memoryGuard: boolean
  memoryLimitMb: number
}

export function settingsJson(settings: MapStitchSettings): string {
  return JSON.stringify({ version: SETTINGS_VERSION, scope: SETTINGS_SCOPE, ...settings }, null, 2)
}

/** Clamp a memory limit to the allowed range and step. */
export function clampMemoryLimitMb(value: unknown, fallback: number = DEFAULT_MEMORY_LIMIT_MB): number {
  const mb = numberOr(value, fallback)
  const stepped = Math.round(mb / MEMORY_LIMIT_STEP_MB) * MEMORY_LIMIT_STEP_MB
  return Math.max(MEMORY_LIMIT_MIN_MB, Math.min(MEMORY_LIMIT_MAX_MB, stepped))
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : fallback
}

function percent(value: unknown, fallback: number): number {
  return Math.max(0, Math.min(50, Math.round(numberOr(value, fallback))))
}

/** Validate an imported settings file. Unknown keys (including any token or API key) are ignored. */
export function parseSettingsJson(raw: string, fallback: MapStitchSettings): MapStitchSettings {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('设置文件不是有效的 JSON')
  }
  if (!isRecord(data) || data.scope !== SETTINGS_SCOPE || (data.version !== 1 && data.version !== SETTINGS_VERSION)) throw new Error('不是地图拼接设置文件')
  // Version 1 predates the memory guard: it stays off and keeps the current limit.
  const guard = data.version === 1 ? { memoryGuard: false, memoryLimitMb: fallback.memoryLimitMb } : {
    memoryGuard: data.memoryGuard === true,
    memoryLimitMb: clampMemoryLimitMb(data.memoryLimitMb, fallback.memoryLimitMb),
  }
  const prompts = isRecord(data.layerPrompts) ? data.layerPrompts : {}
  const provider = data.provider === 'codex' || data.provider === 'antigravity' || data.provider === 'claude' ? data.provider : fallback.provider
  const concurrency = (CONCURRENCY_OPTIONS as readonly number[]).includes(Number(data.concurrency)) ? Number(data.concurrency) : fallback.concurrency
  return {
    provider,
    queuePrompt: text(data.queuePrompt, fallback.queuePrompt),
    styleId: typeof data.styleId === 'string' && (data.styleId === '' || findMapStyle(data.styleId)) ? data.styleId : fallback.styleId,
    view: data.view === undefined ? fallback.view : readMapView(data.view),
    aspect: data.aspect === '1:1' || data.aspect === '16:9' ? data.aspect : fallback.aspect,
    layerPrompts: {
      include: text(prompts.include, fallback.layerPrompts.include),
      exclude: text(prompts.exclude, fallback.layerPrompts.exclude),
      blackExtra: text(prompts.blackExtra, fallback.layerPrompts.blackExtra),
      surfaceExtra: text(prompts.surfaceExtra, fallback.layerPrompts.surfaceExtra),
    },
    concurrency,
    expandSplit: data.expandSplit === 8 || data.expandSplit === 12 || data.expandSplit === 4 ? data.expandSplit : fallback.expandSplit,
    horizontalOverlapPercent: percent(data.horizontalOverlapPercent, fallback.horizontalOverlapPercent),
    verticalOverlapPercent: percent(data.verticalOverlapPercent, fallback.verticalOverlapPercent),
    ...guard,
  }
}

/** Re-encode an image as JPEG. Returns null when it is already a JPEG. */
export async function jpegVersion(image: LoadedImage, quality: number): Promise<LoadedImage | null> {
  if (image.file.type === 'image/jpeg') return null
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  ctx.drawImage(image.image, 0, 0)
  const blob = await canvasToBlob(canvas, 'image/jpeg', Math.max(0.01, Math.min(1, quality / 100)))
  const name = image.file.name.replace(/\.[^.]+$/, '') + '.jpg'
  return loadImageFile(new File([blob], name, { type: 'image/jpeg' }))
}
