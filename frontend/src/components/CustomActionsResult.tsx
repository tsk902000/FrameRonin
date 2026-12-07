import { useCallback, useEffect, useMemo, useState } from 'react'
import { EditOutlined, PauseOutlined, CaretRightOutlined, SwapOutlined } from '@ant-design/icons'
import { Button, Flex, InputNumber, Segmented, Select, Switch, Tag, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import type { AtlasRow } from '../lib/customActions/jobs'
import { actionGrips, buildLayers, loadCanvas, mirrorRow, type LayerSet } from '../lib/customActions/layers'
import { maxPlusOneClips, resultClips } from '../lib/customActions/manifest'
import type { CustomResult, WeaponConfig } from '../lib/customActions/result'
import { mirrorGrips, setFrameGrip, stepAssignment } from '../lib/customActions/weaponConfig'
import { variantById } from '../lib/customActions/weapons'
import CustomActionsDownloads from './CustomActionsDownloads'
import CustomActionsEditModal from './CustomActionsEditModal'
import CustomActionsPlayer, { FIT_BOX } from './CustomActionsPlayer'
import CustomActionsWeapons from './CustomActionsWeapons'

interface Props { result: CustomResult; onChange: (result: CustomResult) => void; onSave: (result: CustomResult) => void }
type Zoom = 1 | 2 | 3 | 4 | 'fit'

function typing() {
  const element = document.activeElement
  return element instanceof HTMLElement && (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName))
}

function useSheetCanvas(file?: File): HTMLCanvasElement | null {
  const [state, setState] = useState<{ file?: File; canvas: HTMLCanvasElement | null }>({ canvas: null })
  useEffect(() => {
    if (!file) return
    let alive = true
    loadCanvas(file).then(canvas => { if (alive) setState({ file, canvas }) })
      .catch(error => { if (alive) void message.error(error instanceof Error ? error.message : String(error)) })
    return () => { alive = false }
  }, [file])
  return state.file === file ? state.canvas : null
}

