/**
 * Decodes stored project images into canvases for display. Every project reload yields new Blob objects, so decoding
 * is keyed on stable ids (source id, version id, …) instead of Blob identity; the last canvas stays on screen while a
 * new key decodes. Requests never use these canvases.
 */
import { useEffect, useRef, useState } from 'react'
import type { FrameBox } from '../../../lib/reskinProject'
import { composeFrames, loadSheet } from '../../../lib/reskinProjectFrames'

interface Decoded {
  canvas: HTMLCanvasElement | null
  error: unknown
}

/** A stable key for a stored Blob without a separate id (e.g. the effects layer). */
export function blobKey(blob: Blob | undefined): string {
  if (!blob) return ''
  const file = blob instanceof File ? `${blob.name}:${blob.lastModified}` : ''
  return `${blob.size}:${blob.type}:${file}`
}

/** Decode `load()` whenever `key` changes; the latest inputs are read through a ref so identity churn is ignored. */
function useKeyedCanvas(key: string, load: (() => Promise<HTMLCanvasElement>) | null): Decoded {
  const [decoded, setDecoded] = useState<Decoded>({ canvas: null, error: null })
  const latest = useRef(load)
  useEffect(() => { latest.current = load })
  useEffect(() => {
    const run = latest.current
    if (!key || !run) return
    let current = true
    run()
      .then(canvas => { if (current) setDecoded({ canvas, error: null }) })
      .catch(error => { if (current) setDecoded({ canvas: null, error }) })
    return () => { current = false }
  }, [key])
  return key && load ? decoded : { canvas: null, error: null }
}

/** A stored sheet (source or effects layer) as a canvas, or null when absent or not decoded yet. */
export function useSheetCanvas(blob: Blob | undefined, key: string): Decoded {
  return useKeyedCanvas(blob ? key : '', blob ? () => loadSheet(blob) : null)
}

/** Frames drawn at their boxes on a sheet-sized canvas. */
export function useComposedFrames(width: number, height: number, boxes: readonly FrameBox[] | undefined,
  frames: readonly (Blob | null)[] | undefined, key: string): HTMLCanvasElement | null {
  const load = frames && boxes ? () => composeFrames(width, height, boxes, frames) : null
  return useKeyedCanvas(load ? `${key}:${width}x${height}` : '', load).canvas
}
