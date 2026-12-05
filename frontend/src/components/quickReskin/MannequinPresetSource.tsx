import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { downloadBlob } from '../../lib/imageFileInput'
import type { ReskinSource } from '../../lib/reskin'
import { frameCount, hasEffects, hasStage, MANNEQUIN_PRESETS, PRESET_IDS, presetRows, type PresetId } from '../../lib/reskinPresets/presets'
import { renderCompactSheet } from '../../lib/reskinPresets/render'
import { presetReskinSource } from '../../lib/reskinPresets/source'
import { presetSourceZip } from '../../lib/reskinPresets/stage'
import { presetCopy } from './presetCopy'

export interface MannequinPresetSourceProps {
  disabled: boolean
  remainingFrames: number
  maxCell: number
  onAdd: (source: ReskinSource) => void
  onError: (message: string) => void
  /** Preset added once when the panel mounts (the One Image series routes open with their sheet loaded). */
  initial?: PresetId
}

const errorText = (cause: unknown) => cause instanceof Error ? cause.message : String(cause)
const CHECKER = 'repeating-conic-gradient(#d9d9d9 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px'

/** Object URL of the compact preset sheet while the panel is open; revoked on change. */
function usePreview(id: PresetId, open: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let current: string | null = null
    let cancelled = false
    renderCompactSheet(MANNEQUIN_PRESETS[id]).toBlob(blob => {
      if (!blob || cancelled) return
      current = URL.createObjectURL(blob)
      setUrl(current)
    }, 'image/png')
    return () => {
      cancelled = true
      if (current) URL.revokeObjectURL(current)
      setUrl(null)
    }
  }, [id, open])
  return url
}

/** Adds an original procedural mannequin sheet (fixed preset layout) as a Quick Reskin source. */
export default function MannequinPresetSource({ disabled, remainingFrames, maxCell, onAdd, onError, initial }: MannequinPresetSourceProps) {
  const { lang } = useLanguage()
  const copy = presetCopy[lang]
  const [id, setId] = useState<PresetId>(initial ?? 'eight-attacks')
  const [open, setOpen] = useState(Boolean(initial))
  const handedOver = useRef(false)
  const [busy, setBusy] = useState(false)
  const preview = usePreview(id, open)
  const preset = MANNEQUIN_PRESETS[id]
  const work = async (task: () => Promise<void>) => {
    setBusy(true)
    try { await task() } catch (cause) { onError(errorText(cause)) } finally { setBusy(false) }
  }
  const add = () => work(async () => onAdd(await presetReskinSource(preset, remainingFrames, maxCell)))
  const download = () => work(async () => downloadBlob(await presetSourceZip(preset), `${preset.id}-mannequin.zip`))
  useEffect(() => {
    if (!initial || handedOver.current) return
    handedOver.current = true
    void add()
    // Only the preset present at mount is added; later prop changes are ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <details open={initial ? true : undefined} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{copy.summary}</summary>
    <Flex vertical gap={6} style={{ marginTop: 6 }}>
      <Typography.Text type="secondary">{copy.help}</Typography.Text>
      <Flex gap={12} align="center" wrap>
        <label>{copy.preset} <select aria-label={copy.preset} value={id} disabled={disabled || busy} onChange={event => setId(event.target.value as PresetId)}>
          {PRESET_IDS.map(value => <option key={value} value={value}>{MANNEQUIN_PRESETS[value].names[lang]}</option>)}
        </select></label>
        <Button disabled={disabled || busy} onClick={() => void add()}>{copy.add}</Button>
        <Button disabled={busy} onClick={() => void download()}>{copy.download}</Button>
      </Flex>
      <Typography.Text>{copy.geometry(preset.columns, presetRows(preset), preset.cellWidth, preset.cellHeight, frameCount(preset))}</Typography.Text>
      {hasStage(preset) && <Typography.Text type="secondary">{copy.stage(preset.stage.width, preset.stage.height)} {hasEffects(preset) ? copy.effects : ''}</Typography.Text>}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{preset.clips.map(clip => clip.names[lang]).join(' · ')}</Typography.Text>
      {preview && <img src={preview} alt={copy.previewAlt} style={{ imageRendering: 'pixelated', maxWidth: '100%', alignSelf: 'flex-start', background: CHECKER }} />}
    </Flex>
  </details>
}
