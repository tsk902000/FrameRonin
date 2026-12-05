import { useCallback, useState } from 'react'
import { message } from 'antd'
import { frameFingerprint, similarFrames, spanSelection, type SimilarMatch } from '../../lib/similarFrames'
import type { VideoMatteMode } from '../../lib/videoMatte'
import { format, type VideoFramesCopy } from './videoFramesCopy'

interface Frame {
  blob: Blob
}

export interface SimilarFrameTools {
  similar: SimilarMatch[] | null
  ignoreNear: boolean
  setIgnoreNear: (value: boolean) => void
  busy: boolean
  identify: () => Promise<void>
  selectSpan: (index: number) => void
}

/** Similar-frame analysis bound to one extracted frame list; results are dropped when the frames change. */
export function useSimilarFrames(frames: readonly Frame[], setSelected: (selected: boolean[]) => void, copy: VideoFramesCopy): SimilarFrameTools {
  const [result, setResult] = useState<{ frames: readonly Frame[]; matches: SimilarMatch[] } | null>(null)
  const [ignoreNear, setIgnoreNear] = useState(true)
  const [busy, setBusy] = useState(false)
  const similar = result?.frames === frames ? result.matches : null
  const identify = useCallback(async () => {
    if (frames.length < 2) { message.warning(copy.needTwo); return }
    setBusy(true)
    try {
      const prints = await Promise.all(frames.map(frame => frameFingerprint(frame.blob)))
      setResult({ frames, matches: similarFrames(prints, ignoreNear) })
      message.success(format(copy.done, { n: frames.length }))
    } catch (cause) {
      message.error(copy.failed + (cause instanceof Error ? ': ' + cause.message : ''))
    } finally { setBusy(false) }
  }, [copy, frames, ignoreNear])
  const selectSpan = useCallback((index: number) => {
    const near = similar?.[index]
    if (near) setSelected(spanSelection(frames.length, index, near.match))
  }, [frames.length, setSelected, similar])
  return { similar, ignoreNear, setIgnoreNear, busy, identify, selectSpan }
}

export interface MatteModeState {
  mode: VideoMatteMode
  setMode: (mode: VideoMatteMode) => void
  edge: number
  setEdge: (edge: number) => void
}

export function useMatteMode(): MatteModeState {
  const [mode, setMode] = useState<VideoMatteMode>('continuous')
  const [edge, setEdge] = useState(0)
  return { mode, setMode, edge, setEdge }
}