export default function CustomActionsResult({ result, onChange, onSave }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const back = useSheetCanvas(result.atlas)
  const maxCanvas = useSheetCanvas(result.maxPlusOne)
  const edited = useSheetCanvas(result.composite)
  const maxOnly = result.rows.length === 0
  const [editing, setEditing] = useState<HTMLCanvasElement | null>(null)
  const [clipIndex, setClipIndex] = useState(0)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [zoom, setZoom] = useState<Zoom>(2)
  const [showWeapon, setShowWeapon] = useState(true)
  const clips = useMemo(() => [...resultClips(result, lang), ...(result.maxPlusOne ? maxPlusOneClips() : [])], [result, lang])
  const layers: LayerSet | null = useMemo(() => back ? buildLayers(back, result.rows, result.cell, result.weapon) : null, [back, result.rows, result.cell, result.weapon])
  // An edited composite replaces the generated one for PNG and composite exports; the separate layers stay original.
  const exportLayers: LayerSet | null = layers && edited ? { ...layers, composite: edited } : layers
  const clip = clips[Math.min(clipIndex, clips.length - 1)]
  const custom = clipIndex < result.rows.length
  const row = custom ? result.rows[clipIndex] : undefined
  const current = frame % clip.frames.length
  const rect = clip.frames[current]
  const armed = custom && result.weapon.enabled && !!row && !!variantById(result.weapon.assignments[row.id])
  const grip = armed && row ? actionGrips(row, result.cell, result.weapon)[current] : undefined
  const scale = zoom === 'fit' ? Math.min(FIT_BOX / rect.w, FIT_BOX / rect.h) : zoom
  const source = custom ? (layers ? (edited ?? (showWeapon && result.weapon.enabled ? layers.composite : layers.back)) : null) : maxCanvas
  // Weapon changes redraw the composite, so a hand edit of the old composite no longer applies.
  const setWeapon = useCallback((weapon: WeaponConfig) => onChange({ ...result, weapon, composite: undefined }), [result, onChange])
  const saveEdit = (file: File) => onChange(maxOnly ? { ...result, atlas: file, maxPlusOne: file } : { ...result, composite: file })
  const [mirroring, setMirroring] = useState(false)

  /** Flips one action left-right in the character layer, a hand-edited composite and the hand-placed grips. */
  async function mirror(index: number, action: AtlasRow, label: string) {
    setMirroring(true)
    try {
      const atlas = await mirrorRow(result.atlas, index, action.frames, result.cell)
      const composite = result.composite ? await mirrorRow(result.composite, index, action.frames, result.cell) : undefined
      onChange({ ...result, atlas, composite, weapon: mirrorGrips(result.weapon, action.id, result.cell) })
      void message.success(fill(copy.mirrored, { action: label }))
    } catch (error) {
      void message.error(error instanceof Error ? error.message : String(error))
    } finally { setMirroring(false) }
  }

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setFrame(value => value + 1), 1000 / result.fps)
    return () => window.clearInterval(timer)
  }, [playing, result.fps])

  useEffect(() => {
    if (!custom || !row || !result.weapon.enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (typing() || event.ctrlKey || event.metaKey || event.altKey || (event.code !== 'BracketLeft' && event.code !== 'BracketRight')) return
      event.preventDefault()
      setWeapon(stepAssignment(result.weapon, row.id, event.code === 'BracketLeft' ? -1 : 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [custom, row, result.weapon, setWeapon])

  return <section className="ca-section" aria-labelledby="ca-result">
    <Typography.Title level={4} id="ca-result">{copy.result} · {result.name}</Typography.Title>
    <Flex gap={16} wrap align="start">
      <CustomActionsPlayer source={source} rect={rect} scale={scale} grip={grip} label={`${copy.previewAlt} · ${clip.label}`}
        onPick={armed && row ? (x, y) => setWeapon(setFrameGrip(result.weapon, row.id, current, [Math.round(x), Math.round(y)])) : undefined} />
      <Flex vertical gap={10} style={{ minWidth: 260, flex: 1 }}>
        <label>{copy.action} <Select aria-label={copy.action} value={clipIndex} style={{ minWidth: 240 }}
          onChange={value => { setClipIndex(value); setFrame(0) }} options={clips.map((item, index) => ({ value: index, label: item.label }))} /></label>
        {custom && row && <Flex gap={8} align="center" wrap>
          <Typography.Text type="secondary">{fill(copy.shouldFace, { facing: copy[clip.facing] })}</Typography.Text>
          <Button size="small" icon={<SwapOutlined />} title={copy.mirrorHint} loading={mirroring}
            onClick={() => void mirror(clipIndex, row, clip.label)}>{copy.mirror}</Button>
        </Flex>}
        <Flex gap={8} align="center" wrap>
          <Button icon={playing ? <PauseOutlined /> : <CaretRightOutlined />} onClick={() => setPlaying(!playing)}>{playing ? copy.pause : copy.play}</Button>
          <Typography.Text role="status">{fill(copy.frame, { i: current + 1, n: clip.frames.length })}</Typography.Text>
        </Flex>
        <Segmented<Zoom> aria-label={copy.zoom} value={zoom} onChange={setZoom}
          options={[...([1, 2, 3, 4] as const).map(value => ({ value: value as Zoom, label: `${value}×` })), { value: 'fit' as Zoom, label: copy.fit }]} />
        <Flex gap={12} align="center" wrap>
          <label>{copy.fps} <InputNumber aria-label={copy.fps} min={1} max={30} precision={0} value={result.fps}
            onChange={value => { if (value !== null) onChange({ ...result, fps: value }) }} /></label>
          <Flex gap={6} align="center"><Switch aria-label={copy.weapons} checked={result.weapon.enabled}
            onChange={enabled => setWeapon({ ...result.weapon, enabled })} />{copy.weapons}</Flex>
        </Flex>
      </Flex>
    </Flex>
    {custom && row && result.weapon.enabled && <div style={{ marginTop: 12 }}>
      <Typography.Title level={5}>{copy.weapons}</Typography.Title>
      <CustomActionsWeapons config={result.weapon} actionId={row.id} cell={result.cell} showWeapon={showWeapon} onShowWeapon={setShowWeapon} onChange={setWeapon} />
    </div>}
    {exportLayers && <Flex gap={8} wrap align="center" style={{ marginTop: 16 }}>
      <Button icon={<EditOutlined />} onClick={() => setEditing(maxOnly ? maxCanvas : exportLayers.composite)}>{copy.editImage}</Button>
      {result.composite && <><Tag color="gold">{copy.edited}</Tag>
        <Button size="small" onClick={() => onChange({ ...result, composite: undefined })}>{copy.discardEdit}</Button></>}
    </Flex>}
    {exportLayers && <div style={{ marginTop: 16 }}>
      <CustomActionsDownloads result={result} layers={exportLayers} onSave={() => onSave(result)}
        onReplaceAtlas={atlas => onChange(maxOnly ? { ...result, atlas, maxPlusOne: atlas } : { ...result, atlas, composite: undefined })} />
    </div>}
    <CustomActionsEditModal source={editing} maxOnly={maxOnly} onClose={() => setEditing(null)} onSave={saveEdit} />
  </section>
}
