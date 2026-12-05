import type { SequenceResultArchive } from '../lib/sequenceResultArchive'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, InputNumber } from 'antd'
import { defaultSequenceOutput, sequenceOutput, type SequenceGrid } from '../lib/sequenceOutput'
import { useLanguage } from '../i18n/context'
import { sequenceArchive, sequenceAtlas, sequenceGif, type SequenceFrame } from '../lib/sequenceFrames'

import { sequenceCopy } from '../i18n/sequenceFrames'

export function SequenceFrameEditor({ frames, change, name, initialColumns, initialView, onViewChange, gifLoopCount, outputSettings = defaultSequenceOutput, changeOutput }: {
  initialView?: SequenceResultArchive['view']
  onViewChange?: (view: SequenceResultArchive['view']) => void
  outputSettings?: typeof defaultSequenceOutput
  changeOutput?: (settings: typeof defaultSequenceOutput) => void
  frames: SequenceFrame[]
  change: (frames: SequenceFrame[]) => void
  name: string
  gifLoopCount?: number | null
  initialColumns?: number
}) {
  const { lang } = useLanguage()
  const labels = sequenceCopy[lang]
  const [selected, setSelected] = useState(initialView?.index ?? 0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [preferredColumns, setPreferredColumns] = useState(initialView?.columns ?? initialColumns ?? Math.ceil(Math.sqrt(frames.length)))
  const columns = Math.min(preferredColumns, frames.length)
  const preview = useRef<HTMLCanvasElement>(null)
  const index = Math.min(selected, frames.length - 1)
  useEffect(() => {
    onViewChange?.({ index, columns })
  }, [onViewChange, index, columns])
  const { grid, cell, aa } = outputSettings
  const output = useMemo(() => sequenceOutput(frames, grid, cell, aa), [frames, grid, cell, aa])
  const current = output[index]
  const words = lang === 'zh' ? ['输出抗锯齿', '输出像素网格', '关闭', '从首帧检测', '手动', '网格边长'] :
    lang === 'ja' ? ['出力アンチエイリアス', '出力ピクセルグリッド', 'オフ', '先頭コマから検出', '手動', 'セルの辺長'] :
    ['Output anti-aliasing', 'Output pixel grid', 'Off', 'Detect from first frame', 'Manual', 'Cell size']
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
    next.splice(index + offset, 0, frames[index])
    change(next)
    setSelected(index + offset)
  }
  function copyError(cause: unknown) {
    return labels.failure + (cause instanceof Error ? ' (' + cause.message + ')' : '')
  }
  async function download(format: 'gif' | 'png' | 'zip') {
    setError('')
    try {
      const blob = format === 'gif' ? sequenceGif(output, gifLoopCount === null ? -1 : gifLoopCount) : format === 'png' ? await sequenceAtlas(output, columns) : await sequenceArchive(output, columns, gifLoopCount)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = name.replace(/\.[^.]+$/, '') + '-sequence.' + format
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) { setError(copyError(cause)) }
  }
  return <Flex vertical gap={8} align="start">
    {changeOutput && <Flex gap={12} align="center" wrap="wrap">
      <Checkbox checked={aa} onChange={e => changeOutput({ ...outputSettings, aa: e.target.checked })}>{words[0]}</Checkbox>
      <label>{words[1]} <select value={grid} onChange={e => changeOutput({ ...outputSettings, grid: e.target.value as SequenceGrid })}>
        <option value="off">{words[2]}</option><option value="auto">{words[3]}</option><option value="manual">{words[4]}</option>
      </select></label>
      {grid === 'manual' && <label>{words[5]} <InputNumber aria-label={words[5]} min={1} max={64} precision={0} value={cell} onChange={v => v && changeOutput({ ...outputSettings, cell: Math.max(1, Math.min(64, v)) })} /></label>}
      <span>{current.canvas.width} × {current.canvas.height} px</span>
    </Flex>}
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
