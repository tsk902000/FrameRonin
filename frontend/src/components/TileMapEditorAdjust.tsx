import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Flex, InputNumber, Typography } from 'antd'
import JSZip from 'jszip'
import { useLanguage } from '../i18n/context'
import { directionBits, retile, type AutoRule } from '../lib/autotiles'
import TileOwnArtTerrain from './tileMap/TileOwnArtTerrain'
import { TILE_MAP_MAX_PALETTE_TILES } from '../lib/tileMapProject'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { TILE_MAP_MAX_IMAGE_PIXELS } from '../lib/tileMapLimits'

interface TileEdit {
  turns: number
  flipX: boolean
  flipY: boolean
  mask: number
  included: boolean
}

const defaultEdit: TileEdit = { turns: 0, flipX: false, flipY: false, mask: 0, included: true }

const noGutters = { originX: 0, originY: 0, gapX: 0, gapY: 0 }

function drawTile(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  index: number,
  cols: number,
  w: number,
  h: number,
  edit: TileEdit,
  x: number,
  y: number,
  gutters: typeof noGutters,
) {
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.scale(edit.flipX ? -1 : 1, edit.flipY ? -1 : 1)
  ctx.rotate((edit.turns * Math.PI) / 2)
  const dw = edit.turns % 2 ? h : w
  const dh = edit.turns % 2 ? w : h
  ctx.imageSmoothingEnabled = false
  const sx = gutters.originX + (index % cols) * (w + gutters.gapX)
  const sy = gutters.originY + Math.floor(index / cols) * (h + gutters.gapY)
  ctx.drawImage(bitmap, sx, sy, w, h, -dw / 2, -dh / 2, dw, dh)
  ctx.restore()
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PNG'))), 'image/png'),
  )
}

