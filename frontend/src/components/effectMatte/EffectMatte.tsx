import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { App, Button, Segmented, Space, Spin, Typography } from 'antd'
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { useImageStash } from '../../stash/context'
import { baseName, downloadBlob, encodePng, readImageFile } from '../../lib/imageFileInput'
import {
  alphaMaskImage, applyEffectMatte, defaultEffectSettings, EFFECT_PRESETS, previewImage, sampleScreenColor,
  type EffectBackground, type EffectMatteSettings, type Rgb,
} from '../../lib/effectMatte'
import { effectMatteCopy } from './effectMatteCopy'
import EffectMatteControls from './EffectMatteControls'
import { IMAGE_UPLOAD_MAX_MB } from '../../config/imageUpload'

const { Text } = Typography
/** Same limit as the Matte uploader that hands images to this tool. */
const MAX_MB = IMAGE_UPLOAD_MAX_MB
/** Live preview resolution; the full-resolution matte runs only for download and stash. */
const PREVIEW_MAX_SIDE = 1024
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

type View = 'result' | 'alpha'
type Backdrop = 'checker' | 'black' | 'white'

interface Loaded {
  file: File
  image: ImageData
}

export interface EffectMatteProps {
  file: File
}

function useCanvasImage(image: ImageData | null): React.RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !image) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return ref
}

function settingsFor(image: ImageData, background: Exclude<EffectBackground, 'custom'>, model?: EffectMatteSettings['model']): { settings: EffectMatteSettings; sampled: boolean } {
  const sampled = sampleScreenColor(image, background)
  return { settings: defaultEffectSettings(background, sampled ?? EFFECT_PRESETS[background], model), sampled: !!sampled }
}

/** Translucent effect matte: continuous alpha for glow / smoke on a solid screen, with mask and backdrop checks. */
export default function EffectMatte({ file }: EffectMatteProps) {
  const { lang } = useLanguage()
  const c = effectMatteCopy[lang]
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState<File | null>(null)
  const [settings, setSettings] = useState<EffectMatteSettings>(() => defaultEffectSettings('black', [0, 0, 0]))
  const [view, setView] = useState<View>('result')
  const [backdrop, setBackdrop] = useState<Backdrop>('checker')

  useEffect(() => {
    let cancelled = false
    readImageFile(file, MAX_MB).then((image) => {
      if (cancelled) return
      setLoaded({ file, image })
      setSettings(settingsFor(image, 'black').settings)
    }, () => {
      if (!cancelled) setFailed(file)
    })
    return () => { cancelled = true }
  }, [file])

  const source = loaded?.file === file ? loaded.image : null
  const preview = useMemo(() => (source ? previewImage(source, PREVIEW_MAX_SIDE) : null), [source])
  const deferred = useDeferredValue(settings)
  const result = useMemo(() => (preview ? applyEffectMatte(preview, deferred) : null), [preview, deferred])
  const shown = useMemo(() => (result && view === 'alpha' ? alphaMaskImage(result) : result), [result, view])
  const sourceCanvas = useCanvasImage(source)
  const resultCanvas = useCanvasImage(shown)

  const preset = (background: Exclude<EffectBackground, 'custom'>) => {
    if (!source) return
    const next = settingsFor(source, background, settings.model)
    if (!next.sampled && background !== 'black') message.warning(c.sampleFailed)
    setSettings(next.settings)
  }

  const reset = () => {
    if (settings.background === 'custom') setSettings(defaultEffectSettings('custom', settings.key, settings.model))
    else preset(settings.background)
  }

  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!source) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.min(source.width - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * source.width)))
    const y = Math.min(source.height - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * source.height)))
    const i = (y * source.width + x) * 4
    const key: Rgb = [source.data[i]!, source.data[i + 1]!, source.data[i + 2]!]
    setSettings({ ...defaultEffectSettings('custom', key, settings.model === 'black' ? 'color' : settings.model), background: 'custom' })
  }

  const exportBlob = async (): Promise<Blob | null> => (source ? encodePng(applyEffectMatte(source, settings)) : null)
  const name = `${baseName(file.name, 'effect')}_fx.png`

  if (failed === file) return <Text type="danger">{c.loadFailed}</Text>
  if (!source) return <Space><Spin size="small" /><Text type="secondary">{c.loading}</Text></Space>

  const backdropStyle = backdrop === 'black' ? '#000' : backdrop === 'white' ? '#fff' : CHECKER
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }} data-testid="effect-matte">
      <EffectMatteControls settings={settings} onChange={setSettings} onPreset={preset} onReset={reset} c={c} />
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <Text strong style={{ display: 'block' }}>{c.source} <Text type="secondary" style={{ fontWeight: 'normal', fontSize: 12 }}>({c.pickHint})</Text></Text>
          <canvas ref={sourceCanvas} aria-label={c.source} onClick={pick}
            style={{ maxWidth: '100%', maxHeight: 360, cursor: 'crosshair', imageRendering: 'pixelated', background: CHECKER, display: 'block' }} />
        </div>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <Space wrap size="small" style={{ marginBottom: 6 }}>
            <Segmented size="small" value={view} onChange={(v) => setView(v as View)} options={[{ value: 'result', label: c.viewResult }, { value: 'alpha', label: c.viewAlpha }]} />
            <Segmented size="small" value={backdrop} onChange={(v) => setBackdrop(v as Backdrop)}
              options={[{ value: 'checker', label: c.checker }, { value: 'black', label: c.checkBlack }, { value: 'white', label: c.checkWhite }]} />
          </Space>
          <div data-testid="effect-matte-backdrop" data-backdrop={backdrop} style={{ background: backdropStyle, borderRadius: 6, padding: 8, display: 'inline-block', maxWidth: '100%' }}>
            <canvas ref={resultCanvas} aria-label={c.result} data-view={view} style={{ maxWidth: '100%', maxHeight: 360, imageRendering: 'pixelated', display: 'block' }} />
          </div>
          <Text type="secondary" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>{c.previewHint}</Text>
        </div>
      </div>
      <Space wrap>
        <Button type="primary" icon={<DownloadOutlined />} onClick={async () => {
          const blob = await exportBlob()
          if (blob) downloadBlob(blob, name)
        }}>{c.download}</Button>
        <Button icon={<InboxOutlined />} onClick={async () => {
          const blob = await exportBlob()
          if (!blob) return
          addImage(URL.createObjectURL(blob), name)
          message.success(c.stashed)
        }}>{c.stash}</Button>
      </Space>
    </Space>
  )
}
