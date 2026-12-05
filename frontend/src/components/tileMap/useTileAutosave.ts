import { useEffect, useState } from 'react'
import { clearTileAutosave, readTileAutosave, writeTileAutosave, type TileAutosave } from '../../lib/tileAutosave'
import { saveTileMapProject, type TileMapDocument } from '../../lib/tileMapProject'

const AUTOSAVE_DELAY_MS = 700

export interface TileAutosaveState {
  /** A previous session's project waiting for restore or discard. */
  offer?: TileAutosave
  failed: boolean
  /** Close the offer after it has been restored; autosaving resumes. */
  dismiss: () => void
  /** Delete the offered autosave; autosaving resumes. */
  discard: () => Promise<void>
}

/**
 * Debounced autosave of the working project to IndexedDB. Saving starts only once any earlier
 * autosave has been restored or discarded, so an unanswered offer is never overwritten, even
 * while the user imports an atlas or opens another project in the meantime.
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
