import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Flex, Modal, Segmented, Select, Spin, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import { frameFile, type ResultVersion } from '../../lib/sequenceVersions'
import { PANEL_CHECKER } from '../sequenceEditor/PanelParts'
import { sequenceResultCopy } from './sequenceResultCopy'
import type { ContinueSource } from './useDualResult'

const THUMB = 64

function FrameThumb({ frame, label, selected, onSelect }: { frame: SequenceFrame; label: string; selected: boolean; onSelect: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = frame.canvas
  const scale = Math.min(THUMB / width, THUMB / height)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')!
    context.imageSmoothingEnabled = scale < 1
    context.drawImage(frame.canvas, 0, 0, canvas.width, canvas.height)
  }, [frame, width, height, scale])
  return <button type="button" aria-label={label} aria-pressed={selected} onClick={onSelect} title={label}
    style={{ padding: 2, border: `2px solid ${selected ? '#1677ff' : 'transparent'}`, borderRadius: 4, background: PANEL_CHECKER, cursor: 'pointer', lineHeight: 0 }}>
    <canvas ref={ref} style={{ imageRendering: 'pixelated' }} />
  </button>
}

/** Frames of the chosen source and version; the original version is read on demand. */
function useSourceFrames(source: ContinueSource | undefined, original: boolean) {
  const [loaded, setLoaded] = useState<{ source: ContinueSource; frames?: SequenceFrame[]; error?: string } | null>(null)
  useEffect(() => {
    if (!source || !original || !source.original) return
    let cancelled = false
    source.original().then(frames => { if (!cancelled) setLoaded({ source, frames }) },
      cause => { if (!cancelled) setLoaded({ source, error: cause instanceof Error ? cause.message : String(cause) }) })
    return () => { cancelled = true }
  }, [source, original])
  if (!source) return { frames: [] as readonly SequenceFrame[], error: '' }
  if (!original || !source.original) return { frames: source.cutout, error: '' }
  return loaded?.source === source ? { frames: loaded.frames, error: loaded.error ?? '' } : { frames: undefined, error: '' }
}

export interface ContinuePickerProps {
  open: boolean
  onClose: () => void
  sources: readonly ContinueSource[]
  initialId?: number
  initialVersion: ResultVersion
  /** Reference-slot control shown above the confirm button. */
  slotControl: ReactNode
  onPick: (file: File) => void
}

/** Modal grid picker: any frame of any result variant, in its cutout or original-background version, becomes the new reference. */
export function ContinuePicker({ open, onClose, sources: offered, initialId, initialVersion, slotControl, onPick }: ContinuePickerProps) {
  const { lang } = useLanguage()
  const c = sequenceResultCopy[lang]
  // The picker is mounted per opening: keep the results it opened with, so parent re-renders do not reload frames.
  const [sources] = useState(offered)
  const [sourceId, setSourceId] = useState(initialId)
  const [version, setVersion] = useState<ResultVersion>(initialVersion)
  const [picked, setPicked] = useState(0)
  const [failure, setFailure] = useState('')
  const source = sources.find(item => item.id === sourceId) ?? sources[sources.length - 1]
  const original = version === 'original'
  const { frames, error } = useSourceFrames(source, original)
  const index = frames ? Math.min(picked, frames.length - 1) : -1
  async function confirm() {
    const frame = frames?.[index]
    if (!frame) return
    try { onPick(await frameFile(frame, index)); onClose() } catch (cause) { setFailure(String(cause)) }
  }
  return <Modal open={open} title={c.pickTitle} onCancel={onClose} onOk={() => void confirm()} okText={c.useFrame}
    okButtonProps={{ disabled: !frames?.length }} destroyOnHidden width="min(760px, 100vw)">
    <Flex vertical gap={10}>
      <Typography.Text type="secondary">{c.pickHint}</Typography.Text>
      <Flex gap={12} wrap="wrap" align="center">
        <label>{c.result} <Select<number> aria-label={c.result} size="small" value={source?.id} style={{ minWidth: 200 }}
          options={sources.map(item => ({ value: item.id, label: item.label }))} onChange={value => { setSourceId(value); setPicked(0) }} /></label>
        <Segmented<ResultVersion> size="small" value={version} onChange={value => { setVersion(value); setPicked(0) }}
          options={[{ value: 'cutout', label: c.cutout }, { value: 'original', label: c.original, disabled: !source?.original }]} />
      </Flex>
      {original && !source?.original && <Typography.Text type="secondary">{c.noOriginal}</Typography.Text>}
      {error && <Alert type="error" title={c.loadFailed.replace('{error}', error)} />}
      {!frames && !error && <Spin size="small" />}
      {frames && <div role="group" aria-label={c.frames} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
        {frames.map((frame, i) => <FrameThumb key={i} frame={frame} label={c.frame.replace('{n}', String(i + 1))} selected={i === index} onSelect={() => setPicked(i)} />)}
      </div>}
      {slotControl}
      {failure && <Alert type="error" title={failure} />}
    </Flex>
  </Modal>
}
