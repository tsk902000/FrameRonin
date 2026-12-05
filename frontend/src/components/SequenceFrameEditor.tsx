import type { SequenceResultArchive } from '../lib/sequenceResultArchive'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, Checkbox, Flex, InputNumber } from 'antd'
import { defaultSequenceOutput, sequenceOutput, type SequenceGrid } from '../lib/sequenceOutput'
import { useLanguage } from '../i18n/context'
import { sequenceArchive, sequenceAtlas, sequenceGif, type SequenceFrame } from '../lib/sequenceFrames'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { useImageStash } from '../stash/context'
import { handOffToSheetPro } from '../lib/sheetProHandoff'
import { exportLoop, loopPlaylist, type LoopRange } from '../lib/sequenceSelection'
import { fill, sequenceEditorCopy } from './sequenceEditor/sequenceEditorCopy'
import { useFrameSelection } from './sequenceEditor/useFrameSelection'
import { FrameStrip, SelectionTools } from './sequenceEditor/FrameStrip'
import { PreviewStage } from './sequenceEditor/PreviewStage'
import { ResultAdjustments } from './sequenceEditor/ResultAdjustments'
import type { SequenceSource } from './sequenceEditor/EffectCutoutPanel'
import { errorText, trimHistory } from './sequenceEditor/editorUtils'

export interface SequenceFrameEditorProps {
  frames: SequenceFrame[]
  change: (frames: SequenceFrame[]) => void
  name: string
  initialView?: SequenceResultArchive['view']
  onViewChange?: (view: SequenceResultArchive['view']) => void
  outputSettings?: typeof defaultSequenceOutput
  changeOutput?: (settings: typeof defaultSequenceOutput) => void
  gifLoopCount?: number | null
  initialColumns?: number
  /** Untouched source sheet of a Free Sequence result; enables the effect cutout. */
  source?: SequenceSource
  /** Opens Sheet Pro after the current sheet was handed off to it. */
  onOpenSheetPro?: () => void
}

/** Busy flag, visible error and a single-flight runner for heavy pixel tasks. */
function useTaskRunner(failure: string) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const run = useCallback((task: () => void | Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    void (async () => {
      try {
        await new Promise<void>(resolve => window.setTimeout(resolve, 16))
        await task()
      } catch (cause) { setError(errorText(failure, cause)) }
      finally { lock.current = false; setBusy(false) }
    })()
  }, [failure])
  return { busy, error, setError, run }
}

function OutputSettings({ settings, change, size, lang }: { settings: typeof defaultSequenceOutput; change: (value: typeof defaultSequenceOutput) => void; size: string; lang: string }) {
  const words = lang === 'zh' ? ['输出抗锯齿', '输出像素网格', '关闭', '从首帧检测', '手动', '网格边长'] :
    lang === 'ja' ? ['出力アンチエイリアス', '出力ピクセルグリッド', 'オフ', '先頭コマから検出', '手動', 'セルの辺長'] :
    ['Output anti-aliasing', 'Output pixel grid', 'Off', 'Detect from first frame', 'Manual', 'Cell size']
  return <Flex gap={12} align="center" wrap="wrap">
    <Checkbox checked={settings.aa} onChange={e => change({ ...settings, aa: e.target.checked })}>{words[0]}</Checkbox>
    <label>{words[1]} <select value={settings.grid} onChange={e => change({ ...settings, grid: e.target.value as SequenceGrid })}>
      <option value="off">{words[2]}</option><option value="auto">{words[3]}</option><option value="manual">{words[4]}</option>
    </select></label>
    {settings.grid === 'manual' && <label>{words[5]} <InputNumber aria-label={words[5]} min={1} max={64} precision={0} value={settings.cell}
      onChange={v => v && change({ ...settings, cell: Math.max(1, Math.min(64, v)) })} /></label>}
    <span>{size}</span>
  </Flex>
}

