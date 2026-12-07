import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Flex, Select, Typography } from 'antd'
import { CELL, clipFrame, FPS_PRESETS, viewerClips, withoutBlankFrames, type ViewerClip } from './maxViewerUtils'
import { fillCopy, type MaxViewerCopy } from './maxViewerCopy'

const ALL = -1
/** Largest on-screen side of the preview frame. */
const PREVIEW_BOX = CELL * 3

export interface MaxSequencePlayerProps {
  image: ImageData
  background: string
  copy: MaxViewerCopy
  /** Clips with their own rectangles and durations; defaults to the standard Max map for the sheet size. */
  clips?: readonly ViewerClip[]
}

/** Plays action clips (one action or all of them in turn) at a preset frame rate or at each frame's own duration, skipping empty cells. */
export function MaxSequencePlayer({ image, background, copy, clips: given }: MaxSequencePlayerProps) {
  const clips = useMemo(() => withoutBlankFrames(given ?? viewerClips(image.width, image.height), image), [given, image])
  const timed = clips.length > 0 && clips.every(item => item.frames.every(frame => frame.duration !== undefined))
  const [clip, setClip] = useState(ALL)
  const [fps, setFps] = useState<number>(8)
  const [playing, setPlaying] = useState(true)
  const [tick, setTick] = useState(0)
  const target = useRef<HTMLCanvasElement>(null)
  const sheet = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.putImageData(image, 0, 0)
    return canvas
  }, [image])
  const frame = clipFrame(clips, clip === ALL || clip >= clips.length ? null : clip, tick)
  const delay = frame && timed ? frame.duration! * 1000 : 1000 / fps
  useEffect(() => {
    if (!playing || !clips.length) return
    const timer = window.setTimeout(() => setTick(value => value + 1), delay)
    return () => clearTimeout(timer)
  }, [playing, delay, tick, clips.length])
  useEffect(() => {
    const canvas = target.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || !frame) return
    canvas.width = frame.width
    canvas.height = frame.height
    context.imageSmoothingEnabled = false
    context.drawImage(sheet, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height)
  }, [sheet, frame])
  if (!clips.length) return <Flex gap={8} align="center" wrap="wrap">
    <Button size="small" disabled aria-label={copy.unsupported}>{copy.play}</Button>
    <Typography.Text type="secondary" role="note">{copy.unsupported}</Typography.Text>
  </Flex>
  const scale = frame ? PREVIEW_BOX / Math.max(frame.width, frame.height) : 1
  return <Flex vertical gap={6}>
    <Typography.Text strong>{copy.sequence}{frame ? ` · ${clips[frame.clip]!.label}` : ''}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <Select aria-label={copy.action} size="small" value={clip} style={{ width: 200 }} onChange={value => { setClip(value); setTick(0) }}
        options={[{ value: ALL, label: copy.allActions }, ...clips.map((item, index) => ({ value: index, label: `${index + 1}. ${item.label}` }))]} />
      {timed ? <Typography.Text type="secondary">{copy.durations}</Typography.Text>
        : <Select aria-label={copy.fps} size="small" value={fps} style={{ width: 120 }} onChange={setFps}
          options={FPS_PRESETS.map(value => ({ value, label: fillCopy(copy.fpsOption, { n: value }) }))} />}
      <Button size="small" onClick={() => setPlaying(!playing)}>{playing ? copy.pause : copy.play}</Button>
    </Flex>
    <canvas ref={target} width={CELL} height={CELL} aria-label={copy.sequence} data-frame={frame ? `${frame.x},${frame.y}` : ''}
      data-duration={timed && frame ? String(frame.duration) : undefined}
      style={{ width: (frame?.width ?? CELL) * scale, height: (frame?.height ?? CELL) * scale, imageRendering: 'pixelated', background, borderRadius: 4 }} />
  </Flex>
}
