import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Checkbox, Flex, Input, InputNumber, Typography } from 'antd'
import { mapViewLabels, mapViews, readMapView } from '../lib/mapView'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import {
  appendRegionMap,
  canvasPng,
  emptyMap,
  godotRegionMap,
  mapBounds,
  mapCanvas,
  mapLayers,
  mapProjectZip,
  newRegion,
  normalizeMapImage,
  openRegionMap,
  renderRegion,
  regionExportSize,
  type RegionExportScale,
  type MapLayer,
  type MapRegion,
  type RegionMap,
} from '../lib/mapRegionLayers'
import { MapRegionPolygonEditor } from './mapRegionPolygonEditor'
import { unityRegionMap, type UnityMapPipeline } from '../lib/mapRegionUnity'

const directions = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] } as const
const checker = 'repeating-conic-gradient(#dadada 0% 25%, #fff 0% 50%) 0 0/16px 16px'
function download(blob: Blob, name: string) {
  const anchor = document.createElement('a')
  const url = URL.createObjectURL(blob)
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function MapOverview({
  map,
  selected,
  onSelect,
}: {
  map: RegionMap
  selected: MapRegion
  onSelect: (region: MapRegion) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  const bounds = mapBounds(map.regions)
  const cols = bounds.right - bounds.left + 1,
    rows = bounds.bottom - bounds.top + 1
  const w = map.width || 32,
    h = map.height || 32
  const scale = Math.min(640 / (cols * w), 400 / (rows * h), 4)
  const width = Math.max(1, Math.ceil(cols * w * scale)),
    height = Math.max(1, Math.ceil(rows * h * scale))
  useEffect(() => {
    let alive = true
    async function paint() {
      setError('')
      const ctx = canvas.current?.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, width, height)
      ctx.imageSmoothingEnabled = false
      for (const region of map.regions) {
        const x = (region.x - bounds.left) * w * scale,
          y = (region.y - bounds.top) * h * scale
        if (map.width && !region.cached && !region.hidden && Object.keys(region.files).length) {
          const rendered = await renderRegion(map, region)
          if (!alive) return
          ctx.drawImage(rendered, x, y, w * scale, h * scale)
        } else if (region.cached || region.hidden) {
          ctx.fillStyle = region.hidden ? '#aaa8' : '#7588aa88'
          ctx.fillRect(x, y, w * scale, h * scale)
        }
        ctx.strokeStyle = region.x === selected.x && region.y === selected.y ? '#ed5c22' : '#4446'
        ctx.strokeRect(x + 0.5, y + 0.5, w * scale - 1, h * scale - 1)
      }
    }
    void paint().catch((e) => {
      if (alive) setError(String(e))
    })
    return () => {
      alive = false
    }
  }, [map, selected.x, selected.y, bounds.left, bounds.top, scale, w, h, width, height])
  return (
    <>
      <canvas
        ref={canvas}
        width={width}
        height={height}
        aria-label="Map overview"
        style={{ background: checker, maxWidth: '100%', alignSelf: 'start', imageRendering: 'pixelated' }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = bounds.left + Math.floor(((e.clientX - rect.left) * width) / (rect.width * w * scale))
          const y = bounds.top + Math.floor(((e.clientY - rect.top) * height) / (rect.height * h * scale))
          const region = map.regions.find((r) => r.x === x && r.y === y)
          if (region) onSelect(region)
        }}
      />
      {error && <Alert type="error" title={error} />}
    </>
  )
}

