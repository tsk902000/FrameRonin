import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Flex, Select, Typography } from 'antd'
import { CELL, clipFrame, FPS_PRESETS, viewerClips } from './maxViewerUtils'
import { fillCopy, type MaxViewerCopy } from './maxViewerCopy'

const ALL = -1

export interface MaxSequencePlayerProps {
  image: ImageData
  background: string
  copy: MaxViewerCopy
}

/** Plays the standard Max action clips (one action or all of them in turn) at a preset frame rate. */
export function MaxSequencePlayer({ image, background, copy }: MaxSequencePlayerProps) {
  const clips = useMemo(() => viewerClips(image.width, image.height), [image.width, image.height])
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
  const frame = clipFrame(clips, clip === ALL ? null : clip, tick)
  useEffect(() => {
    if (!playing || !clips.length) return
    const timer = window.setInterval(() => setTick(value => value + 1), 1000 / fps)
    return () => clearInterval(timer)
  }, [playing, fps, clips.length])
  useEffect(() => {
    const context = target.current?.getContext('2d')
    if (!context || !frame) return
    context.clearRect(0, 0, CELL, CELL)
    context.imageSmoothingEnabled = false
    context.drawImage(sheet, frame.x, frame.y, CELL, CELL, 0, 0, CELL, CELL)
  }, [sheet, frame])
  if (!clips.length) return null
  return <Flex vertical gap={6}>
    <Typography.Text strong>{copy.sequence}{frame ? ` · ${clips[frame.clip]!.label}` : ''}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <Select aria-label={copy.action} size="small" value={clip} style={{ width: 200 }} onChange={value => { setClip(value); setTick(0) }}
        options={[{ value: ALL, label: copy.allActions }, ...clips.map((item, index) => ({ value: index, label: `${index + 1}. ${item.label}` }))]} />
      <Select aria-label={copy.fps} size="small" value={fps} style={{ width: 120 }} onChange={setFps}
        options={FPS_PRESETS.map(value => ({ value, label: fillCopy(copy.fpsOption, { n: value }) }))} />
      <Button size="small" onClick={() => setPlaying(!playing)}>{playing ? copy.pause : copy.play}</Button>
    </Flex>
    <canvas ref={target} width={CELL} height={CELL} aria-label={copy.sequence} data-frame={frame ? `${frame.x},${frame.y}` : ''}
      style={{ width: CELL * 3, height: CELL * 3, imageRendering: 'pixelated', background, borderRadius: 4 }} />
  </Flex>
}
