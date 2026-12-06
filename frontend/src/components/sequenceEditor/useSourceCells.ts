import { useEffect, useState } from 'react'
import { readSequenceSheet } from '../../lib/sequenceFrames'
import { frameImage } from '../../lib/sequenceFrameOps'
import type { SequenceSource } from './EffectCutoutPanel'

export interface SourceCells {
  /** Cell images of the source sheet in reading order; empty until read. */
  images: ImageData[]
  error: string
}

/** Reads the cells of the untouched source sheet once per source file and grid. */
export function useSourceCells(source: SequenceSource | undefined): SourceCells {
  const [state, setState] = useState<{ file?: File; images: ImageData[]; error: string }>({ images: [], error: '' })
  const file = source?.file
  const columns = source?.columns ?? 1
  const rows = source?.rows ?? 1
  useEffect(() => {
    if (!file) return
    let cancelled = false
    readSequenceSheet(file, columns, rows).then(
      list => { if (!cancelled) setState({ file, images: list.map(frameImage), error: '' }) },
      cause => { if (!cancelled) setState({ file, images: [], error: cause instanceof Error ? cause.message : String(cause) }) },
    )
    return () => { cancelled = true }
  }, [file, columns, rows])
  return state.file === file ? state : { images: [], error: '' }
}