export default function TileMapEditorAdjust({ onPaint }: { onPaint: (file: File, width: number, height: number, rule?: AutoRule) => Promise<void> }) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [bitmap, setBitmap] = useState<ImageBitmap>()
  const [w, setW] = useState(16)
  const [h, setH] = useState(16)
  const [gutters, setGutters] = useState(noGutters)
  const [outCols, setOutCols] = useState(8)
  const [selected, setSelected] = useState(0)
  const [edits, setEdits] = useState<Record<number, TileEdit>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const version = useRef(0)
  const grid = useRef<HTMLCanvasElement>(null)
  const sample = useRef<HTMLCanvasElement>(null)
  const [pattern, setPattern] = useState<number[]>(() =>
    Array.from({ length: 25 }, (_, i) => (i % 5 === 2 || Math.floor(i / 5) === 2 ? 0 : -1)),
  )
  const cols = bitmap ? Math.max(0, Math.floor((bitmap.width - gutters.originX + gutters.gapX) / (w + gutters.gapX))) : 0
  const rows = bitmap ? Math.max(0, Math.floor((bitmap.height - gutters.originY + gutters.gapY) / (h + gutters.gapY))) : 0
  const count = cols * rows
  const valid = count > 0 && count <= TILE_MAP_MAX_PALETTE_TILES
  const edit = edits[selected] ?? defaultEdit
  const masks = useMemo(() => retile(pattern, 5, 'terrain16'), [pattern])
  useEffect(() => () => bitmap?.close(), [bitmap])
  useEffect(
    () => () => {
      version.current++
    },
    [],
  )
  useEffect(() => {
    const ctx = grid.current?.getContext('2d')
    const preview = sample.current?.getContext('2d')
    if (!bitmap || !valid || !ctx || !preview) return
    ctx.clearRect(0, 0, cols * w, rows * h)
    const maskTiles = new Map<number, number>()
    for (let i = 0; i < count; i++) {
      const tile = edits[i] ?? defaultEdit
      if (tile.included && !maskTiles.has(tile.mask)) maskTiles.set(tile.mask, i)
      ctx.globalAlpha = tile.included ? 1 : 0.25
      drawTile(ctx, bitmap, i, cols, w, h, tile, (i % cols) * w, Math.floor(i / cols) * h, gutters)
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#e56029'
    ctx.strokeRect((selected % cols) * w + 0.5, Math.floor(selected / cols) * h + 0.5, w - 1, h - 1)
    preview.clearRect(0, 0, w * 5, h * 5)
    masks.forEach((mask, i) => {
      if (mask < 0) return
      const index = maskTiles.get(mask)
      const x = (i % 5) * w,
        y = Math.floor(i / 5) * h
      if (index !== undefined) drawTile(preview, bitmap, index, cols, w, h, edits[index] ?? defaultEdit, x, y, gutters)
      else {
        preview.fillStyle = '#ac6474'
        preview.fillRect(x, y, w, h)
      }
    })
  }, [bitmap, valid, cols, rows, count, selected, edits, w, h, masks, gutters])
  async function load(file: File) {
    const request = ++version.current
    setBusy(true)
    try {
      const image = await decodeBoundedRaster(file, 20 * 1024 * 1024, TILE_MAP_MAX_IMAGE_PIXELS)
      if (request !== version.current) {
        image.close()
        return
      }
      setGutters(noGutters)
      setBitmap(image)
      setW(Math.min(image.width, 16))
      setH(Math.min(image.height, 16))
      setEdits({})
      setSelected(0)
      setError('')
    } catch (e) {
      if (request === version.current) setError(String(e))
    } finally {
      if (request === version.current) setBusy(false)
    }
  }
  function resize(value: number | null, axis: 'w' | 'h') {
    if (!value || value < 1 || value > 512) return
    if (axis === 'w') setW(value)
    else setH(value)
    setEdits({})
    setSelected(0)
  }
  function patch(value: Partial<TileEdit>) {
    setEdits((current) => ({ ...current, [selected]: { ...(current[selected] ?? defaultEdit), ...value } }))
  }
  async function output(single: boolean, atlasMode: 'zip' | 'png' | 'paint' = 'zip') {
    if (!bitmap || !valid) return
    setBusy(true)
    setError('')
    try {
      const cell = document.createElement('canvas')
      cell.width = w
      cell.height = h
      const ctx = cell.getContext('2d', { willReadFrequently: true })!
      function render(i: number) {
        ctx.clearRect(0, 0, w, h)
        drawTile(ctx, bitmap!, i, cols, w, h, edits[i] ?? defaultEdit, 0, 0, gutters)
      }
      let file: Blob
      if (single) {
        render(selected)
        file = await png(cell)
      } else {
        const tiles = []
        for (let i = 0; i < count; i++) {
          const settings = edits[i] ?? defaultEdit
          if (!settings.included) continue
          render(i)
          if (!ctx.getImageData(0, 0, w, h).data.some((v, j) => j % 4 === 3 && v > 0)) continue
          tiles.push({ source: i, index: tiles.length, mask: settings.mask })
        }
        if (!tiles.length)
          throw Error(l('No nonempty tiles selected.', '没有选中非空图块。', '空でないタイルを選択してください。'))
        const columns = Math.min(outCols, tiles.length)
        const atlas = document.createElement('canvas')
        const height = Math.ceil(tiles.length / columns) * h
        if (columns * w > 16384 || height > 16384 || columns * w * height > 32_000_000) throw Error('16384 px / 32 MP')
        atlas.width = columns * w
        atlas.height = height
        const dest = atlas.getContext('2d')!
        for (const tile of tiles) {
          render(tile.source)
          dest.drawImage(cell, (tile.index % columns) * w, Math.floor(tile.index / columns) * h)
        }
        const atlasPng = await png(atlas)
        if (atlasMode === 'paint') {
          await onPaint(new File([atlasPng], 'adjusted-atlas.png', { type: 'image/png' }), w, h)
          return
        }
        const zip = new JSZip()
        zip.file('atlas.png', atlasPng)
        zip.file(
          'rules.json',
          JSON.stringify(
            { tileWidth: w, tileHeight: h, columns, directionBits: { N: 1, E: 2, S: 4, W: 8 }, tiles },
            null,
            2,
          ),
        )
        file = atlasMode === 'png' ? atlasPng : await zip.generateAsync({ type: 'blob' })
      }
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = single ? 'tile-' + selected + '.png' : atlasMode === 'png' ? 'compact-atlas.png' : 'compact-atlas.zip'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  const scale = {
    maxWidth: '100%',
    alignSelf: 'start',
    imageRendering: 'pixelated' as const,
    cursor: 'crosshair',
    background: 'repeating-conic-gradient(#ccc 0% 25%, white 0% 50%) 0 0 / 12px 12px',
  }
  return (
    <Flex vertical gap={12}>
      <label>
        {l('Import tile atlas', '导入瓦片图集', 'アトラスを読み込む')}{' '}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void load(file)
            e.target.value = ''
          }}
        />
      </label>
      <Flex wrap="wrap" gap={12}>
        <label>
          {l('Tile width', '图块宽度', 'タイル幅')}{' '}
          <InputNumber aria-label={l('Tile width','图块宽度','タイル幅')} min={1} max={512} precision={0} value={w} onChange={(v) => resize(v, 'w')} />
        </label>
        <label>
          {l('Tile height', '图块高度', 'タイル高さ')}{' '}
          <InputNumber aria-label={l('Tile height','图块高度','タイル高')} min={1} max={512} precision={0} value={h} onChange={(v) => resize(v, 'h')} />
        </label>
      </Flex>
      {bitmap && !valid && (
        <Typography.Text type="warning">
          {l('Adjust tile size to fit', '请调整图块尺寸', 'タイルサイズを調整してください')} (1–
          {TILE_MAP_MAX_PALETTE_TILES})
        </Typography.Text>
      )}
      {valid && (
        <>
          <canvas
            ref={grid}
            aria-label={l('Tile atlas', '瓦片图集', 'タイルアトラス')}
            width={cols * w}
            height={rows * h}
            style={{ ...scale, width: Math.min(800, Math.max(160, cols * w)) }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              setSelected(
                Math.floor(((e.clientY - rect.top) * rows) / rect.height) * cols +
                  Math.floor(((e.clientX - rect.left) * cols) / rect.width),
              )
            }}
          />
          <Flex wrap="wrap" gap={10} align="center">
            <label>
              {l('Tile index', '图块编号', 'タイル番号')}{' '}
              <InputNumber
                min={0}
                max={count - 1}
                precision={0}
                value={selected}
                onChange={(v) => {
                  if (v !== null && v >= 0 && v < count) setSelected(v)
                }}
              />
            </label>
            <Button onClick={() => patch({ turns: (edit.turns + 1) % 4 })}>
              {l('Rotate', '旋转', '回転')} 90° ({90 * edit.turns}°)
            </Button>
            <Checkbox checked={edit.flipX} onChange={(e) => patch({ flipX: e.target.checked })}>
              {l('Flip X', '水平翻转', '左右反転')}
            </Checkbox>
            <Checkbox checked={edit.flipY} onChange={(e) => patch({ flipY: e.target.checked })}>
              {l('Flip Y', '垂直翻转', '上下反転')}
            </Checkbox>
            <Checkbox checked={edit.included} onChange={(e) => patch({ included: e.target.checked })}>
              {l('Include in atlas', '加入图集', 'アトラスに含める')}
            </Checkbox>
          </Flex>
          <Flex gap={12} wrap="wrap">
            {l('Connections', '连接规则', '接続ルール')}
            {(['N', 'E', 'S', 'W'] as const).map((d) => (
              <Checkbox
                key={d}
                checked={!!(edit.mask & directionBits[d])}
                onChange={() => patch({ mask: edit.mask ^ directionBits[d] })}
              >
                {d}
              </Checkbox>
            ))}
          </Flex>
          <details>
            <summary>{l('Test connection rules', '测试连接规则', '接続ルールのテスト')}</summary>
            <p>
              {l(
                'Click to paint or erase. Pink cells need a matching rule. The first matching included tile wins.',
                '点击可绘制或擦除。粉色表示缺少规则；使用首个匹配且已加入的图块。',
                'クリックで描画・削除。ピンクはルール不足です。最初の一致タイルを使用します。',
              )}
            </p>
            <canvas
              ref={sample}
              width={w * 5}
              height={h * 5}
              style={{ ...scale, width: 200 }}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                const i =
                  Math.floor(((e.clientY - r.top) * 5) / r.height) * 5 +
                  Math.floor(((e.clientX - r.left) * 5) / r.width)
                setPattern((p) => p.map((n, j) => (i === j ? (n < 0 ? 0 : -1) : n)))
              }}
            />
          </details>
          <Flex wrap="wrap" gap={12}>
            <label>
              {l('Output columns', '输出列数', '出力列数')}{' '}
              <InputNumber
                min={1}
                max={256}
                precision={0}
                value={outCols}
                onChange={(v) => {
                  if (v && v >= 1 && v <= 256) setOutCols(v)
                }}
              />
            </label>
            <Button disabled={busy} onClick={() => void output(true)}>
              {l('Export tile PNG', '导出单个图块 PNG', '単一タイル PNG')}
            </Button>
            <Button disabled={busy} onClick={() => void output(false)}>
              {l('Compact atlas + rules ZIP', '紧凑图集与规则 ZIP', '詰め合わせアトラス・ルール ZIP')}
            </Button>
          </Flex>
        </>
      )}
      {bitmap && <Flex gap={8} wrap="wrap">{([
        ['originX', l('Start X', '起点 X', '開始 X')], ['originY', l('Start Y', '起点 Y', '開始 Y')],
        ['gapX', l('Horizontal gap', '横向间距', '水平間隔')], ['gapY', l('Vertical gap', '纵向间距', '垂直間隔')],
      ] as const).map(([key,label]) => <label key={key}>{label} <input type="number" min={0} max={4096} value={gutters[key]} onChange={e => {
        const n = e.currentTarget.valueAsNumber
        if (Number.isInteger(n) && n >= 0 && n <= 4096) {
          setGutters(current => ({ ...current, [key]: n })); setEdits({}); setSelected(0)
        }
      }} /></label>)}</Flex>}
      {valid && <Flex wrap="wrap" gap={8}>
        <Button disabled={busy} onClick={() => void output(false, 'png')}>{l('Compact atlas PNG','紧凑图集 PNG','アトラス PNG')}</Button>
        <Button disabled={busy} onClick={() => void output(false, 'paint')}>{l('Paint with this atlas','用此图集绘制地图','このアトラスで描く')}</Button>
      </Flex>}
      {bitmap && <TileOwnArtTerrain bitmap={bitmap} disabled={busy} onPaint={onPaint} />}
      {error && (
        <Typography.Text role="alert" type="danger">
          {error}
        </Typography.Text>
      )}
    </Flex>
  )
}
