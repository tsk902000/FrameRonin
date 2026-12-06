import { useCallback, useEffect, useState } from 'react'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import type { SequenceResultArchive } from '../../lib/sequenceResultArchive'
import { originalVersionFrames, type ResultVersion } from '../../lib/sequenceVersions'

type View = SequenceResultArchive['view']

export interface DualSheet {
  file: File
  original?: File
  columns: number
  rows: number
  version: number
  archiveView?: View
}

/** One result offered by the continue-from-frame picker. */
export interface ContinueSource {
  id: number
  label: string
  cutout: readonly SequenceFrame[]
  /** Original-background frames in the same order; undefined when the result has no separate original. */
  original?: () => Promise<SequenceFrame[]>
}

export interface DualResult {
  /** The result has a separate original-background version. */
  available: boolean
  requested: ResultVersion
  /** Version actually shown (the cutout until the original frames are read). */
  shown: ResultVersion
  frames: SequenceFrame[]
  loading: boolean
  error: string
  /** Remounts the editor when the version changes. */
  editorKey: string
  initialView?: View
  name: string
  select: (version: ResultVersion, view: View) => void
  change: (frames: SequenceFrame[]) => void
  sources: (variants: readonly { sheet: DualSheet; frames: SequenceFrame[] }[]) => ContinueSource[]
}

/** Original-background versions are kept for at most this many results. */
const MAX_KEPT = 20

function withEntry(map: ReadonlyMap<number, SequenceFrame[]>, key: number, frames: SequenceFrame[]): ReadonlyMap<number, SequenceFrame[]> {
  const next = new Map(map)
  next.delete(key)
  next.set(key, frames)
  while (next.size > MAX_KEPT) next.delete(next.keys().next().value!)
  return next
}

const distinct = (sheet: DualSheet) => !!sheet.original && sheet.original !== sheet.file

/**
 * Cutout and original-background versions of the open result side by side: the original frames are read
 * from the untouched sheet in the cutout's order and timing, then edited independently.
 */
export function useDualResult(sheet: DualSheet | null, cutout: SequenceFrame[], changeCutout: (frames: SequenceFrame[]) => void): DualResult {
  const [requested, setRequested] = useState<ResultVersion>('cutout')
  const [originals, setOriginals] = useState<ReadonlyMap<number, SequenceFrame[]>>(() => new Map())
  const [failed, setFailed] = useState<{ version: number; message: string } | null>(null)
  const [carried, setCarried] = useState<{ version: number; view: View } | null>(null)
  const version = sheet?.version ?? -1
  const available = !!sheet && distinct(sheet)
  const stored = originals.get(version)
  const wanted = available && requested === 'original'
  const needLoad = wanted && !stored && failed?.version !== version
  useEffect(() => {
    if (!needLoad || !sheet?.original) return
    let cancelled = false
    originalVersionFrames(sheet.original, sheet.columns, sheet.rows, cutout).then(
      frames => { if (!cancelled) setOriginals(previous => withEntry(previous, sheet.version, frames)) },
      cause => { if (!cancelled) setFailed({ version: sheet.version, message: cause instanceof Error ? cause.message : String(cause) }) },
    )
    return () => { cancelled = true }
  }, [needLoad, sheet, cutout])
  const shown: ResultVersion = wanted && stored ? 'original' : 'cutout'
  const select = useCallback((next: ResultVersion, view: View) => {
    setRequested(next)
    setCarried({ version, view })
    setFailed(null)
  }, [version])
  const change = useCallback((frames: SequenceFrame[]) => {
    if (shown === 'original') setOriginals(previous => withEntry(previous, version, frames))
    else changeCutout(frames)
  }, [shown, version, changeCutout])
  const sources = useCallback((variants: readonly { sheet: DualSheet; frames: SequenceFrame[] }[]) => variants.map((variant, index): ContinueSource => {
    const { sheet: item, frames } = variant
    const edited = originals.get(item.version)
    const load = edited ? () => Promise.resolve(edited)
      : distinct(item) ? () => originalVersionFrames(item.original!, item.columns, item.rows, frames) : undefined
    return { id: item.version, label: `${index + 1}. ${(item.original ?? item.file).name}`, cutout: frames, original: load }
  }), [originals])
  return {
    available, requested: available ? requested : 'cutout', shown, frames: shown === 'original' ? stored! : cutout,
    loading: needLoad, error: failed?.version === version ? failed.message : '',
    editorKey: `${version}-${shown}`, initialView: carried?.version === version ? carried.view : sheet?.archiveView,
    name: sheet ? (shown === 'original' ? sheet.original!.name : sheet.file.name) : '',
    select, change, sources,
  }
}
