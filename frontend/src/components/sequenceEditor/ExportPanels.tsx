import { useState } from 'react'
import { Button, Flex, Input, InputNumber, Typography } from 'antd'
import { sequenceAtlas, type SequenceFrame } from '../../lib/sequenceFrames'
import { downloadBlob } from '../../lib/imageFileInput'
import { actionNameProblem, MAX_ACTION_NAME, namedSheetJson, namedSpriteJson, sequenceGodotExample, type ActionNameProblem } from '../../lib/sequenceExports'
import { exportLoop, MAX_LOOP_COUNT, type LoopRange } from '../../lib/sequenceSelection'
import { fill, type SequenceEditorCopy } from './sequenceEditorCopy'

interface ExportPanelProps {
  /** Output frames that are selected, in order. */
  exportFrames: readonly SequenceFrame[]
  columns: number
  busy: boolean
  run: (task: () => void | Promise<void>) => void
  copy: SequenceEditorCopy
}

const frameInfo = (frames: readonly SequenceFrame[]) => frames.map(({ canvas, delay }) => ({ width: canvas.width, height: canvas.height, delay }))

export interface LoopPanelProps extends ExportPanelProps {
  total: number
  selectedIndices: readonly number[]
  loop: LoopRange | null
  onLoop: (loop: LoopRange | null) => void
  name: string
}

/** Loop range (1-based in the UI) plus a Godot example that replays it; the sheet itself is unchanged. */
export function LoopPanel({ exportFrames, columns, busy, run, copy, total, selectedIndices, loop, onLoop, name }: LoopPanelProps) {
  const [draft, setDraft] = useState<LoopRange>(() => ({ start: selectedIndices[0] ?? 0, end: selectedIndices[selectedIndices.length - 1] ?? 0, count: 2 }))
  const [note, setNote] = useState('')
  const value = loop ?? draft
  const covered = exportLoop(value, selectedIndices)
  const edit = (patch: Partial<LoopRange>) => {
    const next = { ...value, ...patch }
    const fixed = patch.end !== undefined ? { ...next, start: Math.min(next.start, next.end) } : { ...next, end: Math.max(next.start, next.end) }
    if (loop) onLoop(fixed)
    else setDraft(fixed)
  }
  const field = (label: string, key: 'start' | 'end') => <label>{label} <InputNumber aria-label={label} size="small" min={1} max={total} precision={0}
    value={value[key] + 1} disabled={busy} onChange={next => next && edit({ [key]: Math.min(total, Math.max(1, next)) - 1 })} /></label>
  const godot = () => run(async () => {
    const atlas = await sequenceAtlas([...exportFrames], columns)
    const base = name.replace(/\.[^.]+$/, '') || 'sequence'
    downloadBlob(await sequenceGodotExample(atlas, namedSheetJson(base, frameInfo(exportFrames), columns), exportLoop(loop, selectedIndices)), `${base}-godot.zip`)
    setNote(copy.godotDone)
  })
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.loopHint}</Typography.Text>
    <Flex gap={12} wrap="wrap" align="center">
      {field(copy.loopStart, 'start')}
      {field(copy.loopEnd, 'end')}
      <label>{copy.loopCount} <InputNumber aria-label={copy.loopCount} size="small" min={1} max={MAX_LOOP_COUNT} precision={0} value={value.count} disabled={busy}
        onChange={next => next && edit({ count: Math.min(MAX_LOOP_COUNT, Math.max(1, next)) })} /></label>
    </Flex>
    {!covered && <Typography.Text type="danger">{copy.loopInvalid}</Typography.Text>}
    {loop && <Typography.Text role="status">{fill(copy.loopActive, { start: loop.start + 1, end: loop.end + 1, count: loop.count })}</Typography.Text>}
    <Typography.Text type="secondary">{fill(copy.loopOutput, { count: exportFrames.length })}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      {!loop && <Button disabled={busy || !covered} onClick={() => onLoop(draft)}>{copy.loopApply}</Button>}
      {loop && <Button disabled={busy} onClick={() => { setDraft(loop); onLoop(null) }}>{copy.loopRemove}</Button>}
      <Button type="primary" loading={busy} disabled={!exportFrames.length} onClick={godot}>{copy.godot}</Button>
      {note && <Typography.Text>{note}</Typography.Text>}
    </Flex>
  </Flex>
}

const PROBLEM_COPY: Record<ActionNameProblem, keyof SequenceEditorCopy> = {
  empty: 'nameEmpty', long: 'nameLong', characters: 'nameCharacters', reserved: 'nameReserved', trailing: 'nameTrailing',
}

/** Downloads <name>.png and <name>.json (TexturePacker / Aseprite hash frames and meta plus the FrameRonin sheet fields). */
export function NamedExportPanel({ exportFrames, columns, busy, run, copy }: ExportPanelProps) {
  const [name, setName] = useState('')
  const problem = actionNameProblem(name)
  const save = () => run(async () => {
    const action = name.trim()
    const atlas = await sequenceAtlas([...exportFrames], columns)
    const json = namedSpriteJson(action, frameInfo(exportFrames), columns)
    downloadBlob(atlas, `${action}.png`)
    downloadBlob(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }), `${action}.json`)
  })
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.namedHint}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <label>{copy.actionName} <Input aria-label={copy.actionName} value={name} maxLength={MAX_ACTION_NAME + 8} status={name && problem ? 'error' : undefined}
        onChange={event => setName(event.target.value)} style={{ width: 220 }} /></label>
      <Button type="primary" loading={busy} disabled={!!problem || !exportFrames.length} onClick={save}>{copy.namedExport}</Button>
    </Flex>
    {name && problem && <Typography.Text type="danger" role="alert">{copy[PROBLEM_COPY[problem]]}</Typography.Text>}
  </Flex>
}
