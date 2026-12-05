import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { App, Button, Col, Empty, Flex, Progress, Row, Typography } from 'antd'
import { ClearOutlined, DownloadOutlined, InboxOutlined, SaveOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { drawComposition } from '../lib/gifComposer/model'
import { useImageStash } from '../stash/context'
import GifComposerTimeline from './gifComposer/GifComposerTimeline'
import { errorText, gifComposerCopy, type GifComposerCopy } from './gifComposer/gifComposerCopy'
import GifLayerPanel from './gifComposer/GifLayerPanel'
import GifSourcePanel from './gifComposer/GifSourcePanel'
import GifStashStrip from './gifComposer/GifStashStrip'
import { useGifComposition, type GifComposition } from './gifComposer/useGifComposition'

const ZOOMS = [50, 100, 200, 300, 400, 'fit'] as const
type Zoom = (typeof ZOOMS)[number]
const CHECKER = 'repeating-conic-gradient(#ddd 0% 25%, white 0% 50%) 0 0 / 16px 16px'

function usePlayback(c: GifComposition) {
  const [playing, setPlaying] = useState<{ startedAt: number; startTime: number } | null>(null)
  const { timeline, setFrame } = c
  const canPlay = !c.busy && !!timeline && timeline.times.length > 1 && c.layers.some(layer => layer.visible)
  useEffect(() => {
    if (!playing || !canPlay || !timeline) return
    let handle = 0
    const tick = (now: number) => {
      const elapsed = (playing.startTime + now - playing.startedAt) % timeline.duration
      const index = timeline.times.findIndex((time, i) => elapsed >= time && elapsed < time + timeline.delays[i])
      setFrame(Math.max(0, index))
      handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [canPlay, playing, setFrame, timeline])
  const play = () => setPlaying({ startedAt: performance.now(), startTime: timeline?.times[c.frame] ?? 0 })
  return { playing: !!playing && canPlay, canPlay, play, pause: () => setPlaying(null) }
}

interface PreviewProps {
  c: GifComposition
  copy: GifComposerCopy
  zoom: Zoom
  onInteract: () => void
}

function PreviewCanvas({ c, copy, zoom, onInteract }: PreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ pointer: number; x: number; y: number; startX: number; startY: number; ratio: number } | null>(null)
  const time = c.timeline?.times[c.frame] ?? 0
  const selected = c.layers.find(layer => layer.id === c.selectedId)
  useEffect(() => {
    if (canvas.current) drawComposition(canvas.current, c.layers, c.settings, time)
  }, [c.layers, c.settings, time])
  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!selected || c.busy || event.button !== 0) return
    onInteract()
    const ratio = c.settings.width / Math.max(1, event.currentTarget.getBoundingClientRect().width)
    drag.current = { pointer: event.pointerId, x: selected.x, y: selected.y, startX: event.clientX, startY: event.clientY, ratio }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const active = drag.current
    if (!active || active.pointer !== event.pointerId || !selected) return
    c.patchLayer(selected.id, { x: Math.round(active.x + (event.clientX - active.startX) * active.ratio), y: Math.round(active.y + (event.clientY - active.startY) * active.ratio) })
  }
  const size = zoom === 'fit' ? { width: '100%', maxWidth: 640 } : { width: (c.settings.width * zoom) / 100, height: (c.settings.height * zoom) / 100 }
  return (
    <div style={{ overflow: 'auto', maxHeight: 560, background: CHECKER, borderRadius: 8, padding: 8 }}>
      <canvas ref={canvas} aria-label={copy.previewCanvas} width={c.settings.width} height={c.settings.height}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        style={{ ...size, display: 'block', margin: '0 auto', imageRendering: 'pixelated', cursor: selected && !c.busy ? 'move' : 'default', touchAction: 'none' }} />
    </div>
  )
}

function ResultCard({ c, copy }: { c: GifComposition; copy: GifComposerCopy }) {
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  if (!c.result) return null
  const result = c.result
  const toStash = async () => {
    try {
      const blob = await (await fetch(result.url)).blob()
      // The stash converts and revokes the URL it is given, so it gets its own copy.
      addImage(URL.createObjectURL(blob), 'layers.gif')
      message.success(copy.stashAdded)
    } catch {
      message.error(copy.errors.unknown)
    }
  }
  return (
    <Flex gap={12} align="center" wrap="wrap" style={{ border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 8, padding: 10 }}>
      <img src={result.url} alt={copy.resultAlt} style={{ maxWidth: 240, maxHeight: 240, minWidth: 64, imageRendering: 'pixelated', background: CHECKER }} />
      <Flex vertical gap={8}>
        <Typography.Text strong>{copy.result((result.size / 1024).toFixed(1))}</Typography.Text>
        <Button type="primary" icon={<DownloadOutlined />} href={result.url} download="layers.gif">{copy.download}</Button>
        <Button icon={<InboxOutlined />} onClick={() => void toStash()}>{copy.toStash}</Button>
      </Flex>
    </Flex>
  )
}

