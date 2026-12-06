import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, InputNumber, Tag, Typography } from 'antd'
import { currentVersion, type FrameBox, type ReskinProject, type ResultVersion } from '../../../lib/reskinProject'
import { projectResultArchive } from '../../../lib/reskinProjectExport'
import { editFrames, restoreVersion } from '../../../lib/reskinProjectOps'
import { downloadBlob } from '../../../lib/spriteCanvas'
import { frameList, parseFrameList, type AdvancedCopy } from './advancedCopy'
import { errorMessage } from './advancedErrors'
import FrameRepairEditor from './FrameRepairEditor'
import FrameSheet from './FrameSheet'
import { blobKey, useComposedFrames, useSheetCanvas } from './useCanvases'

export interface ResultPanelProps {
  copy: AdvancedCopy
  project: ReskinProject
  disabled: boolean
  update: (change: (project: ReskinProject) => ReskinProject) => Promise<unknown>
  onRepair: (frames: number[], notes: string) => Promise<void>
}

/** The current result: preview, playback, repair selection, frame editing, versions and export. */
export default function ResultPanel({ copy, project, disabled, update, onRepair }: ResultPanelProps) {
  const source = project.source
  const version = currentVersion(project)
  const image = useComposedFrames(source?.width ?? 1, source?.height ?? 1, source?.frames, version?.frames, `${source?.id}:${version?.id}`)
  const effect = useSheetCanvas(project.effect, blobKey(project.effect)).canvas
  const [selected, setSelected] = useState<number[]>([])
  const [numbers, setNumbers] = useState('')
  const [notes, setNotes] = useState('')
  const [showNumbers, setShowNumbers] = useState(true)
  const [showEffect, setShowEffect] = useState(false)
  const [editing, setEditing] = useState<number[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const locked = disabled || busy

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try { await task(); setError('') } catch (cause) { setError(errorMessage(copy, cause)) } finally { setBusy(false) }
  }

  if (!source) return null
  const toggle = (index: number) => setSelected(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index].sort((a, b) => a - b))
  function applyNumbers() {
    const picked = parseFrameList(numbers, source!.frames.length)
    if (picked) { setSelected(picked); setError('') } else setError(copy.numbersInvalid)
  }

  return <Flex vertical gap={8}>
    <Typography.Title level={5} style={{ margin: 0 }}>{copy.resultTitle}</Typography.Title>
    {!version && <Typography.Text type="secondary">{copy.noResult}</Typography.Text>}
    {version && <>
      <Flex gap={12} wrap align="center">
        <label><input type="checkbox" checked={showNumbers} onChange={event => setShowNumbers(event.target.checked)} /> {copy.showNumbers}</label>
        {project.effect && <label><input type="checkbox" checked={showEffect} onChange={event => setShowEffect(event.target.checked)} /> {copy.previewEffects}</label>}
        <Button disabled={locked} onClick={() => void run(async () => downloadBlob(await projectResultArchive(project), `${project.name || 'reskin'}-v${version.number}.zip`))}>
          {copy.download}</Button>
      </Flex>
      <FrameSheet image={image} overlay={showEffect ? effect : null} width={source.width} height={source.height} boxes={source.frames}
        selected={selected} numbers={showNumbers} label={copy.fullPreview} onToggle={toggle} />
      <Playback copy={copy} sheet={image} boxes={source.frames} />
      <Flex gap={8} wrap align="center">
        <label>{copy.repairByNumber}{' '}
          <Input aria-label={copy.repairByNumber} value={numbers} style={{ width: 180 }} placeholder="2, 4-6"
            onChange={event => setNumbers(event.target.value)} onPressEnter={applyNumbers} /></label>
        <Button size="small" onClick={applyNumbers}>{copy.apply}</Button>
        <Button size="small" disabled={!selected.length} onClick={() => setSelected([])}>{copy.clearRepair}</Button>
        <Typography.Text type="secondary">{frameList(selected)}</Typography.Text>
      </Flex>
      <Input.TextArea aria-label={copy.repairNotes} placeholder={copy.repairNotes} value={notes} maxLength={600} autoSize={{ minRows: 1, maxRows: 4 }}
        onChange={event => setNotes(event.target.value)} />
      <Flex gap={8} wrap>
        <Button type="primary" disabled={locked || !selected.length} onClick={() => void run(() => onRepair(selected, notes))}>{copy.repair}</Button>
        <Button disabled={locked} onClick={() => setEditing(selected.length ? selected : source.frames.map((_, index) => index))}>{copy.edit}</Button>
      </Flex>
    </>}
    {error && <Alert type="error" showIcon title={error} />}
    <Versions copy={copy} project={project} disabled={locked} onRestore={id => void run(() => update(current => restoreVersion(current, id)))} />
    {editing && version && <FrameRepairEditor copy={copy} source={source} frames={version.frames} indices={editing}
      onCancel={() => setEditing(null)}
      onSave={edits => run(async () => { await update(current => editFrames(current, edits)); setEditing(null) })} />}
  </Flex>
}

