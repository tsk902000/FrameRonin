import type { SequenceResultArchive } from '../lib/sequenceResultArchive'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, Checkbox, Flex, InputNumber } from 'antd'
import { defaultSequenceOutput, sequenceOutput, type SequenceGrid } from '../lib/sequenceOutput'
import { useLanguage } from '../i18n/context'
import { sequenceAtlas, type SequenceFrame } from '../lib/sequenceFrames'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { useImageStash } from '../stash/context'
import { SheetProDrawer, type SheetProSheet } from './sequenceEditor/SheetProDrawer'
import { downloadBlob } from '../lib/imageFileInput'
import type { LoopRange } from '../lib/sequenceSelection'
import { fill, sequenceEditorCopy } from './sequenceEditor/sequenceEditorCopy'
import { useFrameSelection } from './sequenceEditor/useFrameSelection'
import { FrameStrip, SelectionTools } from './sequenceEditor/FrameStrip'
import { PreviewStage } from './sequenceEditor/PreviewStage'
import { ResultAdjustments } from './sequenceEditor/ResultAdjustments'
import type { SequenceSource } from './sequenceEditor/EffectCutoutPanel'
import { errorText, loadExactGif, saveExactGif, sequenceDownload, type SequenceDownload } from './sequenceEditor/editorUtils'
import { usePlayback } from './sequenceEditor/usePlayback'
import { useEditHistory } from './sequenceEditor/useEditHistory'
import { FrameControls, SequenceActions } from './sequenceEditor/EditorControls'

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
  /** Frame selection strip, sampling, "remove unselected", stash hand-off and selection-filtered export (Free Sequence). */
  selectionTools?: boolean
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

/** Frames after output settings, the selected subset that is exported, and the export column count. */
function useExportFrames(frames: SequenceFrame[], settings: typeof defaultSequenceOutput, selected: readonly boolean[], preferredColumns: number) {
  const { grid, cell, aa } = settings
  const output = useMemo(() => sequenceOutput(frames, grid, cell, aa), [frames, grid, cell, aa])
  const exportFrames = useMemo(() => output.filter((_, i) => selected[i]), [output, selected])
  return { output, exportFrames, columns: Math.max(1, Math.min(preferredColumns, exportFrames.length)) }
}

interface HandoffOptions {
  name: string
  gifLoopCount?: number | null
  failure: string
  stashed: string
  task: Pick<ReturnType<typeof useTaskRunner>, 'run' | 'setError'>
  onOpenSheetPro?: () => void
  /** Offer the stash hand-off (Free Sequence only). */
  stash?: boolean
  /** Keep exact colours in GIF downloads when a frame has at most 255 of them. */
  exactGif: boolean
  /** Notice for GIF frames that had to be quantized ({n} of {total}). */
  approximatedText: string
}

/** Downloads of the exported frames plus the Sheet Pro and stash hand-offs of their sheet. */
function useHandoff(frames: SequenceFrame[], columns: number, { name, gifLoopCount, failure, stashed, task, onOpenSheetPro, stash, exactGif, approximatedText }: HandoffOptions) {
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const [notice, setNotice] = useState('')
  const [sheetPro, setSheetPro] = useState<SheetProSheet | null>(null)
  const base = name.replace(/\.[^.]+$/, '')
  const sheetFile = async () => new File([await sequenceAtlas(frames, columns)], base + '-sequence.png', { type: 'image/png' })
  async function download(format: SequenceDownload) {
    task.setError('')
    setNotice('')
    try {
      const { blob, approximated } = await sequenceDownload(format, frames, columns, gifLoopCount, exactGif)
      downloadBlob(blob, base + '-sequence.' + format)
      if (approximated) setNotice(fill(approximatedText, { n: approximated, total: frames.length }))
    } catch (cause) { task.setError(errorText(failure, cause)) }
  }
  return {
    notice,
    download: (format: SequenceDownload) => void download(format),
    // Sheet Pro opens inside the page with the exported grid; its drawer can still hand off to the full page.
    sheetPro: onOpenSheetPro && (() => task.run(async () => {
      setSheetPro({ file: await sheetFile(), grid: { columns, rows: Math.ceil(frames.length / columns) } })
    })),
    sheetProSheet: sheetPro,
    closeSheetPro: () => setSheetPro(null),
    stash: stash ? () => task.run(async () => { addImage(URL.createObjectURL(await sheetFile()), base + '-sequence.png'); message.success(stashed) }) : undefined,
  }
}

