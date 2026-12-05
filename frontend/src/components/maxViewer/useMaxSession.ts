import { useEffect, useState } from 'react'
import { readMaxSession, saveMaxSession, type MaxSessionRecord, type MaxSessionState } from '../../lib/maxSession'

const SAVE_DELAY_MS = 400

export interface MaxSession {
  /** The saved result from an earlier visit, until it is restored, discarded or replaced. */
  offer: MaxSessionRecord | null
  failed: boolean
  dismiss: () => void
}

/** Saves the shown single Max result (debounced) and offers the saved one once after a reload. */
export function useMaxSession(files: MaxSessionState | null): MaxSession {
  const [offer, setOffer] = useState<MaxSessionRecord | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    readMaxSession().then(record => { if (active) setOffer(record) }, () => { /* Browser storage may be unavailable. */ })
    return () => { active = false }
  }, [])
  const { layout, sheet, original, alignment, edited } = files ?? {}
  useEffect(() => {
    if (!layout || !sheet) return
    const timer = window.setTimeout(() => {
      // The stored result is about to be replaced, so the earlier one is no longer on offer.
      setOffer(null)
      saveMaxSession({ layout, sheet, original, alignment, edited }).then(() => setFailed(false), () => setFailed(true))
    }, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [layout, sheet, original, alignment, edited])
  return { offer: sheet ? null : offer, failed, dismiss: () => setOffer(null) }
}