function StatusLine({ c, copy }: { c: GifComposition; copy: GifComposerCopy }) {
  const busyText = c.busy === 'export' ? copy.composing : c.busy === 'import' ? copy.importing : c.busy === 'save' ? copy.saving : c.restore === 'pending' ? copy.restoring : ''
  const restoreText = c.restore === 'restored' ? copy.restored : c.restore === 'failed' ? copy.restoreFailed : ''
  return (
    <>
      {busyText && (
        <Flex role="status" gap={8} align="center">
          <Typography.Text>{busyText}</Typography.Text>
          {c.busy === 'export' && <Progress percent={c.progress} size="small" style={{ width: 160 }} />}
          {c.busy === 'export' && <Button size="small" onClick={c.cancel}>{copy.cancel}</Button>}
        </Flex>
      )}
      {restoreText && <Typography.Text type={c.restore === 'failed' ? 'danger' : 'secondary'} aria-live="polite">{restoreText}</Typography.Text>}
      {!!c.timelineError && c.layers.length > 0 && <Typography.Text type="warning" role="alert">{errorText(copy, c.timelineError)}</Typography.Text>}
      {c.error && <Typography.Text type="danger" role="alert">{c.error}</Typography.Text>}
    </>
  )
}

function PreviewToolbar({ c, copy, zoom, onZoom, onClear }: { c: GifComposition; copy: GifComposerCopy; zoom: Zoom; onZoom: (zoom: Zoom) => void; onClear: () => void }) {
  const frameCount = c.layers.length ? c.timeline?.times.length ?? 0 : 0
  return (
    <Flex justify="space-between" align="center" wrap="wrap" gap={6}>
      <Typography.Text strong>{copy.preview}</Typography.Text>
      <Flex role="group" aria-label={copy.zoomGroup} gap={4} wrap="wrap">
        {ZOOMS.map(value => (
          <Button key={value} size="small" type={zoom === value ? 'primary' : 'default'} aria-pressed={zoom === value} aria-label={copy.zoomLabel(value)} onClick={() => onZoom(value)}>
            {value === 'fit' ? copy.zoomFit : `${value}%`}
          </Button>
        ))}
      </Flex>
      <Flex gap={4} align="center">
        <Button size="small" icon={<ClearOutlined />} disabled={!!c.busy || !c.layers.length} onClick={onClear}>{copy.clear}</Button>
        <Button size="small" icon={<SaveOutlined />} loading={c.busy === 'save'} disabled={!c.canSave || (!!c.busy && c.busy !== 'save')} onClick={() => void c.save()}>{copy.save}</Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.info(c.settings.width, c.settings.height, frameCount)}</Typography.Text>
      </Flex>
    </Flex>
  )
}

/** GIF Composer: up to 16 GIF / sequence / sprite-sheet layers on independent timelines. */
export default function GifFrameConverterLayers() {
  const { lang } = useLanguage()
  const copy = gifComposerCopy[lang]
  const c = useGifComposition(copy)
  const playback = usePlayback(c)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [stashOpen, setStashOpen] = useState(false)
  const hasVisible = c.layers.some(layer => layer.visible)
  const addFiles = (files: File[], kind?: Parameters<GifComposition['addFiles']>[1]) => void c.addFiles(files, kind)
  return (
    <div role="region" aria-label={copy.region}>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={6}>
          <Flex vertical gap={10}>
            <GifSourcePanel copy={copy} options={c.options} settings={c.settings} duration={c.duration} busy={!!c.busy} canFit={hasVisible}
              onOptions={patch => c.setOptions(current => ({ ...current, ...patch }))} onSettings={c.updateSettings} onFiles={addFiles} onFit={c.fitCanvas} />
            <Button type="primary" block icon={<DownloadOutlined />} disabled={!!c.busy || !c.timeline || !hasVisible} onClick={() => void c.compose()}>{copy.compose}</Button>
            <Button block icon={<InboxOutlined />} aria-expanded={stashOpen} onClick={() => setStashOpen(open => !open)}>{stashOpen ? copy.hideStash : copy.stashBar}</Button>
            {stashOpen && <GifStashStrip copy={copy} disabled={!!c.busy} onFiles={addFiles} />}
          </Flex>
        </Col>
        <Col xs={24} lg={12}>
          <Flex vertical gap={10}>
            <PreviewToolbar c={c} copy={copy} zoom={zoom} onZoom={setZoom} onClear={() => { playback.pause(); c.clearAll() }} />
            {c.layers.length
              ? <PreviewCanvas c={c} copy={copy} zoom={zoom} onInteract={playback.pause} />
              : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><strong>{copy.emptyTitle}</strong><br />{copy.emptyHint}</>} />}
            <GifComposerTimeline copy={copy} layers={c.layers} times={c.timeline?.times ?? []} duration={c.duration} frame={c.frame} selectedId={c.selectedId}
              disabled={!!c.busy || !c.timeline} playing={playback.playing} canPlay={playback.canPlay} onPlay={playback.play} onPause={playback.pause}
              onSelect={(frame, layerId) => { playback.pause(); c.setFrame(frame); if (layerId) c.setSelectedId(layerId) }} />
            <StatusLine c={c} copy={copy} />
            <ResultCard c={c} copy={copy} />
          </Flex>
        </Col>
        <Col xs={24} lg={6}>
          <GifLayerPanel copy={copy} layers={c.layers} selectedId={c.selectedId} settings={c.settings} disabled={!!c.busy}
            onSelect={c.setSelectedId} onPatch={c.patchLayer} onMove={c.moveLayer} onRemove={c.removeLayer} />
        </Col>
      </Row>
    </div>
  )
}
