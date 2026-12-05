import { useEffect, useMemo, useState } from 'react'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import { exportLoop, loopPlaylist, type LoopRange } from '../../lib/sequenceSelection'

export interface Playback {
  /** Frame on screen: the playlist position while playing, otherwise the cursor. */
  index: number
  playing: boolean
  rate: number
  /** Editor frame indices in playback order (selected frames, loop repeats included). */
  order: number[]
  setRate: (rate: number) => void
  setCursor: (index: number) => void
  toggle: () => void
}

/** Cursor and playback over the selected frames, honouring the loop range, frame delays and playback rate. */
export function usePlayback(frames: readonly SequenceFrame[], selected: readonly number[], loop: LoopRange | null, initialIndex = 0): Playback {
  const [cursor, setCursor] = useState(initialIndex)
  const [playing, setPlaying] = useState(false)
  const [playPos, setPlayPos] = useState(0)
  const [rate, setRate] = useState(1)
  const order = useMemo(() => loopPlaylist(selected.length, exportLoop(loop, selected)).map(p => selected[p]!), [loop, selected])
  const index = playing && order.length ? order[playPos % order.length]! : Math.min(Math.max(0, cursor), frames.length - 1)
  const delay = frames[index]?.delay
  useEffect(() => {
    if (!playing || !order.length || delay === undefined) return
    const timer = window.setTimeout(() => setPlayPos(p => (p + 1) % order.length), Math.max(10, delay / rate))
    return () => clearTimeout(timer)
  }, [delay, order, playing, playPos, rate])
  function toggle() {
    if (playing) { setCursor(index); setPlaying(false); return }
    setPlayPos(Math.max(0, order.indexOf(index)))
    setPlaying(order.length > 0)
  }
  return { index, playing, rate, order, setRate, setCursor, toggle }
}
