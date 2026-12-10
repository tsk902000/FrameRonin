import { useEffect, useMemo, useRef, useState } from 'react'
import { CaretRightOutlined, DownloadOutlined, PauseOutlined, VerticalRightOutlined } from '@ant-design/icons'
import { Button, Flex, Input, InputNumber, Select, Tag, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { MAX_RESULT_NAME, cleanName } from '../../lib/customActions/result'
import { downloadBlob, imageDataToCanvas } from '../../lib/imageFileInput'
import { PARALLAX_COPY } from '../../lib/parallax/copy'
import { exportName, godotParallaxZip, parallaxZip } from '../../lib/parallax/exports'
import { basePixels, joinedLayers, type ParallaxLayer, type ParallaxResult } from '../../lib/parallax/results'
import { MAX_DRIFT, MAX_SPEED, WRAP_MODES, inFront, type ViewSize, type WrapMode } from '../../lib/parallax/types'
import { unityParallaxPackage } from '../../lib/parallax/unity'
import { DEFAULT_PACE, drawView, type DrawnLayer } from '../../lib/parallax/view'
import { errorText } from '../../lib/spriteCanvas'

interface Props { result: ParallaxResult; onChange: (result: ParallaxResult) => void }

const MAX_PACE = 600
/** Longest step of the camera between two frames, in seconds, so a tab that was in the background does not jump ahead. */
const MAX_STEP = 0.1

/**
 * The view of a game whose camera travels to the right: every layer slides at its own speed and repeats across the
 * view. Paused, it shows one still frame; the canvas carries the camera's position for tests and assistive tools.
 */
function ParallaxPreview({ layers, view, label }: { layers: readonly DrawnLayer[]; view: ViewSize; label: string }) {
  const { lang } = useLanguage()
  const copy = PARALLAX_COPY[lang]
  const canvas = useRef<HTMLCanvasElement>(null)
  const travel = useRef({ camera: 0, seconds: 0 })
  // People who asked for less motion start with a still picture.
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [pace, setPace] = useState(DEFAULT_PACE)
  const [restarts, setRestarts] = useState(0)

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const show = () => {
      drawView(ctx, layers, view, travel.current.camera, travel.current.seconds)
      element.dataset.camera = String(Math.round(travel.current.camera))
    }
    show()
    if (!playing) return
    let frame = 0, last = performance.now()
    const tick = (now: number) => {
      const elapsed = Math.min(MAX_STEP, (now - last) / 1000)
      last = now
      travel.current = { camera: travel.current.camera + pace * elapsed, seconds: travel.current.seconds + elapsed }
      show()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [layers, view, playing, pace, restarts])

  function restart() {
    travel.current = { camera: 0, seconds: 0 }
    setRestarts(count => count + 1)
  }

  return <Flex vertical gap={8}>
    <canvas ref={canvas} className="bg-view" width={view[0]} height={view[1]} role="img" aria-label={label} data-playing={playing} />
    <Flex gap={8} wrap align="center">
      <Button icon={playing ? <PauseOutlined /> : <CaretRightOutlined />} onClick={() => setPlaying(!playing)}>{playing ? copy.pause : copy.play}</Button>
      <Button icon={<VerticalRightOutlined />} onClick={restart}>{copy.restart}</Button>
      <label>{copy.cameraSpeed} <InputNumber aria-label={copy.cameraSpeed} min={-MAX_PACE} max={MAX_PACE} step={10} precision={0} value={pace}
        onChange={value => { if (value !== null) setPace(value) }} /></label>
    </Flex>
  </Flex>
}

/** A finished background: the scrolling preview, every layer's speed, drift and way of repeating, and the downloads. */
export default function ParallaxResultView({ result, onChange }: Props) {
  const { lang } = useLanguage()
  const copy = PARALLAX_COPY[lang], studio = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  // The stored layer images never change within a background; the page mounts this view anew for another one.
  const [source] = useState(result)
  const [bases, setBases] = useState<ImageData[] | null>(null)
  const [name, setName] = useState(result.name)
  const [busy, setBusy] = useState('')
  const fileName = exportName(result)

  useEffect(() => {
    let alive = true
    basePixels(source).then(pixels => { if (alive) setBases(pixels) }, error => { if (alive) void message.error(errorText(error)) })
    return () => { alive = false }
  }, [source])

  // Every layer as it repeats, and the same as canvases for the preview.
  const joined = useMemo(() => bases ? joinedLayers(result, bases) : null, [result, bases])
  const drawn = useMemo(() => joined ? joined.map((item, index) => ({
    canvas: imageDataToCanvas(item.image), speed: result.layers[index]!.speed, drift: result.layers[index]!.drift,
  })) : [], [joined, result.layers])

  function commitName() {
    const next = cleanName(name, MAX_RESULT_NAME) || result.name
    setName(next)
    if (next !== result.name) onChange({ ...result, name: next })
  }

  function patch(index: number, change: Partial<ParallaxLayer>) {
    onChange({ ...result, layers: result.layers.map((layer, at) => at === index ? { ...layer, ...change } : layer) })
  }

  async function download(kind: string, file: string, build: (images: ImageData[]) => Promise<Blob>) {
    if (!joined) return
    setBusy(kind)
    try {
      downloadBlob(await build(joined.map(item => item.image)), file)
    } catch (error) {
      void message.error(errorText(error))
    } finally {
      setBusy('')
    }
  }

  return <section className="ca-section" aria-labelledby="bg-result">
    <Typography.Title level={4} id="bg-result">{result.name}</Typography.Title>
    <Typography.Paragraph type="secondary">{fill(copy.resultInfo, { n: result.layers.length, w: result.view[0], h: result.view[1] })}</Typography.Paragraph>
    <ParallaxPreview layers={drawn} view={result.view} label={`${copy.preview}: ${result.name}`} />
    <label style={{ display: 'block', marginTop: 12 }}>{studio.resultName} <Input aria-label={studio.resultName} value={name} maxLength={MAX_RESULT_NAME} style={{ maxWidth: 280 }}
      onChange={event => setName(event.target.value)} onBlur={commitName} onPressEnter={commitName} /></label>

    <Typography.Title level={5} style={{ marginTop: 16 }}>{copy.layers}</Typography.Title>
    <div className="bg-layers-wrap">
      <table className="bg-layers">
        <thead>
          <tr>{[copy.layer, copy.size, copy.speed, copy.drift, copy.wrap, copy.join].map(heading => <th key={heading} scope="col">{heading}</th>)}</tr>
        </thead>
        <tbody>
          {result.layers.map((layer, index) => {
            const item = joined?.[index]
            const names = { name: layer.label }
            return <tr key={layer.id} data-layer={layer.slug}>
              <th scope="row">{layer.label} {inFront(layer.speed) && <Tag color="gold">{copy.inFront}</Tag>}</th>
              <td data-size>{item ? `${item.image.width}×${item.image.height}` : '…'}</td>
              <td><InputNumber aria-label={fill(copy.speedOf, names)} min={0} max={MAX_SPEED} step={0.05} precision={2} value={layer.speed}
                onChange={value => { if (value !== null) patch(index, { speed: value }) }} /></td>
              <td><InputNumber aria-label={fill(copy.driftOf, names)} min={-MAX_DRIFT} max={MAX_DRIFT} step={1} precision={0} value={layer.drift}
                onChange={value => { if (value !== null) patch(index, { drift: value }) }} /></td>
              <td><Select<WrapMode> aria-label={fill(copy.wrapOf, names)} value={layer.wrap} style={{ width: 150 }} onChange={wrap => patch(index, { wrap })}
                options={WRAP_MODES.map(mode => ({ value: mode, label: copy.wraps[mode] }))} /></td>
              <td>{item && <Tag color={item.visible ? 'red' : 'green'} data-seam={item.visible ? 'shows' : 'none'}>{item.visible ? copy.seamShows : copy.seamNone}</Tag>}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
    <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>{copy.speedHint}</Typography.Paragraph>
    <Typography.Paragraph type="secondary">{copy.wrapHint}</Typography.Paragraph>

    <Flex gap={8} wrap style={{ marginTop: 16 }}>
      <Button icon={<DownloadOutlined />} loading={busy === 'zip'} disabled={!joined}
        onClick={() => void download('zip', `${fileName}.zip`, images => parallaxZip(result, images, lang))}>{copy.downloadZip}</Button>
      <Button icon={<DownloadOutlined />} loading={busy === 'godot'} disabled={!joined}
        onClick={() => void download('godot', `${fileName}-godot.zip`, images => godotParallaxZip(result, images, lang))}>{copy.downloadGodot}</Button>
      <Button icon={<DownloadOutlined />} loading={busy === 'unity'} disabled={!joined}
        onClick={() => void download('unity', `${fileName}.unitypackage`, async images => (await unityParallaxPackage(result, images, lang)).blob)}>{shared.downloadUnity}</Button>
    </Flex>
    <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>{copy.zipHint}</Typography.Paragraph>
    <Typography.Paragraph type="secondary">{copy.engines}</Typography.Paragraph>
  </section>
}
