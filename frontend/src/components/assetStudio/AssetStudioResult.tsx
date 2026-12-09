import { useEffect, useMemo, useRef, useState } from 'react'
import { CaretRightOutlined, DownloadOutlined, PauseOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Input, InputNumber, Segmented, Select, Switch, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { COLLISIONS, LAYERS, footprint, type Blocking } from '../../lib/assetStudio/collision'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { godotSpriteFrames, iconRows, mapRows, rpgMakerAnimations, rpgMakerIcons, rpgMakerTilesets, unityStudioPackage } from '../../lib/assetStudio/engines'
import { exportName, studioZip } from '../../lib/assetStudio/exports'
import { frameHits } from '../../lib/assetStudio/hits'
import { DESIGN_FPS, fitsSheet, frameRect, type Rect, type StudioResult } from '../../lib/assetStudio/results'
import { blockingOf, framePixels, gripOf, hitsOf } from '../../lib/assetStudio/shapes'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { canvasFile, loadCanvas } from '../../lib/customActions/layers'
import { MAX_RESULT_NAME, cleanName } from '../../lib/customActions/result'
import { downloadBlob } from '../../lib/imageFileInput'
import { useImageStash } from '../../stash/context'
import CustomActionsPlayer, { FIT_BOX } from '../CustomActionsPlayer'

interface Props { result: StudioResult; onChange: (result: StudioResult) => void }
type Zoom = 1 | 2 | 3 | 4 | 'fit'
type Backdrop = 'checker' | 'dark' | 'light'

const THUMB = 56
/** Outline colours: what blocks, what only reports overlaps, and where an effect hits. */
const BLOCK_COLOR = '#e5484d'
const TRIGGER_COLOR = '#12a594'
const HIT_COLOR = '#f76b15'
const TIP_COLOR = '#3e63dd'

function useSheetCanvas(file: File): HTMLCanvasElement | null {
  const [state, setState] = useState<{ file?: File; canvas: HTMLCanvasElement | null }>({ canvas: null })
  useEffect(() => {
    let alive = true
    loadCanvas(file).then(canvas => { if (alive) setState({ file, canvas }) })
      .catch(error => { if (alive) void message.error(error instanceof Error ? error.message : String(error)) })
    return () => { alive = false }
  }, [file])
  return state.file === file ? state.canvas : null
}

/** One sprite of the sheet, scaled to fit a small square with crisp pixels. */
function Thumb({ sheet, rect }: { sheet: HTMLCanvasElement | null; rect: Rect }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, THUMB, THUMB)
    if (!sheet) return
    const scale = Math.min(THUMB / rect.w, THUMB / rect.h)
    const width = rect.w * scale, height = rect.h * scale
    ctx.imageSmoothingEnabled = scale < 1
    ctx.drawImage(sheet, rect.x, rect.y, rect.w, rect.h, (THUMB - width) / 2, (THUMB - height) / 2, width, height)
  }, [sheet, rect.x, rect.y, rect.w, rect.h])
  return <canvas ref={canvas} width={THUMB} height={THUMB} aria-hidden />
}