export default function MapStitchLayers({ onBack, initialMap, onReturn }: { onBack: () => void; initialMap?: RegionMap; onReturn?: (map: RegionMap) => void }) {
  const { lang, t } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [map, setMap] = useState<RegionMap>(initialMap ?? emptyMap)
  const [unityPipeline, setUnityPipeline] = useState<UnityMapPipeline>('builtin')
  const [exportScale, setExportScale] = useState<RegionExportScale>(1)
  const [point, setPoint] = useState([0, 0])
  const [layer, setLayer] = useState<MapLayer>('ground')
  const [direction, setDirection] = useState<keyof typeof directions>('E')
  const [prompt, setPrompt] = useState('')
  const [fit, setFit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offsetX, setOffsetX] = useState(1)
  const [offsetY, setOffsetY] = useState(0)
  const current = useRef(map)
  const revision = useRef(0)
  const { openGenerator } = useAgentImageGenerator()
  const selected = map.regions.find((r) => r.x === point[0] && r.y === point[1]) ?? map.regions[0]
  const labels = {
    ground: l('Ground', '地面', '地面'),
    foreground: l('Foreground', '前景', '前景'),
    black: l('Black mask', '黑色遮罩', '黒マスク'),
    white: l('White mask', '白色遮罩', '白マスク'),
  }
  function commit(next: RegionMap) {
    current.current = next
    setMap(next)
  }
  useEffect(
    () => () => {
      revision.current++
    },
    [],
  )
  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  function editRegion(key: MapRegion, changes: Partial<MapRegion>) {
    const base = current.current
    commit({ ...base, regions: base.regions.map((r) => (r.x === key.x && r.y === key.y ? { ...r, ...changes } : r)) })
  }
  async function setImage(file: File, x: number, y: number, target: MapLayer, resize: boolean, version: number) {
    const normalized = await normalizeMapImage(file)
    if (version !== revision.current)
      throw Error(l('Map changed during import.', '导入时地图发生变化。', '読み込み中にマップが変更されました。'))
    let source = normalized.file
    const base = current.current
    const width = base.width || normalized.width,
      height = base.height || normalized.height
    if (normalized.width !== width || normalized.height !== height) {
      if (!resize)
        throw Error(
          l('Image must match region dimensions', '图片尺寸需要与区域一致', '領域と同じサイズの画像が必要です') +
            ' (' +
            width +
            ' × ' +
            height +
            ').',
        )
      const bitmap = await createImageBitmap(source)
      try {
        const canvas = mapCanvas(width, height),
          ctx = canvas.getContext('2d')!
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(bitmap, 0, 0, width, height)
        source = new File([await canvasPng(canvas)], 'layer.png', { type: 'image/png' })
      } finally {
        bitmap.close()
      }
    }
    if (version !== revision.current) throw Error('Map changed during import')
    const latest = current.current
    if (latest.width && (latest.width !== width || latest.height !== height)) throw Error('Region dimensions changed')
    const index = latest.regions.findIndex((r) => r.x === x && r.y === y)
    if (Math.abs(x) > 4096 || Math.abs(y) > 4096 || (index < 0 && latest.regions.length >= 256))
      throw Error('Map bounds: ±4096 / 256 regions')
    const region = index < 0 ? newRegion(x, y) : latest.regions[index]
    const updated = { ...region, cached: false, files: { ...region.files, [target]: source } }
    const regions = [...latest.regions]
    if (index < 0) regions.push(updated)
    else regions[index] = updated
    const size = regions.reduce((n, r) => n + Object.values(r.files).reduce((n, f) => n + f.size, 0), 0)
    if (size > 120 * 1024 * 1024) throw Error('120 MiB project limit')
    commit({ ...latest, width, height, regions })
    setPoint([x, y])
    return true
  }
  const [dx, dy] = directions[direction]
  function targetPoint() {
    return [selected.x + dx, selected.y + dy] as const
  }
  function selectNeighbor() {
    const [x, y] = targetPoint()
    if (Math.abs(x) > 4096 || Math.abs(y) > 4096) return
    if (!map.regions.some((r) => r.x === x && r.y === y)) {
      if (map.regions.length >= 256) {
        setError('256 region limit')
        return
      }
      commit({ ...map, regions: [...map.regions, newRegion(x, y)] })
    }
    setPoint([x, y])
  }
  async function generate(expand: boolean) {
    const [x, y] = expand ? targetPoint() : [selected.x, selected.y]
    const version = revision.current
    const neighbors = map.regions
      .filter((r) => Math.abs(r.x - x) + Math.abs(r.y - y) === 1 && (r.files.ground || r.files.foreground))
      .slice(0, 3)
    const references: File[] = []
    const positions: string[] = []
    const target = map.regions.find((r) => r.x === x && r.y === y)
    if (target?.files.ground && layer !== 'ground') {
      references.push(target.files.ground)
      positions.push('ground at target')
    }
    for (const neighbor of neighbors.slice(0, 3 - references.length)) {
      const blob = await canvasPng(await renderRegion(map, neighbor))
      references.push(new File([blob], 'region-' + neighbor.x + '-' + neighbor.y + '.png', { type: 'image/png' }))
      const side = neighbor.x < x ? 'west' : neighbor.x > x ? 'east' : neighbor.y < y ? 'north' : 'south'
      positions.push(side + ' neighbor')
    }
    openGenerator({
      title: l('Map Stitch 2', '地图拼接 2', 'マップ連結 2') + ' · ' + labels[layer],
      referenceImages: references,
      initialPrompt:
        'Generate a seamless ' + mapViewLabels.en[readMapView(map.view)] + ' map ' +
        layer +
        ' layer at grid (' +
        x +
        ',' +
        y +
        '). ' +
        (map.width ? 'Target region ' + map.width + ' × ' + map.height + ' pixels. ' : '') +
        (positions.length
          ? 'References in order: ' + positions.join(', ') + '. Continue matching edges and camera. '
          : '') +
        (layer === 'foreground'
          ? 'Isolated foreground props on transparency. '
          : layer === 'black' || layer === 'white'
            ? 'Use ' + layer + ' marks on transparency for foreground masking. '
            : '') +
        prompt,
      onUseImage: (file) => setImage(file, x, y, layer, true, version),
    })
  }
  async function load(file: File, append: boolean) {
    const incoming = await openRegionMap(file)
    const next = append ? appendRegionMap(current.current, incoming, offsetX, offsetY) : incoming
    revision.current++
    commit(next)
    const first =
      append && map.width
        ? [incoming.regions[0].x + offsetX, incoming.regions[0].y + offsetY]
        : [incoming.regions[0].x, incoming.regions[0].y]
    setPoint(first)
  }
  function input(label: string, accept: string, handle: (file: File) => Promise<void>) {
    return (
      <label>
        {label}{' '}
        <input
          disabled={busy}
          type="file"
          accept={accept}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void run(() => handle(file))
            e.target.value = ''
          }}
        />
      </label>
    )
  }
  const exportMap = async () => {
    const shown = map.regions.filter((r) => !r.hidden && Object.keys(r.files).length)
    if (!shown.length) throw Error('No visible regions')
    const bounds = mapBounds(shown)
    const { width, height } = regionExportSize(map, exportScale)
    const canvas = mapCanvas((1 + bounds.right - bounds.left) * width, (1 + bounds.bottom - bounds.top) * height)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    for (const r of shown)
      ctx.drawImage(await renderRegion(map, r), (r.x - bounds.left) * width, (r.y - bounds.top) * height, width, height)
    download(await canvasPng(canvas), 'map.png')
  }
  return (
    <Card>
      <Flex wrap="wrap" gap={12} justify="space-between" align="center">
        <Typography.Title level={4}>{l('Map Stitch 2', '地图拼接 2', 'マップ連結 2')}</Typography.Title>
        <Button disabled={busy} onClick={() => onReturn ? onReturn(map) : onBack()}>{onReturn ? l('Return to stitching', '返回拼接', '結合に戻る') : t('backToHome')}</Button>
      </Flex>
      <Flex vertical gap={14}>
        <label>{l('Map view', '地图视角', 'マップ視点')}{' '}
          <select value={readMapView(map.view)} onChange={event => commit({ ...map, view: readMapView(event.target.value) })}>
            {mapViews.map(value => <option key={value} value={value}>{mapViewLabels[lang][value]}</option>)}
          </select>
        </label>
        <MapOverview map={map} selected={selected} onSelect={(r) => setPoint([r.x, r.y])} />
        <Flex wrap="wrap" gap={10} align="center">
          <label>
            {l('Region', '区域', '領域')}{' '}
            <select
              value={selected.x + ',' + selected.y}
              onChange={(e) => setPoint(e.target.value.split(',').map(Number))}
            >
              {map.regions.map((r) => (
                <option key={r.x + ',' + r.y}>
                  {r.x},{r.y}
                </option>
              ))}
            </select>
          </label>
          <span>
            {map.width} × {map.height} px
          </span>
          <Checkbox checked={selected.hidden} onChange={(e) => editRegion(selected, { hidden: e.target.checked })}>
            {l('Hide region', '隐藏区域', '領域を非表示')}
          </Checkbox>
          <Checkbox checked={selected.cached} onChange={(e) => editRegion(selected, { cached: e.target.checked })}>
            {l('Unload preview', '缓存并卸载预览', 'プレビュー解放')}
          </Checkbox>
        </Flex>
        <Flex wrap="wrap" gap={10} align="center">
          <label>
            {l('Layer', '图层', 'レイヤー')}{' '}
            <select
              aria-label={l('Layer', '图层', 'レイヤー')}
              value={layer}
              onChange={(e) => setLayer(e.target.value as MapLayer)}
            >
              {mapLayers.map((k) => (
                <option key={k} value={k}>
                  {labels[k]} {selected.files[k] ? '✓' : ''}
                </option>
              ))}
            </select>
          </label>
          {input(l('Import layer', '导入图层', 'レイヤーを読み込む'), '.png,.jpg,.jpeg,.webp', async (file) => {
            await setImage(file, selected.x, selected.y, layer, fit, revision.current)
          })}
          <Checkbox checked={fit} onChange={(e) => setFit(e.target.checked)}>
            {l('Fit image to region', '缩放至区域尺寸', '領域サイズに合わせる')}
          </Checkbox>
          <Button
            disabled={busy || !selected.files[layer]}
            onClick={() => {
              const files = { ...selected.files }
              delete files[layer]
              editRegion(selected, { files })
            }}
          >
            {l('Clear layer', '清空图层', 'レイヤーを消去')}
          </Button>
        </Flex>
        {map.width > 0 && <MapRegionPolygonEditor key={revision.current + ':' + selected.x + ',' + selected.y}
          map={map} region={selected} busy={busy} change={polygons => editRegion(selected, { polygons })}
          move={(x,y) => {
            if (![x,y].every(v => Number.isInteger(v) && Math.abs(v) <= 4096)) throw Error('Region grid: ±4096')
            if (map.regions.some(r => r.x === x && r.y === y)) throw Error(l('Destination occupied', '目标区域已占用', '移動先に領域があります'))
            revision.current++
            editRegion(selected, {x,y})
            setPoint([x,y])
          }} />}
        <Typography.Text type="secondary">
          {l(
            'Black mask pixels hide foreground. White mask pixels restore it.',
            '黑色遮罩隐藏前景；白色遮罩恢复前景。',
            '黒マスクは前景を隠し、白マスクは復元します。',
          )}
        </Typography.Text>
        <Flex wrap="wrap" align="center" gap={8}>
          <label>
            {l('Direction', '方向', '方向')}{' '}
            <select value={direction} onChange={(e) => setDirection(e.target.value as keyof typeof directions)}>
              {Object.keys(directions).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <Button disabled={busy} onClick={selectNeighbor}>
            {l('Open adjacent region', '打开相邻区域', '隣の領域を開く')}
          </Button>
          <Input
            aria-label={l('Map description', '地图描述', 'マップの説明')}
            placeholder={l('Map description', '地图描述', 'マップの説明')}
            style={{ width: 230 }}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <Button disabled={busy} onClick={() => void run(() => generate(false))}>
            {l('Generate layer', '生成图层', 'レイヤー生成')}
          </Button>
          <Button
            disabled={
              busy ||
              !map.width ||
              !!map.regions.find((r) => r.x === selected.x + dx && r.y === selected.y + dy)?.files[layer]
            }
            onClick={() => void run(() => generate(true))}
          >
            {l('Generate adjacent layer', '生成相邻图层', '隣のレイヤーを生成')}
          </Button>
        </Flex>
        <Flex wrap="wrap" gap={8}>
          <Button
            disabled={!map.width || busy}
            onClick={() =>
              void run(async () =>
                download(await (await mapProjectZip(map)).generateAsync({ type: 'blob' }), 'map.frmap.zip'),
              )
            }
          >
            {l('Save map project', '保存地图工程', '編集プロジェクト保存')}
          </Button>
          <label>
            {l('Export texture scale', '导出贴图比例', '出力テクスチャ倍率')}{' '}
            <select value={exportScale} onChange={(e) => setExportScale(Number(e.target.value) as RegionExportScale)}>
              <option value={1}>100%</option>
              <option value={0.5}>50%</option>
              <option value={0.25}>25%</option>
            </select>
          </label>
          <Button disabled={!map.width || busy} onClick={() => void run(exportMap)}>
            {l('Export map PNG', '导出地图 PNG', 'マップ PNG を出力')}
          </Button>
          <Button
            disabled={!map.width || busy}
            onClick={() => void run(async () => download(await godotRegionMap(map, exportScale), 'godot-map.zip'))}
          >
            Godot 4 ZIP
          </Button>
          <label>
            {l('Unity render pipeline', 'Unity 渲染管线', 'Unity レンダーパイプライン')}{' '}
            <select value={unityPipeline} onChange={(e) => setUnityPipeline(e.target.value === 'urp2d' ? 'urp2d' : 'builtin')}>
              <option value="builtin">Built-in</option>
              <option value="urp2d">URP 2D</option>
            </select>
          </label>
          <Button
            disabled={!map.width || busy}
            onClick={() => void run(async () => download(await unityRegionMap(map, unityPipeline, exportScale), 'Map.unitypackage'))}
          >
            Unity Package
          </Button>
        </Flex>
        {input(
          l(
            'Open project or FrameRonin Godot ZIP',
            '打开工程或 FrameRonin Godot ZIP',
            'プロジェクトまたは FrameRonin Godot ZIP を開く',
          ),
          '.zip',
          (file) => load(file, false),
        )}
        <details>
          <summary>{l('Append map project', '追加地图工程', 'マップを追加')}</summary>
          <Flex wrap="wrap" gap={8} align="center">
            <label>
              X{' '}
              <InputNumber
                min={-4096}
                max={4096}
                precision={0}
                value={offsetX}
                onChange={(v) => v !== null && setOffsetX(v)}
              />
            </label>
            <label>
              Y{' '}
              <InputNumber
                min={-4096}
                max={4096}
                precision={0}
                value={offsetY}
                onChange={(v) => v !== null && setOffsetY(v)}
              />
            </label>
            {input(l('Append at offset', '按偏移追加', 'オフセットで追加'), '.zip', (file) => load(file, true))}
          </Flex>
        </details>
        {error && <Alert type="error" title={error} />}
      </Flex>
    </Card>
  )
}
