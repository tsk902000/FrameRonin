import type { ImageAgent } from '../api'

/**
 * Global image-engine preference. Only the agent choice is stored; the local bridge token is a secret
 * and stays in memory, so it is never written to storage or to exported files.
 */
export interface ImageEngineSettings {
  provider: ImageAgent
}

export const ENGINE_SETTINGS_FORMAT = 'spritebook-image-engine/1'
const STORAGE_KEY = 'spritebook-image-engine'
const MAX_SETTINGS_BYTES = 16 * 1024
const AGENTS: readonly ImageAgent[] = ['codex', 'antigravity', 'claude']
export const DEFAULT_ENGINE_SETTINGS: ImageEngineSettings = { provider: 'codex' }

function isAgent(value: unknown): value is ImageAgent {
  return typeof value === 'string' && (AGENTS as readonly string[]).includes(value)
}

/** Validates untrusted JSON (storage or an imported file) and returns settings, or throws. */
export function readEngineSettings(value: unknown): ImageEngineSettings {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid image engine settings')
  const record = value as Record<string, unknown>
  if (record.format !== ENGINE_SETTINGS_FORMAT || !isAgent(record.provider)) throw new Error('Invalid image engine settings')
  return { provider: record.provider }
}

export function loadEngineSettings(): ImageEngineSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? readEngineSettings(JSON.parse(raw)) : DEFAULT_ENGINE_SETTINGS
  } catch {
    return DEFAULT_ENGINE_SETTINGS
  }
}

export function saveEngineSettings(settings: ImageEngineSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeEngineSettings(settings))
  } catch {
    /* Private mode or full storage: the choice still applies for this session. */
  }
}

export function serializeEngineSettings(settings: ImageEngineSettings): string {
  return JSON.stringify({ format: ENGINE_SETTINGS_FORMAT, provider: settings.provider }, null, 2)
}

export async function parseEngineSettingsFile(file: File): Promise<ImageEngineSettings> {
  if (file.size > MAX_SETTINGS_BYTES) throw new Error('Image engine settings file is too large')
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new Error('Invalid image engine settings')
  }
  return readEngineSettings(parsed)
}
