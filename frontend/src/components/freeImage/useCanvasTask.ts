import { useRef, useState } from 'react'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'

export interface CanvasTask {
  busy: boolean
  error: string
  setError: (error: string) => void
  /** Runs one canvas operation at a time and shows its failure as the canvas error. */
  run: (action: () => Promise<void>) => Promise<void>
}

export function useCanvasTask(): CanvasTask {
  const { lang } = useLanguage()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function run(action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (e) {
      const text = e instanceof Error ? e.message : String(e)
      setError(text === 'ERR_PERFECT_PIXEL_GRID' ? canvasText(lang, 'noGrid') : text)
    }
    finally { lock.current = false; setBusy(false) }
  }
  return { busy, error, setError, run }
}