export function SequenceFrameEditor({ frames, change, name, initialColumns, initialView, onViewChange, gifLoopCount, outputSettings = defaultSequenceOutput, changeOutput, source, onOpenSheetPro }: SequenceFrameEditorProps) {
  const { lang } = useLanguage()
  const labels = sequenceCopy[lang]
  const copy = sequenceEditorCopy[lang]
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const [cursor, setCursor] = useState(initialView?.index ?? 0)
  const [playing, setPlaying] = useState(false)
  const [playPos, setPlayPos] = useState(0)
  const [rate, setRate] = useState(1)
  const [loop, setLoop] = useState<LoopRange | null>(initialView?.loop ?? null)
  const [history, setHistory] = useState<SequenceFrame[][]>([])
  const { busy, error, setError, run } = useTaskRunner(labels.failure)
  const selection = useFrameSelection(frames, initialView?.excluded)
  const [preferredColumns, setPreferredColumns] = useState(initialView?.columns ?? initialColumns ?? Math.ceil(Math.sqrt(frames.length)))
  const { grid, cell, aa } = outputSettings
  const output = useMemo(() => sequenceOutput(frames, grid, cell, aa), [frames, grid, cell, aa])
  const exportFrames = useMemo(() => output.filter((_, i) => selection.selected[i]), [output, selection.selected])
  const columns = Math.max(1, Math.min(preferredColumns, exportFrames.length))
  const activeLoop = loop && loop.end < frames.length ? loop : null
  const order = useMemo(() => loopPlaylist(selection.indices.length, exportLoop(activeLoop, selection.indices)).map(p => selection.indices[p]!),
    [activeLoop, selection.indices])
  const index = playing && order.length ? order[playPos % order.length]! : Math.min(Math.max(0, cursor), frames.length - 1)
  const current = output[index]
  useEffect(() => {
    onViewChange?.({ index, columns, excluded: selection.excludedIndices, loop: activeLoop })
  }, [onViewChange, index, columns, selection.excludedIndices, activeLoop])
  useEffect(() => {
    if (!playing || !order.length || !current) return
    const timer = window.setTimeout(() => setPlayPos(p => (p + 1) % order.length), Math.max(10, current.delay / rate))
    return () => clearTimeout(timer)
  }, [current, order, playing, playPos, rate])
  if (!current) return null
  const base = name.replace(/\.[^.]+$/, '')
  function commit(next: SequenceFrame[]) {
    const kept = trimHistory([...history, frames])
    setHistory(kept)
    selection.retain([next, ...kept])
    change(next)
  }
  function apply(next: SequenceFrame[]) {
    selection.carryOver(frames, next)
    commit(next)
  }
  function move(offset: number) {
    const next = [...frames]
    next.splice(index, 1)
    next.splice(index + offset, 0, frames[index]!)
    change(next)
    setCursor(index + offset)
  }
  function togglePlay() {
    if (playing) { setCursor(index); setPlaying(false); return }
    setPlayPos(Math.max(0, order.indexOf(index)))
    setPlaying(order.length > 0)
  }
  async function sheetFile() {
    return new File([await sequenceAtlas(exportFrames, columns)], base + '-sequence.png', { type: 'image/png' })
  }
  async function download(format: 'gif' | 'png' | 'zip') {
    setError('')
    try {
      const blob = format === 'gif' ? sequenceGif(exportFrames, gifLoopCount === null ? -1 : gifLoopCount) : format === 'png' ? await sequenceAtlas(exportFrames, columns) : await sequenceArchive(exportFrames, columns, gifLoopCount)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = base + '-sequence.' + format
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) { setError(errorText(labels.failure, cause)) }
  }
  const none = !exportFrames.length
  const locked = playing || busy
  return <Flex vertical gap={8} align="start" style={{ width: '100%' }}>
    {changeOutput && <OutputSettings settings={outputSettings} change={changeOutput} size={`${current.canvas.width} × ${current.canvas.height} px`} lang={lang} />}
    <PreviewStage canvas={current.canvas} label={`${labels.frame} ${index + 1}`} rate={rate} onRate={setRate} copy={copy} />
    <Flex gap={8} align="center" wrap="wrap">
      <Button disabled={busy || !order.length} onClick={togglePlay}>{playing ? labels.stop : labels.play}</Button>
      <label>{labels.frame} <InputNumber aria-label={labels.frame} disabled={locked} min={1} max={frames.length} precision={0} value={index + 1} onChange={v => v && setCursor(Math.min(frames.length, Math.max(1, v)) - 1)} /> / {frames.length}</label>
      <label>{labels.delay} <InputNumber aria-label={labels.delay} disabled={locked} min={10} max={655350} step={10} precision={0} value={current.delay} onChange={v => v && change(frames.map((f, i) => i === index ? { ...f, delay: Math.max(10, Math.min(655350, Math.round(v / 10) * 10)) } : f))} /></label>
    </Flex>
    <FrameStrip frames={frames} selected={selection.selected} selectedIndices={selection.indices} cursor={index} loop={activeLoop} disabled={locked}
      onSelect={selection.setMany} onCursor={setCursor} onLoopChange={setLoop} copy={copy} />
    <SelectionTools selection={selection} total={frames.length} disabled={locked} copy={copy}
      onKeepSelected={() => { commit(frames.filter((_, i) => selection.selected[i])); setCursor(0); setLoop(null) }} />
    <Flex gap={8} wrap="wrap">
      <Button disabled={locked || index === 0} onClick={() => move(-1)}>{labels.left}</Button>
      <Button disabled={locked || index === frames.length - 1} onClick={() => move(1)}>{labels.right}</Button>
      <Button disabled={locked || frames.length === 1} onClick={() => commit(frames.filter((_, i) => i !== index))}>{labels.remove}</Button>
      <label>{labels.columns} <InputNumber aria-label={labels.columns} min={1} max={Math.max(1, exportFrames.length)} precision={0} value={columns}
        onChange={value => value && setPreferredColumns(Math.max(1, Math.min(exportFrames.length, value)))} /></label>
      <Button disabled={none} onClick={() => download('gif')}>{labels.gif}</Button><Button disabled={none} onClick={() => download('png')}>{labels.png}</Button>
      <Button disabled={none} onClick={() => download('zip')}>{labels.zip}</Button>
      {onOpenSheetPro && <Button disabled={none || busy} onClick={() => run(async () => { handOffToSheetPro(await sheetFile()); onOpenSheetPro() })}>{copy.sendSheetPro}</Button>}
      <Button disabled={none || busy} onClick={() => run(async () => {
        addImage(URL.createObjectURL(await sheetFile()), base + '-sequence.png')
        message.success(copy.stashed)
      })}>{copy.stash}</Button>
    </Flex>
    {none && <Alert type="warning" title={copy.noneSelected} />}
    {changeOutput && <>
      {history.length > 0 && <Button disabled={locked} onClick={() => { change(history[history.length - 1]!); setHistory(history.slice(0, -1)) }}>{fill(copy.undo, { n: history.length })}</Button>}
      <ResultAdjustments frames={frames} cursor={index} busy={locked} apply={apply} run={run} copy={copy} source={source} exportFrames={exportFrames} columns={columns}
        selectedIndices={selection.indices} loop={activeLoop} onLoop={setLoop} name={name} />
    </>}
    {error && <Alert type="error" title={error} />}
  </Flex>
}