export function SequenceFrameEditor({ frames, change, name, initialColumns, initialView, onViewChange, gifLoopCount, outputSettings = defaultSequenceOutput, changeOutput, source, onOpenSheetPro, selectionTools }: SequenceFrameEditorProps) {
  const { lang } = useLanguage()
  const labels = sequenceCopy[lang]
  const copy = sequenceEditorCopy[lang]
  const [loop, setLoop] = useState<LoopRange | null>(initialView?.loop ?? null)
  const task = useTaskRunner(labels.failure)
  const { busy, error, run } = task
  // Without the selection tools nothing can be cleared, so every frame stays selected and exported.
  const selection = useFrameSelection(frames, selectionTools ? initialView?.excluded : undefined)
  const history = useEditHistory(frames, change, selection.retain)
  const [preferredColumns, setPreferredColumns] = useState(initialView?.columns ?? initialColumns ?? Math.ceil(Math.sqrt(frames.length)))
  const { output, exportFrames, columns } = useExportFrames(frames, outputSettings, selection.selected, preferredColumns)
  const activeLoop = loop && loop.end < frames.length ? loop : null
  const playback = usePlayback(output, selection.indices, activeLoop, initialView?.index)
  const { index } = playback
  const current = output[index]
  const [exactGif, setExactGif] = useState(loadExactGif)
  const handoff = useHandoff(exportFrames, columns, { name, gifLoopCount, failure: labels.failure, stashed: copy.stashed, task, onOpenSheetPro, stash: selectionTools,
    exactGif, approximatedText: copy.gifApproximated })
  useEffect(() => {
    onViewChange?.({ index, columns, excluded: selection.excludedIndices, loop: activeLoop })
  }, [onViewChange, index, columns, selection.excludedIndices, activeLoop])
  if (!current) return null
  function move(offset: -1 | 1) {
    const next = frames.filter((_, i) => i !== index)
    next.splice(index + offset, 0, frames[index]!)
    history.commit(next)
    playback.setCursor(index + offset)
  }
  const locked = playback.playing || busy
  return <Flex vertical gap={8} align="start" style={{ width: '100%' }}>
    {changeOutput && <OutputSettings settings={outputSettings} change={changeOutput} size={`${current.canvas.width} × ${current.canvas.height} px`} lang={lang} />}
    <PreviewStage canvas={current.canvas} label={`${labels.frame} ${index + 1}`} rate={playback.rate} onRate={playback.setRate} copy={copy} />
    <FrameControls labels={labels} playing={playback.playing} canPlay={!busy && playback.order.length > 0} locked={locked} index={index} total={frames.length} delay={current.delay}
      onToggle={playback.toggle} onCursor={playback.setCursor} onDelay={delay => history.commit(frames.map((f, i) => i === index ? { ...f, delay } : f), `delay:${index}`)} />
    {selectionTools && <>
      <FrameStrip frames={frames} selected={selection.selected} selectedIndices={selection.indices} cursor={index} loop={activeLoop} disabled={locked}
        onSelect={selection.setMany} onCursor={playback.setCursor} onLoopChange={setLoop} copy={copy} />
      <SelectionTools selection={selection} total={frames.length} disabled={locked} copy={copy}
        onKeepSelected={() => { history.commit(frames.filter((_, i) => selection.selected[i])); playback.setCursor(0); setLoop(null) }} />
    </>}
    <SequenceActions labels={labels} copy={copy} index={index} total={frames.length} locked={locked} busy={busy} none={!exportFrames.length} columns={columns} maxColumns={exportFrames.length}
      onMove={move} onRemove={() => history.commit(frames.filter((_, i) => i !== index))} onColumns={setPreferredColumns}
      onDownload={handoff.download} onSheetPro={handoff.sheetPro} onStash={handoff.stash}
      exactGif={exactGif} onExactGif={value => { setExactGif(value); saveExactGif(value) }} />
    {handoff.notice && <Alert type="warning" showIcon title={handoff.notice} />}
    {!exportFrames.length && <Alert type="warning" title={copy.noneSelected} />}
    {history.count > 0 && <Button disabled={locked} onClick={history.undo}>{fill(copy.undo, { n: history.count })}</Button>}
    {changeOutput && <ResultAdjustments frames={frames} cursor={index} busy={locked} apply={next => { selection.carryOver(frames, next); history.commit(next) }} run={run} copy={copy}
      source={source} exportFrames={exportFrames} columns={columns} selectedIndices={selection.indices} loop={activeLoop} onLoop={setLoop} name={name} />}
    {error && <Alert type="error" title={error} />}
    {onOpenSheetPro && <SheetProDrawer sheet={handoff.sheetProSheet} onClose={handoff.closeSheetPro} onOpenPage={onOpenSheetPro} />}
  </Flex>
}