/** A finished run: a preview of each entry, the whole set as thumbnails, and the downloads. */
export default function AssetStudioResult({ result, onChange }: Props) {
  const { lang } = useLanguage()
  const copy = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const { addImage } = useImageStash()
  const sheet = useSheetCanvas(result.sheet)
  const [index, setIndex] = useState(0)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [zoom, setZoom] = useState<Zoom>(result.kind === 'effect' ? 2 : 'fit')
  const [backdrop, setBackdrop] = useState<Backdrop>(result.kind === 'effect' ? 'dark' : 'checker')
  const [name, setName] = useState(result.name)
  const [busy, setBusy] = useState('')
  const [showShape, setShowShape] = useState(true)
  const row = result.rows[Math.min(index, result.rows.length - 1)]!
  const blocking = row.tiles ? blockingOf(row) : null
  const current = frame % row.frames
  const rect = frameRect(result, row, current)
  const scale = zoom === 'fit' ? Math.min(FIT_BOX / rect.w, FIT_BOX / rect.h) : zoom
  const speed = row.designs ? DESIGN_FPS : result.fps
  const fileName = exportName(result)
  const collision = blocking?.collision
  // Every frame shares the collision of the first (a chest's closed state).
  const shape = useMemo(() => sheet && row.tiles && collision && fitsSheet(result, sheet.width, sheet.height)
    ? footprint(framePixels(result, sheet, row), row.tiles, collision) : null, [result, sheet, row, collision])
  const hits = result.kind === 'effect' ? hitsOf(row) : null
  // An effect's hit area changes with the frame, and whether a frame hits depends on the whole animation.
  const hitFrames = useMemo(() => sheet && hits && fitsSheet(result, sheet.width, sheet.height)
    ? frameHits(Array.from({ length: row.frames }, (_, at) => framePixels(result, sheet, row, at))) : null, [result, sheet, row, hits])
  const hit = hitFrames?.[current]
  // A weapon's grip and tip, per design: detected, or placed by a click on the preview.
  const points = useMemo(() => sheet && result.kind === 'weapon' && fitsSheet(result, sheet.width, sheet.height)
    ? gripOf(result, sheet, row, current) : null, [result, sheet, row, current])
  const gripMark = useMemo(() => points ? { x: points.grip[0], y: points.grip[1], angle: 0, mirror: false, visible: showShape } : undefined, [points, showShape])
  const tipMark = useMemo(() => points?.tip && showShape ? [{ x: points.tip[0], y: points.tip[1], color: TIP_COLOR }] : undefined, [points, showShape])
  const outline = useMemo(() => {
    if (!showShape) return undefined
    if (shape && collision) return { points: shape, color: collision === 'trigger' ? TRIGGER_COLOR : BLOCK_COLOR }
    return hit?.active && hit.shape ? { points: hit.shape, color: HIT_COLOR } : undefined
  }, [showShape, shape, collision, hit])

  useEffect(() => {
    if (!playing || row.frames < 2) return
    const timer = window.setInterval(() => setFrame(value => value + 1), 1000 / speed)
    return () => window.clearInterval(timer)
  }, [playing, row.frames, speed])

  function select(next: number) {
    setIndex(next)
    setFrame(0)
  }

  function setBlocking(change: Partial<Blocking>) {
    if (!blocking) return
    onChange({ ...result, rows: result.rows.map(item => item === row ? { ...item, blocking: { ...blocking, ...change } } : item) })
  }

  /** Places the grip of the frame on screen by hand, or (null) goes back to the detected one. */
  function placeGrip(at: readonly [number, number] | null) {
    const grips = Array.from({ length: row.frames }, (_, frame) => frame === current ? at : row.grips?.[frame] ?? null)
    const kept = grips.some(Boolean) ? grips : undefined
    onChange({ ...result, rows: result.rows.map(item => item === row ? { ...item, grips: kept } : item) })
  }

  function setHit(on: boolean) {
    onChange({ ...result, rows: result.rows.map(item => item === row ? { ...item, hit: on } : item) })
  }

  function commitName() {
    const next = cleanName(name) || result.name
    setName(next)
    if (next !== result.name) onChange({ ...result, name: next })
  }

  async function run(key: string, task: () => Promise<void>) {
    setBusy(key)
    try { await task() } catch (error) {
      void message.error(`${shared.exportFailed}: ${error instanceof Error ? error.message : String(error)}`)
    } finally { setBusy('') }
  }

  /** Builds one engine export from the result sheet and downloads it. */
  const engine = (key: string, name: string, build: (item: StudioResult, canvas: HTMLCanvasElement) => Promise<Blob>) =>
    run(key, async () => { if (sheet) downloadBlob(await build(result, sheet), name) })

  // A saved result whose image does not hold every frame it lists cannot be shown or exported.
  if (sheet && !fitsSheet(result, sheet.width, sheet.height)) return <section className="ca-section" aria-labelledby="as-result">
    <Typography.Title level={4} id="as-result">{shared.result} · {result.name}</Typography.Title>
    <Alert type="error" showIcon title={copy.brokenResult} />
  </section>

  return <section className="ca-section" aria-labelledby="as-result">
    <Typography.Title level={4} id="as-result">{shared.result} · {result.name}</Typography.Title>
    <Flex gap={16} wrap align="start">
      <div className="as-stage" data-backdrop={backdrop}>
        <CustomActionsPlayer source={sheet} rect={rect} scale={scale} outline={outline} grip={gripMark} marks={tipMark} label={row.names[lang]}
          onPick={result.kind === 'weapon' ? (x, y) => placeGrip([Math.min(rect.w, Math.max(0, Math.round(x))), Math.min(rect.h, Math.max(0, Math.round(y)))]) : undefined} />
      </div>
      <Flex vertical gap={10} style={{ minWidth: 260, flex: 1 }}>
        <label>{copy.resultName} <Input aria-label={copy.resultName} value={name} maxLength={MAX_RESULT_NAME} style={{ maxWidth: 280 }}
          onChange={event => setName(event.target.value)} onBlur={commitName} onPressEnter={commitName} /></label>
        <label>{copy.entry} <Select<number> aria-label={copy.entry} value={index} onChange={select} showSearch optionFilterProp="label" style={{ minWidth: 240 }}
          options={result.rows.map((item, at) => ({ value: at, label: item.names[lang] }))} /></label>
        <Typography.Text type="secondary">
          {fill(copy.entrySize, { w: row.box[0], h: row.box[1] })}{row.tiles ? ` · ${fill(copy.tiles, { w: row.tiles[0], h: row.tiles[1] })}` : ''}
        </Typography.Text>
        {blocking && <Flex vertical gap={8} className="as-collision">
          <label>{copy.collision} <Select aria-label={copy.collision} value={blocking.collision} style={{ minWidth: 260 }}
            onChange={collision => setBlocking({ collision })} options={COLLISIONS.map(value => ({ value, label: copy.collisions[value] }))} /></label>
          <label>{copy.layer} <Select aria-label={copy.layer} value={blocking.layer} style={{ minWidth: 260 }}
            onChange={layer => setBlocking({ layer })} options={LAYERS.map(value => ({ value, label: copy.layers[value] }))} /></label>
          <label><Switch size="small" checked={showShape} onChange={setShowShape} aria-label={copy.showCollision} /> {copy.showCollision}</label>
          <Typography.Text type="secondary">{copy.collisionHint}</Typography.Text>
        </Flex>}
        {result.kind === 'weapon' && <Flex vertical gap={8} className="as-collision">
          <label><Switch size="small" checked={showShape} onChange={setShowShape} aria-label={copy.showGrip} /> {copy.showGrip}</label>
          {points && <Typography.Text role="status">
            {fill(points.placed ? copy.gripPlaced : copy.gripFound, { x: points.grip[0], y: points.grip[1] })}
          </Typography.Text>}
          {points?.placed && <Button size="small" style={{ alignSelf: 'flex-start' }} onClick={() => placeGrip(null)}>{copy.resetGrip}</Button>}
          <Typography.Text type="secondary">{copy.gripHint}</Typography.Text>
        </Flex>}
        {hits !== null && <Flex vertical gap={8} className="as-collision">
          <label><Switch size="small" checked={hits} onChange={setHit} aria-label={copy.hitArea} /> {copy.hitArea}</label>
          {hits && <label><Switch size="small" checked={showShape} onChange={setShowShape} aria-label={copy.showHit} /> {copy.showHit}</label>}
          {hits && hitFrames && <Typography.Text role="status">
            {fill(copy.hitFrames, { list: hitFrames.flatMap((item, at) => item.active && item.shape ? [at + 1] : []).join(', ') || '—' })}
          </Typography.Text>}
          <Typography.Text type="secondary">{copy.hitHint}</Typography.Text>
        </Flex>}
        {row.frames > 1 && <Flex gap={8} align="center" wrap>
          <Button icon={playing ? <PauseOutlined /> : <CaretRightOutlined />} onClick={() => setPlaying(!playing)}>{playing ? shared.pause : shared.play}</Button>
          <Typography.Text role="status">{fill(shared.frame, { i: current + 1, n: row.frames })}</Typography.Text>
          {!row.designs && <label>{shared.fps} <InputNumber aria-label={shared.fps} min={1} max={30} precision={0} value={result.fps}
            onChange={value => { if (value !== null) onChange({ ...result, fps: value }) }} /></label>}
        </Flex>}
        <Segmented<Zoom> aria-label={shared.zoom} value={zoom} onChange={setZoom}
          options={[...([1, 2, 3, 4] as const).map(value => ({ value: value as Zoom, label: `${value}×` })), { value: 'fit' as Zoom, label: shared.fit }]} />
        <Segmented<Backdrop> aria-label={copy.backdrop} value={backdrop} onChange={setBackdrop}
          options={[{ value: 'checker', label: copy.checker }, { value: 'dark', label: copy.darkBackdrop }, { value: 'light', label: copy.lightBackdrop }]} />
      </Flex>
    </Flex>
    <Typography.Title level={5} style={{ marginTop: 16 }}>{copy.gallery}</Typography.Title>
    <div className="as-gallery" data-backdrop={backdrop}>
      {result.rows.map((item, at) => <button key={item.id} type="button" className={`as-thumb${at === index ? ' is-current' : ''}`}
        aria-pressed={at === index} title={item.names[lang]} data-entry={item.slug} onClick={() => select(at)}>
        {/* An animation is shown at its middle frame, where an effect is fullest. */}
        <Thumb sheet={sheet} rect={frameRect(result, item, item.designs ? 0 : item.frames >> 1)} />
        <span>{item.names[lang]}</span>
      </button>)}
    </div>
    <Flex gap={8} wrap style={{ marginTop: 16 }}>
      <Button icon={<DownloadOutlined />} onClick={() => downloadBlob(result.sheet, `${fileName}.png`)}>{shared.downloadPng}</Button>
      <Button icon={<DownloadOutlined />} loading={busy === 'zip'} disabled={!sheet}
        onClick={() => void run('zip', async () => { if (sheet) downloadBlob(await studioZip(result, sheet, lang), `${fileName}.zip`) })}>{copy.downloadZip}</Button>
      <Button icon={<PlusOutlined />} onClick={() => { addImage(URL.createObjectURL(result.sheet), `${fileName}.png`); void message.success(shared.stashed) }}>{shared.stash}</Button>
    </Flex>
    <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
      {sheet && `${fill(copy.sheetInfo, { w: sheet.width, h: sheet.height, cell: result.cell })} · `}{copy.zipHint}
    </Typography.Paragraph>
    <Flex gap={8} wrap>
      <Button icon={<DownloadOutlined />} loading={busy === 'godot'} disabled={!sheet} onClick={() => void engine('godot', `${fileName}-godot.zip`, godotSpriteFrames)}>{copy.downloadGodot}</Button>
      <Button icon={<DownloadOutlined />} loading={busy === 'unity'} disabled={!sheet} onClick={() => void engine('unity', `${fileName}.unitypackage`, unityStudioPackage)}>{shared.downloadUnity}</Button>
      {iconRows(result).length > 0 && <Button icon={<DownloadOutlined />} loading={busy === 'icons'} disabled={!sheet}
        onClick={() => void engine('icons', `${fileName}-icons.png`, async (item, canvas) => canvasFile(rpgMakerIcons(item, canvas), `${fileName}-icons.png`))}>{copy.rpgIcons}</Button>}
      {mapRows(result).length > 0 && <Button icon={<DownloadOutlined />} loading={busy === 'tiles'} disabled={!sheet}
        onClick={() => void engine('tiles', `${fileName}-tilesets.zip`, rpgMakerTilesets)}>{copy.rpgTileset}</Button>}
      {result.kind === 'effect' && <Button icon={<DownloadOutlined />} loading={busy === 'animations'} disabled={!sheet}
        onClick={() => void engine('animations', `${fileName}-animations.zip`, rpgMakerAnimations)}>{copy.rpgAnimations}</Button>}
    </Flex>
    <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>{copy.kinds[result.kind].engines}</Typography.Paragraph>
  </section>
}
