import { useRef, useState } from 'react'
import { Alert, App, Button, Flex, Input, InputNumber, Select, Typography } from 'antd'
import { MAX_SOURCE_BYTES, SLICE_METHODS, type ProjectSource, type ReskinProject, type SliceMethod, type SliceSettings } from '../../../lib/reskinProject'
import { loadSheet, ProjectImageError, SHEET_TYPES, sliceFrames } from '../../../lib/reskinProjectFrames'
import { setKeyframes, toggleKeyframe, withSource } from '../../../lib/reskinProjectOps'
import { frameList, parseFrameList, type AdvancedCopy } from './advancedCopy'
import { errorMessage } from './advancedErrors'
import FrameSheet from './FrameSheet'
import { useSheetCanvas } from './useCanvases'

export interface SourcePanelProps {
  copy: AdvancedCopy
  project: ReskinProject
  disabled: boolean
  update: (change: (project: ReskinProject) => ReskinProject) => Promise<unknown>
}

const DEFAULT_SLICE: SliceSettings = { method: 'auto', columns: 4, rows: 1, gap: 1 }

function hasLinkedWork(project: ReskinProject): boolean {
  return project.designs.length > 0 || project.runs.length > 0 || project.versions.length > 0
}

/** Source sheet upload, slicing, keyframe selection and the optional effects layer. */
export default function SourcePanel({ copy, project, disabled, update }: SourcePanelProps) {
  const { modal } = App.useApp()
  const source = project.source
  const sheet = useSheetCanvas(source?.sheet, source?.id ?? '').canvas
  const [slice, setSlice] = useState<SliceSettings>(source?.slice ?? DEFAULT_SLICE)
  const [numbers, setNumbers] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sheetInput = useRef<HTMLInputElement>(null)
  const effectInput = useRef<HTMLInputElement>(null)
  const locked = disabled || busy

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try { await task(); setError('') } catch (cause) { setError(errorMessage(copy, cause)) } finally { setBusy(false) }
  }

  function confirmThen(message: string, action: () => Promise<unknown>) {
    if (!hasLinkedWork(project)) { void run(action); return }
    modal.confirm({ title: message, okText: copy.confirm, cancelText: copy.cancel, onOk: () => run(action) })
  }

  async function sliced(blob: Blob, name: string): Promise<Omit<ProjectSource, 'id'>> {
    if (!SHEET_TYPES.includes(blob.type)) throw new ProjectImageError('type', blob.type)
    if (blob.size > MAX_SOURCE_BYTES) throw new ProjectImageError('bytes', String(blob.size))
    const canvas = await loadSheet(blob)
    return { name: name.slice(0, 200), sheet: blob, width: canvas.width, height: canvas.height, slice, frames: sliceFrames(canvas, slice) }
  }

  function chooseSheet(file: File | undefined) {
    if (!file) return
    confirmThen(copy.replaceConfirm, async () => {
      const next = await sliced(file, file.name)
      await update(current => withSource(current, next))
    })
  }

  function reslice() {
    if (!source) return
    confirmThen(copy.resliceConfirm, async () => {
      const next = await sliced(source.sheet, source.name)
      await update(current => withSource(current, next))
    })
  }

  function chooseEffect(file: File | undefined) {
    if (!file || !source) return
    void run(async () => {
      if (file.type !== 'image/png') throw new ProjectImageError('type', file.type)
      const layer = await loadSheet(file)
      if (layer.width !== source.width || layer.height !== source.height) throw new Error(copy.effectSize)
      await update(current => ({ ...current, effect: file }))
    })
  }

  function applyNumbers() {
    const picked = parseFrameList(numbers, source?.frames.length ?? 0)
    if (!picked) { setError(copy.numbersInvalid); return }
    void run(() => update(current => setKeyframes(current, picked)))
  }

  return <Flex vertical gap={8}>
    <Flex gap={8} wrap align="center">
      <Button disabled={locked} onClick={() => sheetInput.current?.click()}>{source ? copy.replaceSheet : copy.chooseSheet}</Button>
      <input ref={sheetInput} type="file" hidden aria-label={copy.chooseSheet} accept={SHEET_TYPES.join(',')}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; chooseSheet(file) }} />
      {source && <Typography.Text type="secondary">{source.name} · {copy.replaceHint}</Typography.Text>}
    </Flex>
    <SliceControls copy={copy} slice={slice} onChange={setSlice} disabled={locked} />
    {source && <Button disabled={locked} onClick={reslice} style={{ alignSelf: 'flex-start' }}>{copy.reslice}</Button>}
    {source && <>
      <Typography.Text>{copy.framesFound(source.frames.length, source.width, source.height)}</Typography.Text>
      <Typography.Text type="secondary">{copy.clickKeyframes} {copy.keyframeLimit}</Typography.Text>
      <FrameSheet image={sheet} width={source.width} height={source.height} boxes={source.frames} selected={project.keyframes} numbers
        label={copy.outlines} onToggle={index => { if (!locked) void run(() => update(current => toggleKeyframe(current, index))) }} />
      <Typography.Text>{copy.keyframes(frameList(project.keyframes) || '—')}</Typography.Text>
      <Flex gap={8} align="center" wrap>
        <label>{copy.keyframesByNumber}{' '}
          <Input aria-label={copy.keyframesByNumber} value={numbers} placeholder="1, 5" style={{ width: 180 }}
            onChange={event => setNumbers(event.target.value)} onPressEnter={applyNumbers} /></label>
        <Button disabled={locked} onClick={applyNumbers}>{copy.apply}</Button>
      </Flex>
      <Flex gap={8} align="center" wrap>
        <Button disabled={locked} onClick={() => effectInput.current?.click()}>{copy.effect}</Button>
        <input ref={effectInput} type="file" hidden aria-label={copy.effect} accept="image/png"
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; chooseEffect(file) }} />
        {project.effect && <Button disabled={locked} onClick={() => void run(() => update(current => ({ ...current, effect: undefined })))}>{copy.remove}</Button>}
        <Typography.Text type="secondary">{project.effect ? `${copy.effect} ✓ · ` : ''}{copy.effectHint}</Typography.Text>
      </Flex>
    </>}
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}

interface SliceControlsProps {
  copy: AdvancedCopy
  slice: SliceSettings
  onChange: (slice: SliceSettings) => void
  disabled: boolean
}

function SliceControls({ copy, slice, onChange, disabled }: SliceControlsProps) {
  const number = (key: 'columns' | 'rows' | 'gap', label: string, max: number) => <label key={key}>{label}{' '}
    <InputNumber aria-label={label} min={1} max={max} precision={0} value={slice[key]} disabled={disabled}
      onChange={value => onChange({ ...slice, [key]: Math.max(1, Math.min(max, Math.round(value ?? 1))) })} /></label>
  return <Flex gap={12} wrap align="center">
    <label>{copy.slicing}{' '}
      <Select<SliceMethod> aria-label={copy.slicing} value={slice.method} disabled={disabled} style={{ minWidth: 150 }}
        onChange={method => onChange({ ...slice, method })} options={SLICE_METHODS.map(method => ({ value: method, label: copy.methods[method] }))} /></label>
    {slice.method === 'auto' && number('gap', copy.gap, 64)}
    {slice.method !== 'auto' && number('columns', copy.columns, 256)}
    {slice.method === 'grid' && number('rows', copy.rows, 256)}
  </Flex>
}
