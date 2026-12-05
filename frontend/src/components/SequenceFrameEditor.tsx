import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, InputNumber } from 'antd'
import { useLanguage } from '../i18n/context'
import { sequenceArchive, sequenceAtlas, sequenceGif, type SequenceFrame } from '../lib/sequenceFrames'

import { sequenceCopy } from '../i18n/sequenceFrames'

export function SequenceFrameEditor({ frames, change, name, initialColumns, gifLoopCount }: {
  frames: SequenceFrame[]
  change: (frames: SequenceFrame[]) => void
  name: string
  gifLoopCount?: number | null
  initialColumns?: number
}) {
  const { lang } = useLanguage()
  const labels = sequenceCopy[lang]
  const [selected, setSelected] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [preferredColumns, setPreferredColumns] = useState(initialColumns ?? Math.ceil(Math.sqrt(frames.length)))
  const columns = Math.min(preferredColumns, frames.length)
  const preview = useRef<HTMLCanvasElement>(null)
  const index = Math.min(selected, frames.length - 1)
  const current = frames[index]
  useEffect(() => {
    const target = preview.current
    if (!target || !current) return
    target.width = current.canvas.width
    target.height = current.canvas.height
    target.getContext('2d')!.drawImage(current.canvas, 0, 0)
  }, [current])
  useEffect(() => {
    if (!playing || !current) return
    const timer = window.setTimeout(() => setSelected((index + 1) % frames.length), current.delay)
    return () => clearTimeout(timer)
  }, [current, frames.length, index, playing])
  if (!current) return null
  function move(offset: number) {
    const next = [...frames]
    next.splice(index, 1)
    next.splice(index + offset, 0, current)
    change(next)
    setSelected(index + offset)
  }
  function copyError(cause: unknown) {
    return labels.failure + (cause instanceof Error ? ' (' + cause.message + ')' : '')
  }
  async function download(format: 'gif' | 'png' | 'zip') {
    setError('')
    try {
      const blob = format === 'gif' ? sequenceGif(frames, gifLoopCount === null ? -1 : gifLoopCount) : format === 'png' ? await sequenceAtlas(frames, columns) : await sequenceArchive(frames, columns, gifLoopCount)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = name.replace(/\.[^.]+$/, '') + '-sequence.' + format
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) { setError(copyError(cause)) }
  }
  return <Flex vertical gap={8} align="start">
    <canvas ref={preview} aria-label={labels.frame + ' ' + (index + 1)} style={{ maxWidth: '100%', maxHeight: 200, imageRendering: 'pixelated' }} />
    <Flex gap={8} align="center" wrap="wrap">
      <Button onClick={() => setPlaying(!playing)}>{playing ? labels.stop : labels.play}</Button>
      <label>{labels.frame} <InputNumber aria-label={labels.frame} disabled={playing} min={1} max={frames.length} precision={0} value={index + 1} onChange={v => v && setSelected(Math.min(frames.length, Math.max(1,v)) - 1)} /> / {frames.length}</label>
      <label>{labels.delay} <InputNumber aria-label={labels.delay} disabled={playing} min={10} max={655350} step={10} precision={0} value={current.delay} onChange={v => v && change(frames.map((f,i) => i === index ? {...f, delay: Math.max(10, Math.min(655350, Math.round(v / 10) * 10))} : f))} /></label>
    </Flex>
    <Flex gap={8} wrap="wrap">
      <Button disabled={playing || index === 0} onClick={() => move(-1)}>{labels.left}</Button>
      <Button disabled={playing || index === frames.length - 1} onClick={() => move(1)}>{labels.right}</Button>
      <Button disabled={playing || frames.length === 1} onClick={() => change(frames.filter((_,i) => i !== index))}>{labels.remove}</Button>
      <label>{labels.columns} <InputNumber aria-label={labels.columns} min={1} max={frames.length} precision={0} value={columns}
        onChange={value => value && setPreferredColumns(Math.max(1, Math.min(frames.length, value)))} /></label>
      <Button onClick={() => download('gif')}>{labels.gif}</Button><Button onClick={() => download('png')}>{labels.png}</Button>
      <Button onClick={() => download('zip')}>{labels.zip}</Button>
    </Flex>
    {error && <Alert type="error" title={error} />}
  </Flex>
}
