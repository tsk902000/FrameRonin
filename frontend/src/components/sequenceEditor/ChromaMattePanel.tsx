import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Alert, Button, Flex, Spin, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import {
  applyChromaMatte, CHROMA_LIMITS, CHROMA_PRESETS, defaultChromaSettings, hexToRgb, pickColor, rgbToHex,
  type ChromaSettings, type Rgb,
} from '../../lib/chromaMatte'
import { previewImage } from '../../lib/effectMatte'
import { imageCanvas, resizeNearest } from '../../lib/sequenceFrameOps'
import { fill } from './sequenceEditorCopy'
import { ImagePreview, NumberField, PANEL_CHECKER, type AdjustPanelProps } from './PanelParts'
import type { SequenceSource } from './EffectCutoutPanel'
import { frameAt } from './editorUtils'
import { resultToolsCopy, type ResultToolsCopy } from './resultToolsCopy'
import { useSourceCells } from './useSourceCells'

const PREVIEW_SIDE = 224

interface PickableProps {
  image: ImageData
  label: string
  onPick: (x: number, y: number) => void
}

/** Source cell drawn crisp with a crosshair; a click reports the image pixel under the pointer. */
function PickableImage({ image, label, onPick }: PickableProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.putImageData(image, 0, 0)
  }, [image])
  const factor = Math.min(8, PREVIEW_SIDE / Math.max(image.width, image.height))
  const pick = (event: MouseEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = Math.floor(((event.clientX - box.left) / box.width) * image.width)
    const y = Math.floor(((event.clientY - box.top) / box.height) * image.height)
    onPick(Math.min(image.width - 1, Math.max(0, x)), Math.min(image.height - 1, Math.max(0, y)))
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ fontSize: 12 }}>{label}</figcaption>
    <canvas ref={ref} aria-label={label} onClick={pick} style={{ background: PANEL_CHECKER, imageRendering: 'pixelated', display: 'block',
      cursor: 'crosshair', width: image.width * factor, height: image.height * factor }} />
  </figure>
}

interface ChromaControlsProps {
  settings: ChromaSettings
  change: (settings: ChromaSettings) => void
  busy: boolean
  t: ResultToolsCopy
}

function ChromaControls({ settings, change, busy, t }: ChromaControlsProps) {
  const set = (patch: Partial<ChromaSettings>) => change({ ...settings, ...patch })
  const preset = (key: Rgb) => <Button size="small" disabled={busy} aria-pressed={rgbToHex(settings.key) === rgbToHex(key)}
    onClick={() => set({ key })}>{key === CHROMA_PRESETS.green ? t.chromaGreen : t.chromaBlue}</Button>
  return <Flex vertical gap={8}>
    <Flex gap={8} align="center" wrap="wrap">
      <label>{t.chromaKey} <input type="color" aria-label={t.chromaKey} value={rgbToHex(settings.key)} disabled={busy}
        onChange={event => set({ key: hexToRgb(event.target.value) })} /></label>
      <Typography.Text code>{rgbToHex(settings.key)}</Typography.Text>
      {preset(CHROMA_PRESETS.green)}
      {preset(CHROMA_PRESETS.blue)}
    </Flex>
    <Flex gap={16} wrap="wrap">
      <NumberField label={t.chromaTolerance} {...CHROMA_LIMITS.tolerance} value={settings.tolerance} disabled={busy} onChange={tolerance => set({ tolerance })} />
      <NumberField label={t.chromaSmoothness} {...CHROMA_LIMITS.smoothness} value={settings.smoothness} disabled={busy} onChange={smoothness => set({ smoothness })} />
      <NumberField label={t.chromaSpill} {...CHROMA_LIMITS.spill} value={settings.spill} disabled={busy} onChange={spill => set({ spill })} />
      <NumberField label={t.chromaErosion} {...CHROMA_LIMITS.erosion} value={settings.erosion} disabled={busy} onChange={erosion => set({ erosion })} />
    </Flex>
  </Flex>
}

export interface ChromaMattePanelProps extends AdjustPanelProps {
  source?: SequenceSource
}

/** Chroma key rebuilt from the untouched source cells: pick a key colour on the original, preview live, then apply. */
export function ChromaMattePanel({ frames, cursor, busy, apply, run, source }: ChromaMattePanelProps) {
  const { lang } = useLanguage()
  const t = resultToolsCopy[lang]
  const cells = useSourceCells(source)
  const [settings, setSettings] = useState<ChromaSettings>(() => defaultChromaSettings())
  const [note, setNote] = useState('')
  const deferred = useDeferredValue(settings)
  const cell = cells.images[frameAt(frames, cursor)?.sourceIndex ?? -1]
  const preview = useMemo(() => (cell ? previewImage(applyChromaMatte(cell, deferred), PREVIEW_SIDE) : null), [cell, deferred])
  if (!source) return <Typography.Text type="secondary">{t.chromaSource}</Typography.Text>
  if (cells.error) return <Alert type="error" title={cells.error} />
  if (!cell) return <Spin size="small" />
  const pick = (x: number, y: number) => {
    const color = pickColor(cell, x, y)
    if (!color) { setNote(t.chromaTransparent); return }
    setSettings({ ...settings, key: color })
    setNote(fill(t.chromaPicked, { color: rgbToHex(color), x, y }))
  }
  const rebuild = () => apply(frames.map(frame => {
    const image = cells.images[frame.sourceIndex ?? -1]
    if (!image) throw new Error('Missing source cell')
    const matte = resizeNearest(applyChromaMatte(image, settings), frame.canvas.width, frame.canvas.height)
    return { ...frame, canvas: imageCanvas(matte), edited: true }
  }))
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.chromaHint}</Typography.Text>
    <ChromaControls settings={settings} change={setSettings} busy={busy} t={t} />
    <Flex gap={16} wrap="wrap" align="start">
      <PickableImage image={cell} label={t.chromaOriginal} onPick={pick} />
      <ImagePreview image={preview} label={t.chromaPreview} fit={PREVIEW_SIDE} />
    </Flex>
    {note && <Typography.Text role="status">{note}</Typography.Text>}
    <div><Button type="primary" loading={busy} onClick={() => run(rebuild)}>{t.chromaApply}</Button></div>
  </Flex>
}
