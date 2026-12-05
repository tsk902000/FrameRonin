import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Radio } from 'antd'
import { useLanguage } from '../../i18n/context'
import { encodePng } from '../../lib/imageFileInput'
import { buildMapLayerZip, hexColor, segmentMap, type SegmentMode, type SegmentOptions, type Segmentation } from '../../lib/wawajiMapLayers'
import { canvasPixels, errorMessage, saveBlob, WAWAJI_COPY } from './wawajiCopy'

type Tool = 'brush' | 'erase' | 'pick'
const DEFAULTS: SegmentOptions = {
  mode: 'alpha', alphaThreshold: 128, minRegion: 16, tileSize: 16, boundaryColor: '#000000', tolerance: 24, fill: 'inpaint', markerColor: '#ff00ff',
}

function maskPoint(event: React.PointerEvent<HTMLCanvasElement>): [number, number] {
  const canvas = event.currentTarget
  const bounds = canvas.getBoundingClientRect()
  return [Math.floor((event.clientX - bounds.left) * canvas.width / bounds.width), Math.floor((event.clientY - bounds.top) * canvas.height / bounds.height)]
}

export default function WawajiMapLayersPanel({ canvas, stem }: { canvas: HTMLCanvasElement; stem: string }) {
  const { lang } = useLanguage()
  const c = WAWAJI_COPY[lang]
  const [options, setOptions] = useState<SegmentOptions>(DEFAULTS)
  const [tool, setTool] = useState<Tool>('brush')
  const [brush, setBrush] = useState({ size: 8, color: '#ff3b30' })
  const [result, setResult] = useState<Segmentation>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const base = useRef<HTMLCanvasElement>(null)
  const mask = useRef<HTMLCanvasElement>(null)
  const painting = useRef(false)
  const set = <K extends keyof SegmentOptions>(key: K, value: SegmentOptions[K]) => { setOptions(old => ({ ...old, [key]: value })); setResult(undefined) }

  useEffect(() => {
    const target = base.current
    if (!target) return
    target.width = canvas.width
    target.height = canvas.height
    target.getContext('2d')!.drawImage(canvas, 0, 0)
    const overlay = mask.current
    if (overlay && (overlay.width !== canvas.width || overlay.height !== canvas.height)) {
      overlay.width = canvas.width
      overlay.height = canvas.height
    }
  }, [canvas, options.mode])

  function paint(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = event.currentTarget.getContext('2d', { willReadFrequently: true })!
    const [x, y] = maskPoint(event)
    if (tool === 'pick') {
      const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data
      if (a) setBrush(old => ({ ...old, color: '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('') }))
      return
    }
    const half = Math.floor(brush.size / 2)
    if (tool === 'erase') ctx.clearRect(x - half, y - half, brush.size, brush.size)
    else { ctx.fillStyle = brush.color; ctx.fillRect(x - half, y - half, brush.size, brush.size) }
    setResult(undefined)
  }

  function analyze(): Segmentation {
    if (options.mode === 'outline') hexColor(options.boundaryColor)
    const label = options.mode === 'label' && mask.current ? canvasPixels(mask.current) : undefined
    const found = segmentMap(canvasPixels(canvas), options, label)
    setResult(found)
    return found
  }

  async function download() {
    setBusy(true); setError('')
    try {
      const found = result ?? analyze()
      saveBlob(await buildMapLayerZip(canvasPixels(canvas), found, options, encodePng), `${stem}-map-layers.zip`)
    } catch (cause) {
      setError(errorMessage(c, cause))
    } finally {
      setBusy(false)
    }
  }

  const number = (key: 'alphaThreshold' | 'minRegion' | 'tileSize' | 'tolerance', min: number, max: number) => <label key={key}>{c[key]} <input type="number" min={min} max={max}
    value={options[key]} style={{ width: 70 }} onChange={e => set(key, Math.max(min, Math.min(max, Math.round(Number(e.target.value) || min))))} /></label>
  return <Flex vertical gap={8}>
    <Radio.Group aria-label={c.mode} value={options.mode} onChange={e => set('mode', e.target.value as SegmentMode)}
      options={[{ value: 'alpha', label: c.alpha }, { value: 'label', label: c.label }, { value: 'outline', label: c.outline }]} />
    <Flex gap={10} wrap="wrap" align="center">
      {options.mode === 'alpha' && number('alphaThreshold', 1, 255)}
      {options.mode === 'outline' && <>
        <label>{c.boundary} <input type="color" value={options.boundaryColor} onChange={e => set('boundaryColor', e.target.value)} /></label>
        {number('tolerance', 0, 255)}
      </>}
      {number('minRegion', 1, 1_000_000)}
      {number('tileSize', 1, 1024)}
    </Flex>
    <Flex gap={10} wrap="wrap" align="center">
      <span>{c.fill}</span>
      <Radio.Group aria-label={c.fill} value={options.fill} onChange={e => set('fill', e.target.value)}
        options={[{ value: 'inpaint', label: c.inpaint }, { value: 'marker', label: c.marker }]} />
      {options.fill === 'marker' && <label>{c.markerColor} <input type="color" value={options.markerColor} onChange={e => set('markerColor', e.target.value)} /></label>}
    </Flex>
    {options.mode === 'label' && <Flex gap={8} wrap="wrap" align="center">
      {(['brush', 'erase', 'pick'] as const).map(item => <Button key={item} size="small" type={tool === item ? 'primary' : 'default'} aria-pressed={tool === item} onClick={() => setTool(item)}>{c[item]}</Button>)}
      <label>{c.brushSize} <input type="number" min={1} max={256} value={brush.size} style={{ width: 60 }} onChange={e => setBrush(old => ({ ...old, size: Math.max(1, Math.min(256, Number(e.target.value) || 1)) }))} /></label>
      <label>{c.brushColor} <input type="color" value={brush.color} onChange={e => setBrush(old => ({ ...old, color: e.target.value }))} /></label>
      <Button size="small" onClick={() => { mask.current?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); setResult(undefined) }}>{c.clearMask}</Button>
    </Flex>}
    <div style={{ position: 'relative', alignSelf: 'flex-start', maxWidth: '100%', lineHeight: 0 }}>
      <canvas ref={base} style={{ maxWidth: '100%', maxHeight: 360, imageRendering: 'pixelated' }} />
      {options.mode === 'label' && <canvas ref={mask} aria-label={c.maskCanvas} width={canvas.width} height={canvas.height}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.55, imageRendering: 'pixelated', cursor: 'crosshair', touchAction: 'none' }}
        onPointerDown={e => { painting.current = true; e.currentTarget.setPointerCapture(e.pointerId); paint(e) }}
        onPointerMove={e => { if (painting.current && tool !== 'pick') paint(e) }}
        onPointerUp={() => { painting.current = false }} />}
    </div>
    <Flex gap={8} wrap="wrap" align="center">
      <Button onClick={() => { setError(''); try { analyze() } catch (cause) { setError(errorMessage(c, cause)) } }}>{c.analyze}</Button>
      {result && <output aria-live="polite">{c.regions(result.regions.length)}</output>}
      <Button type="primary" loading={busy} onClick={() => void download()}>{c.layersZip}</Button>
    </Flex>
    {error && <Alert type="error" showIcon title={error} role="alert" />}
  </Flex>
}