function Playback({ copy, sheet, boxes }: { copy: AdvancedCopy; sheet: HTMLCanvasElement | null; boxes: readonly FrameBox[] }) {
  const [playing, setPlaying] = useState(false)
  const [delay, setDelay] = useState(100)
  const [frame, setFrame] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cell = { width: Math.max(...boxes.map(box => box.width)), height: Math.max(...boxes.map(box => box.height)) }
  const zoom = Math.max(1, Math.min(6, Math.floor(160 / Math.max(cell.width, cell.height))))
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setFrame(current => (current + 1) % boxes.length), delay)
    return () => window.clearInterval(timer)
  }, [playing, delay, boxes.length])
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    const box = boxes[frame % boxes.length]
    if (!context || !sheet || !box) return
    context.imageSmoothingEnabled = false
    context.clearRect(0, 0, cell.width * zoom, cell.height * zoom)
    const x = Math.floor((cell.width - box.width) / 2), y = cell.height - box.height
    context.drawImage(sheet, box.x, box.y, box.width, box.height, x * zoom, y * zoom, box.width * zoom, box.height * zoom)
  })
  return <Flex gap={8} align="center" wrap>
    <canvas ref={canvas} width={cell.width * zoom} height={cell.height * zoom} aria-label={copy.play}
      style={{ imageRendering: 'pixelated', border: '1px solid #d9d9d9', background: '#fafafa' }} />
    <Button size="small" onClick={() => setPlaying(!playing)}>{playing ? copy.stop : copy.play}</Button>
    <label>{copy.frameTime}{' '}
      <InputNumber size="small" aria-label={copy.frameTime} min={20} max={2000} step={10} value={delay} onChange={value => setDelay(Math.max(20, value ?? 100))} /></label>
    <Typography.Text type="secondary">{(frame % boxes.length) + 1}/{boxes.length}</Typography.Text>
  </Flex>
}

function originText(copy: AdvancedCopy, version: ResultVersion): string {
  return version.origin.kind === 'adopt' ? copy.originAdopt(version.origin.frames.length) : copy.originEdit(frameList(version.origin.frames))
}

function Versions({ copy, project, disabled, onRestore }: { copy: AdvancedCopy; project: ReskinProject; disabled: boolean; onRestore: (id: string) => void }) {
  if (!project.versions.length) return null
  return <Flex vertical gap={4} role="list" aria-label={copy.versions}>
    <Typography.Text strong>{copy.versions}</Typography.Text>
    {[...project.versions].reverse().map(version => <Flex key={version.id} gap={8} wrap align="center" role="listitem">
      <span>{copy.version(version.number)}</span>
      <Typography.Text type="secondary">{new Date(version.createdAt).toLocaleString()} · {originText(copy, version)}</Typography.Text>
      {version.id === project.currentVersionId ? <Tag color="blue">{copy.current}</Tag>
        : <Button size="small" disabled={disabled} aria-label={`${copy.restore} ${copy.version(version.number)}`}
          onClick={() => onRestore(version.id)}>{copy.restore}</Button>}
    </Flex>)}
  </Flex>
}
