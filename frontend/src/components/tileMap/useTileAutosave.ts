import { useEffect, useState } from 'react'
import { clearTileAutosave, readTileAutosave, writeTileAutosave, type TileAutosave } from '../../lib/tileAutosave'
import { saveTileMapProject, type TileMapDocument } from '../../lib/tileMapProject'

const AUTOSAVE_DELAY_MS = 700

export interface TileAutosaveState {
  /** A previous session's project waiting for restore or discard. */
  offer?: TileAutosave
  failed: boolean
  dismiss: () => void
  discard: () => Promise<void>
}

/**
 * Debounced autosave of the working project to IndexedDB. Saving starts once any earlier autosave
 * has been restored or dismissed, so an unanswered offer is never overwritten.
 */
export function useTileAutosave(doc: TileMapDocument, atlas: File | undefined): TileAutosaveState {
  const [offer, setOffer] = useState<TileAutosave>()
  const [checked, setChecked] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    void readTileAutosave().then(entry => {
      if (!alive) return
      setOffer(entry)
      setChecked(true)
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!checked || offer || !atlas) return
    const timer = window.setTimeout(() => {
      saveTileMapProject(doc, atlas).then(writeTileAutosave).then(() => setFailed(false), () => setFailed(true))
    }, AUTOSAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [checked, offer, atlas, doc])

  return {
    offer,
    failed,
    dismiss: () => setOffer(undefined),
    discard: async () => {
      setOffer(undefined)
      try {
        await clearTileAutosave()
      } catch {
        setFailed(true)
      }
    },
  }
}
