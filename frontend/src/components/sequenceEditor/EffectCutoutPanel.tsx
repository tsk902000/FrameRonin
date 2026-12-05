import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Flex, Segmented, Spin, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { readSequenceSheet } from '../../lib/sequenceFrames'
import { frameImage, imageCanvas, resizeNearest } from '../../lib/sequenceFrameOps'
import {
  applyEffectMatte, defaultEffectSettings, EFFECT_PRESETS, previewImage, sampleScreenColor,
  type EffectBackground, type EffectMatteSettings,
} from '../../lib/effectMatte'
import EffectMatteControls from '../effectMatte/EffectMatteControls'
import { effectMatteCopy } from '../effectMatte/effectMatteCopy'
import { ImagePreview, type AdjustPanelProps } from './PanelParts'
import { frameAt } from './editorUtils'

type Screen = Exclude<EffectBackground, 'custom'>
const DETECT_ORDER: readonly Screen[] = ['green', 'blue', 'magenta', 'white']
const PREVIEW_SIDE = 256

export interface SequenceSource {
  file: File
  columns: number
  rows: number
}

function screenSettings(image: ImageData, background: Screen, model?: EffectMatteSettings['model']): EffectMatteSettings {
  return defaultEffectSettings(background, sampleScreenColor(image, background) ?? EFFECT_PRESETS[background], model)
}

/** Picks the first screen colour found on the cell border, falling back to a black screen. */
function detectScreen(image: ImageData): EffectMatteSettings {
  const found = DETECT_ORDER.find(background => sampleScreenColor(image, background))
  return screenSettings(image, found ?? 'black')
}

export interface EffectCutoutPanelProps extends AdjustPanelProps {
  source?: SequenceSource
}

/** Soft translucent key rebuilt from the untouched source sheet cells (reuses the Translucent FX matte). */
export function EffectCutoutPanel({ frames, cursor, busy, apply, run, copy, source }: EffectCutoutPanelProps) {
  const { lang } = useLanguage()
  const c = effectMatteCopy[lang]
  const [cells, setCells] = useState<{ file: File; images: ImageData[] } | null>(null)
  const [failed, setFailed] = useState('')
  const [settings, setSettings] = useState<EffectMatteSettings | null>(null)
  const [view, setView] = useState<'cutout' | 'original'>('cutout')
  const file = source?.file
  const columns = source?.columns ?? 1
  const rows = source?.rows ?? 1
  useEffect(() => {
    if (!file) return
    let cancelled = false
    readSequenceSheet(file, columns, rows).then(list => {
      if (cancelled) return
      const images = list.map(frameImage)
      setCells({ file, images })
      setSettings(detectScreen(images[0]!))
    }, cause => { if (!cancelled) setFailed(String(cause)) })
    return () => { cancelled = true }
  }, [file, columns, rows])
  const deferred = useDeferredValue(settings)
  const cell = cells?.file === file ? cells?.images[frameAt(frames, cursor)?.sourceIndex ?? -1] : undefined
  const small = useMemo(() => (cell ? previewImage(cell, PREVIEW_SIDE) : null), [cell])
  const shown = useMemo(() => (small && deferred && view === 'cutout' ? applyEffectMatte(small, deferred) : small), [small, deferred, view])
  if (!file) return <Typography.Text type="secondary">{copy.effectSource}</Typography.Text>
  if (failed) return <Alert type="error" title={failed} />
  if (!cells || !settings) return <Flex gap={8} align="center"><Spin size="small" /><Typography.Text type="secondary">{copy.loading}</Typography.Text></Flex>
  const preset = (background: Screen) => setSettings(screenSettings(cells.images[0]!, background, settings.model))
  const reset = () => settings.background === 'custom' ? setSettings(defaultEffectSettings('custom', settings.key, settings.model)) : preset(settings.background)
  const rebuild = () => apply(frames.map(frame => {
    const source = cells.images[frame.sourceIndex ?? -1]
    if (!source) throw new Error('Missing source cell')
    const matte = resizeNearest(applyEffectMatte(source, settings), frame.canvas.width, frame.canvas.height)
    return { ...frame, canvas: imageCanvas(matte), edited: true }
  }))
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.effectHint}</Typography.Text>
    <EffectMatteControls settings={settings} onChange={setSettings} onPreset={preset} onReset={reset} c={c} />
    <Segmented value={view} onChange={value => setView(value as typeof view)}
      options={[{ value: 'cutout', label: copy.showCutout }, { value: 'original', label: copy.showOriginal }]} />
    <ImagePreview image={shown} label={copy.effectPreview} fit={200} />
    <div><Button type="primary" loading={busy} onClick={() => run(rebuild)}>{copy.effectApply}</Button></div>
  </Flex>
}
