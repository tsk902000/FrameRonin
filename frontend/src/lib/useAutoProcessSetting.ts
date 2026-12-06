import { useCallback, useState } from 'react'

const KEY = 'frameronin-sequence-auto-process'

function load(): boolean {
  try { return localStorage.getItem(KEY) === 'on' } catch { return false }
}

/** Remembered Free Sequence "Automatic post-processing" choice; off unless turned on. */
export function useAutoProcessSetting(): [boolean, (value: boolean) => void] {
  const [enabled, setEnabled] = useState(load)
  const change = useCallback((value: boolean) => {
    setEnabled(value)
    try { localStorage.setItem(KEY, value ? 'on' : 'off') } catch { /* The choice still applies for this session. */ }
  }, [])
  return [enabled, change]
}
