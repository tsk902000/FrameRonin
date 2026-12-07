import { useEffect, useRef } from 'react'
import { parseSettingsJson, settingsJson, type MapStitchSettings } from '../../lib/mapStitchSettings'

/** Per-browser Map Stitch 2.0 preferences, stored as the settings JSON (which never holds the connection token). */
export const PREFS_KEY = 'spritebook.mapStitch2.settings'

export function readStoredSettings(fallback: MapStitchSettings): MapStitchSettings | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    return raw ? parseSettingsJson(raw, fallback) : null
  } catch {
    // Unreadable or foreign data is ignored; the editor starts from its defaults.
    return null
  }
}

function writeStoredSettings(json: string): void {
  try {
    localStorage.setItem(PREFS_KEY, json)
  } catch {
    // Preferences are a convenience; the editor keeps working without storage.
  }
}

/**
 * Remember layer prompts, view, queue prompt, overlap, concurrency and the memory guard across visits.
 * Stored preferences are applied once when the editor opens in 2.0; switching to 2.0 later keeps the current
 * settings and starts remembering them.
 */
export function useStitchPrefs(active: boolean, current: MapStitchSettings, apply: (settings: MapStitchSettings) => void): void {
  const hydrated = useRef(false)
  const openedActive = useRef(active)
  const currentRef = useRef(current)
  const applyRef = useRef(apply)
  useEffect(() => {
    currentRef.current = current
    applyRef.current = apply
  })
  const json = settingsJson(current)

  // Declared before the hydration effect so the defaults of the first render never overwrite stored preferences.
  useEffect(() => {
    if (active && hydrated.current) writeStoredSettings(json)
  }, [active, json])

  useEffect(() => {
    if (hydrated.current) return
    hydrated.current = true
    if (!openedActive.current) return
    const stored = readStoredSettings(currentRef.current)
    if (stored) applyRef.current(stored)
  }, [])
}
