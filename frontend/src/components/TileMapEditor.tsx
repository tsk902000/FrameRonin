import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeftOutlined, DownloadOutlined, PictureOutlined } from '@ant-design/icons'
import { App, Button, Card, Flex, InputNumber, Typography, Upload, theme } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  EMPTY_TILE,
  TILE_MAP_MAX_ATLAS_BYTES,
  TILE_MAP_MAX_SIDE,
  TILE_MAP_MAX_TILE_SIZE,
  drawTileMap,
  getAtlasGrid,
  loadTileMapProject,
  readTileAtlas,
  packSpacedAtlas,
  type AtlasSpacing,
  resizeTileMapCells,
  saveTileMapProject,
  validTileMapGrid,
  type TileMapGrid,
} from '../lib/tileMapProject'
import { useAgentImageGenerator } from '../agentImage/context'
import { atlasMapping, ruleLayout, retile, textureAtlas, type AutoRule } from '../lib/autotiles'
import { tileGodotProject } from '../lib/tileGodot'
import TileMapEditorAdjust from './TileMapEditorAdjust'
import StashDropZone from './StashDropZone'

const DEFAULT_GRID: TileMapGrid = { tileWidth: 16, tileHeight: 16, columns: 16, rows: 12 }
const GRID_FIELDS = [
  ['tileWidth', 'tileMapTileWidth', TILE_MAP_MAX_TILE_SIZE],
  ['tileHeight', 'tileMapTileHeight', TILE_MAP_MAX_TILE_SIZE],
  ['columns', 'tileMapColumns', TILE_MAP_MAX_SIDE],
  ['rows', 'tileMapRows', TILE_MAP_MAX_SIDE],
] as const
const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

interface AtlasSource {
  file: File
  bitmap: ImageBitmap
  url: string
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function TileMapEditor({ onBack, initialMode, initialRule = 'terrain16' }: { onBack: () => void; initialMode?: 'adjust'; initialRule?: AutoRule }) {
  const { t, lang } = useLanguage()
  const [adjust, setAdjust] = useState(initialMode === 'adjust')
  const { openGenerator } = useAgentImageGenerator()
  const labels = {
    en: ['Autotiles', 'Manual', 'Terrain 16', 'Terrain 47', 'Wall 16', 'Apply rule to current atlas', 'Build from texture', 'Generate texture', 'Atlas PNG', 'Mask mapping JSON', 'Legend', 'Use a row-major atlas. Applying a rule connects all painted cells.'],
    zh: ['自动拼接', '手动', '地形 16', '地形 47', '墙体 16', '将规则应用到当前图集', '从纹理构建', '生成纹理', '图集 PNG', '掩码映射 JSON', '拼接图例', '图集按行排列。应用规则后，已绘制单元按相邻关系连接。'],
    ja: ['オートタイル', '手動', '地形 16', '地形 47', '壁 16', '現在のアトラスに適用', 'テクスチャから作成', 'テクスチャを生成', 'アトラス PNG', 'マスク対応表 JSON', '凡例', 'アトラスは行順です。適用すると描画済みセルが接続されます。'],
  }[lang]
  const [autoRule, setAutoRule] = useState<AutoRule>()
  const [choice, setChoice] = useState<AutoRule>(initialRule)
  const shape = ruleLayout(choice)
  const ruleNames = { terrain16: labels[2], terrain47: labels[3], wall16: labels[4] }
  const { message } = App.useApp()
  const { token } = theme.useToken()
  const id = useId()
  const [spacing, setSpacing] = useState<AtlasSpacing>({ marginX: 0, marginY: 0, gapX: 0, gapY: 0 })
  const spacingLabels = {
    en: ['Atlas import spacing (px)', 'Horizontal margin', 'Vertical margin', 'Horizontal gutter', 'Vertical gutter'],
    zh: ['图集导入间距（像素）', '左右边距', '上下边距', '水平间隙', '垂直间隙'],
    ja: ['アトラス読み込み間隔（px）', '左右の余白', '上下の余白', '横の間隔', '縦の間隔'],
  }[lang]
  const [grid, setGrid] = useState(DEFAULT_GRID)
  const [cells, setCells] = useState(() => Array<number>(DEFAULT_GRID.columns * DEFAULT_GRID.rows).fill(EMPTY_TILE))
  const [atlas, setAtlas] = useState<AtlasSource>()
  const [selectedTile, setSelectedTile] = useState(0)
  const [erasing, setErasing] = useState(false)
  const [cursor, setCursor] = useState({ x: 0, y: 0 })
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)
  const preview = useRef<HTMLCanvasElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)

  const layout = atlas && getAtlasGrid(atlas.bitmap, grid)
  const width = grid.columns * grid.tileWidth
  const height = grid.rows * grid.tileHeight
  const zoom = Math.max(1, Math.min(4, Math.floor(640 / Math.max(width, height))))

  useEffect(() => {
    const context = preview.current?.getContext('2d')
    if (context) drawTileMap(context, atlas?.bitmap, grid, cells)
  }, [atlas, grid, cells])

  useEffect(() => () => {
    if (!atlas) return
    atlas.bitmap.close()
    URL.revokeObjectURL(atlas.url)
  }, [atlas])

  useEffect(() => () => { requestId.current++ }, [])

  function updateGrid(key: keyof TileMapGrid, input: number | null) {
    if (input === null || input === grid[key]) return
    const next = { ...grid, [key]: input }
    const nextLayout = atlas && getAtlasGrid(atlas.bitmap, next)
    if (!validTileMapGrid(next) || (atlas && !nextLayout)) {
      void message.warning(t('tileMapLimit'))
      return
    }
    const tileCount = nextLayout ? nextLayout.columns * nextLayout.rows : 0
    const atlasColumns = layout && nextLayout ? { previous: layout.columns, next: nextLayout.columns } : undefined
    setGrid(next)
    setCells((current) => {
      const resized = resizeTileMapCells(current, grid, next, tileCount, atlasColumns)
      return autoRule ? retile(resized, next.columns, autoRule) : resized
    })
    if (key === 'tileWidth' || key === 'tileHeight') setSelectedTile(0)
    setCursor(({ x, y }) => ({ x: Math.min(x, next.columns - 1), y: Math.min(y, next.rows - 1) }))
  }

  async function importAtlas(file: File, rule?: AutoRule, tileSize?: { tileWidth: number; tileHeight: number }, importSpacing?: AtlasSpacing) {
    const request = ++requestId.current
    setLoading(true)
    try {
      if (importSpacing && Object.values(importSpacing).some(value => value > 0)) {
        file = await packSpacedAtlas(file, grid, importSpacing, rule)
      }
      const bitmap = await readTileAtlas(file)
      if (request !== requestId.current) {
        bitmap.close()
        return false
      }
      const desired = rule && ruleLayout(rule)
      const canFitInitialAtlas = !atlas && grid.tileWidth === DEFAULT_GRID.tileWidth && grid.tileHeight === DEFAULT_GRID.tileHeight
      let next = desired ? { ...grid, tileWidth: bitmap.width / desired.columns, tileHeight: bitmap.height / desired.rows } : { ...grid, ...tileSize }
      if (!tileSize && !desired && canFitInitialAtlas && !getAtlasGrid(bitmap, grid)) {
        next = [16, 32, 64, 128].map((size) => ({
          ...grid, tileWidth: Math.min(size, bitmap.width), tileHeight: Math.min(size, bitmap.height),
        })).find((candidate) => validTileMapGrid(candidate) && getAtlasGrid(bitmap, candidate)) ?? grid
      }
      const dimensions = getAtlasGrid(bitmap, next)
      if (!dimensions || !validTileMapGrid(next)) {
        bitmap.close()
        void message.warning(t('tileMapLimit'))
        return false
      }
      const png = file.type === 'image/png' ? file : new File([file], file.name, { type: 'image/png' })
      setAutoRule(rule)
      setAtlas({ file: png, bitmap, url: URL.createObjectURL(png) })
      const atlasColumns = layout ? { previous: layout.columns, next: dimensions.columns } : undefined
      setCells((current) => rule ? retile(current, grid.columns, rule) : resizeTileMapCells(current, grid, next, dimensions.columns * dimensions.rows, atlasColumns))
      setGrid(next)
      setSelectedTile(0)
      setErasing(false)
      return true
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  async function openProject(file: File) {
    const request = ++requestId.current
    setLoading(true)
    try {
      const project = await loadTileMapProject(file)
      if (request !== requestId.current) {
        project.bitmap.close()
        return
      }
      setAtlas({ file: project.atlas, bitmap: project.bitmap, url: URL.createObjectURL(project.atlas) })
      setAutoRule(project.autoRule)
      if (project.autoRule) setChoice(project.autoRule)
      setGrid(project.grid)
      setCells(project.cells)
      setSelectedTile(0)
      setErasing(false)
      setCursor({ x: 0, y: 0 })
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidProject'))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  function chooseTile(index: number) {
    setSelectedTile(index)
    setErasing(false)
  }

  function onPaletteKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!layout) return
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -layout.columns, ArrowDown: layout.columns }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const next = index + offset
    if (next < 0 || next >= layout.columns * layout.rows) return
    chooseTile(next)
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-tile-index="${next}"]`)?.focus()
  }

  function paint(x: number, y: number) {
    if (!layout || loading) return
    const position = y * grid.columns + x
    const tile = erasing ? EMPTY_TILE : autoRule ? 0 : selectedTile
    setCells((current) => {
      if (current[position] === tile || (autoRule && !erasing && current[position] >= 0)) return current
      const next = [...current]
      next[position] = tile
      return autoRule ? retile(next, grid.columns, autoRule) : next
    })
  }

  function onCanvasPointer(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.floor((event.clientX - rect.left) * grid.columns / rect.width)
    const y = Math.floor((event.clientY - rect.top) * grid.rows / rect.height)
    if (x < 0 || x >= grid.columns || y < 0 || y >= grid.rows) return
    setCursor((current) => current.x === x && current.y === y ? current : { x, y })
    if ((event.buttons & 1) !== 0) paint(x, y)
  }

  function onCanvasKey(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      paint(cursor.x, cursor.y)
      return
    }
    const x = cursor.x + Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
    const y = cursor.y + Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
    if (x === cursor.x && y === cursor.y) return
    event.preventDefault()
    setCursor({ x: Math.max(0, Math.min(x, grid.columns - 1)), y: Math.max(0, Math.min(y, grid.rows - 1)) })
  }

  async function saveProject() {
    if (!atlas) return
    try {
      download(await saveTileMapProject(grid, cells, atlas.file, autoRule), 'tile-map.json')
    } catch {
      void message.error(t('tileMapExportFailed'))
    }
  }

  async function buildTexture(file: File) {
    const request = ++requestId.current
    setLoading(true)
    try {
      if (file.size > TILE_MAP_MAX_ATLAS_BYTES) throw Error('texture')
      const sheet = await textureAtlas(file, choice, grid.tileWidth, grid.tileHeight)
      return request === requestId.current && await importAtlas(sheet, choice)
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  function applyRule() {
    if (!atlas) return
    const next = { ...grid, tileWidth: atlas.bitmap.width / shape.columns, tileHeight: atlas.bitmap.height / shape.rows }
    if (!validTileMapGrid(next)) {
      void message.warning(t('tileMapLimit'))
      return
    }
    setGrid(next)
    setAutoRule(choice)
    setSelectedTile(0)
    setCells(current => retile(current, next.columns, choice))
    setErasing(false)
  }

  async function exportGodot() {
    if (!atlas || !layout) return
    try {
      download(await tileGodotProject(atlas.file, layout, grid, cells, autoRule), 'tile-map-godot.zip')
    } catch {
      void message.error(t('tileMapExportFailed'))
    }
  }

  function exportPng() {
    preview.current?.toBlob((blob) => {
      if (blob) download(blob, 'tile-map.png')
      else void message.error(t('tileMapExportFailed'))
    }, 'image/png')
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 12 }}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('tileMapTitle')}</Typography.Title>
      <Flex wrap="wrap" gap={8} style={{ marginBottom: 12 }}>
        <Button type={adjust ? 'default' : 'primary'} onClick={() => setAdjust(false)}>{t('tileMapTitle')}</Button>
        <Button type={adjust ? 'primary' : 'default'} onClick={() => setAdjust(true)}>{{en:'Tile Adjustment Pro',zh:'瓦片调整 Pro',ja:'タイル調整 Pro'}[lang]}</Button>
      </Flex>
      <div hidden={!adjust}><TileMapEditorAdjust onPaint={async (file, tileWidth, tileHeight) => {
        if (await importAtlas(file, undefined, { tileWidth, tileHeight })) setAdjust(false)
      }} /></div>
      <div hidden={adjust}>
      <Typography.Paragraph type="secondary">{t('tileMapIntro')}</Typography.Paragraph>
      <Flex wrap="wrap" gap={12} style={{ marginBottom: 16 }}>
        <Button disabled={loading} onClick={() => projectInput.current?.click()}>{t('tileMapLoad')}</Button>
        <input
          type="file"
          ref={projectInput}
          hidden
          aria-label={t('tileMapLoad')}
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void openProject(file)
            event.currentTarget.value = ''
          }}
        />
        <Button disabled={!atlas || loading} onClick={() => void saveProject()}>{t('tileMapSave')}</Button>
        <Button disabled={!atlas || loading} icon={<DownloadOutlined />} onClick={exportGodot}>Godot 4 ZIP</Button>
        <Button type="primary" disabled={!atlas || loading} icon={<DownloadOutlined />} onClick={exportPng}>
          {t('tileMapExport')}
        </Button>
      </Flex>
      <Flex wrap="wrap" gap={20} align="start">
        <Flex vertical gap={12} style={{ flex: '1 1 250px', minWidth: 0, maxWidth: 350 }}>
          <StashDropZone
            onStashDrop={file => importAtlas(file, undefined, undefined, spacing)}
            maxSizeMB={TILE_MAP_MAX_ATLAS_BYTES / (1024 * 1024)}
            onSizeError={() => void message.error(t('tileMapInvalidAtlas'))}
          >
            <Upload.Dragger
              accept=".png,image/png"
              disabled={loading}
              showUploadList={false}
              beforeUpload={(file) => {
                void importAtlas(file, undefined, undefined, spacing)
                return false
              }}
            >
              <PictureOutlined aria-hidden />
              <div>{t('tileMapUploadAtlas')}</div>
            </Upload.Dragger>
          </StashDropZone>
          <Flex wrap="wrap" gap={12}>
            {GRID_FIELDS.map(([key, label, max]) => (
              <Flex vertical key={key} gap={4}>
                <label htmlFor={`${id}-${key}`}>{t(label)}</label>
                <InputNumber
                  id={`${id}-${key}`}
                  value={grid[key]}
                  onChange={(value) => updateGrid(key, value)}
                  min={1}
                  max={max}
                  precision={0}
                  disabled={loading || (!!autoRule && (key === 'tileWidth' || key === 'tileHeight'))}
                  style={{ width: 88 }}
                />
              </Flex>
            ))}
          </Flex>
          <details>
            <summary>{spacingLabels[0]}</summary>
            <Flex wrap="wrap" gap={12}>
              {(['marginX', 'marginY', 'gapX', 'gapY'] as const).map((key, index) => <Flex vertical key={key}>
                <label htmlFor={id + key}>{spacingLabels[index + 1]}</label>
                <InputNumber id={id + key} value={spacing[key]} min={0} max={4096} precision={0} disabled={loading}
                  onChange={value => setSpacing(prev => ({ ...prev, [key]: value ?? 0 }))} />
              </Flex>)}
            </Flex>
          </details>
          <Typography.Text strong>{labels[0]} · {autoRule ? ruleNames[autoRule] : labels[1]}</Typography.Text>
          <select aria-label={labels[0]} disabled={loading} value={choice} onChange={e => setChoice(e.target.value as AutoRule)}>
            {Object.entries(ruleNames).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
          </select>
          <Typography.Text type="secondary">{shape.columns} × {shape.rows} · {labels[11]}</Typography.Text>
          <Flex wrap="wrap" gap={6}>
            <Upload accept="image/png" disabled={loading} showUploadList={false} beforeUpload={file => { void importAtlas(file, choice, undefined, spacing); return false }}>
              <Button disabled={loading}>{{ en: 'Import rule atlas', zh: '导入规则图集', ja: 'ルールアトラスを読み込む' }[lang]}</Button>
            </Upload>
            <Button disabled={loading || !atlas} onClick={applyRule}>{labels[5]}</Button>
            {autoRule && <Button disabled={loading} onClick={() => setAutoRule(undefined)}>{labels[1]}</Button>}
            <Upload accept="image/png,image/jpeg,image/webp" disabled={loading} showUploadList={false} beforeUpload={file => { void buildTexture(file); return false }}>
              <Button disabled={loading}>{labels[6]}</Button>
            </Upload>
            <Button disabled={loading} onClick={() => openGenerator({ title: ruleNames[choice],
              initialPrompt: 'Create one seamless, top-down pixel-art ' + (choice === 'wall16' ? 'stone wall' : 'ground') + ' material texture. Fill the entire image edge to edge, with no borders, objects, text or grid.',
              onUseImage: buildTexture })}>{labels[7]}</Button>
          </Flex>
          <details><summary>{labels[10]} · {ruleNames[choice]}</summary>
            <div style={{ maxHeight: 180, overflow: 'auto' }}>{atlasMapping(choice, grid.tileWidth, grid.tileHeight).tiles.map(tile =>
              <div key={tile.index}>#{tile.index} · {tile.mask} · {tile.neighbors.join(' + ') || '∅'}</div>)}</div>
          </details>
          {autoRule && atlas && <img src={atlas.url} alt={ruleNames[autoRule]} style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', alignSelf: 'start', imageRendering: 'pixelated', background: CHECKERBOARD }} />}
          {autoRule && atlas && <Flex wrap="wrap" gap={6}>
            <Button onClick={() => download(atlas.file, autoRule + '.png')}>{labels[8]}</Button>
            <Button onClick={() => download(new Blob([JSON.stringify(atlasMapping(autoRule, grid.tileWidth, grid.tileHeight), null, 2)], { type: 'application/json' }), autoRule + '-mapping.json')}>{labels[9]}</Button>
          </Flex>}
          {atlas && layout && !autoRule && (
            <>
              <Typography.Text strong>{t('tileMapPalette')}</Typography.Text>
              <div style={{ maxHeight: 280, overflow: 'auto', padding: 4 }}>
                <div role="group" aria-label={t('tileMapPalette')} style={{ display: 'grid', gridTemplateColumns: `repeat(${layout.columns}, max-content)`, gap: 4 }}>
                  {Array.from({ length: layout.columns * layout.rows }, (_, index) => {
                    const tileZoom = 40 / Math.max(grid.tileWidth, grid.tileHeight)
                    const selected = index === selectedTile
                    return (
                      <button
                        type="button"
                        key={index}
                        data-tile-index={index}
                        tabIndex={selected ? 0 : -1}
                        aria-pressed={selected && !erasing}
                        aria-label={t('tileMapTile', { n: index + 1 })}
                        onClick={() => chooseTile(index)}
                        onKeyDown={(event) => onPaletteKey(event, index)}
                        style={{
                          border: `2px solid ${selected && !erasing ? token.colorPrimary : token.colorBorder}`,
                          borderRadius: 4,
                          padding: 2,
                          cursor: 'pointer',
                          background: CHECKERBOARD,
                        }}
                      >
                        <span
                          aria-hidden
                          style={{
                            display: 'block',
                            width: grid.tileWidth * tileZoom,
                            height: grid.tileHeight * tileZoom,
                            backgroundImage: `url(${atlas.url})`,
                            backgroundPosition: `${-(index % layout.columns) * grid.tileWidth * tileZoom}px ${-Math.floor(index / layout.columns) * grid.tileHeight * tileZoom}px`,
                            backgroundSize: `${atlas.bitmap.width * tileZoom}px ${atlas.bitmap.height * tileZoom}px`,
                            backgroundRepeat: 'no-repeat',
                            imageRendering: 'pixelated',
                          }}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </Flex>
        <Flex vertical gap={8} style={{ flex: '3 1 340px', minWidth: 0 }}>
          <Flex wrap="wrap" gap={8}>
            <Button disabled={!atlas || loading} aria-pressed={!erasing} type={erasing ? 'default' : 'primary'} onClick={() => setErasing(false)}>
              {t('tileMapPaint')}
            </Button>
            <Button disabled={!atlas || loading} aria-pressed={erasing} type={erasing ? 'primary' : 'default'} onClick={() => setErasing(true)}>
              {t('tileMapErase')}
            </Button>
          </Flex>
          <div style={{ position: 'relative', background: CHECKERBOARD, width: width * zoom, maxWidth: '100%' }}>
            <canvas
              ref={preview}
              width={width}
              height={height}
              aria-label={t('tileMapCanvas')}
              aria-describedby={`${id}-controls`}
              tabIndex={atlas ? 0 : -1}
              onPointerDown={onCanvasPointer}
              onPointerMove={onCanvasPointer}
              onKeyDown={onCanvasKey}
              style={{ display: 'block', width: '100%', imageRendering: 'pixelated', touchAction: 'none' }}
            />
            <div
              aria-hidden
              style={{
                position: 'absolute', inset: 0, pointerEvents: 'none',
                backgroundImage: 'linear-gradient(to right, rgba(0,0,0,.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.2) 1px, transparent 1px)',
                backgroundSize: `${100 / grid.columns}% ${100 / grid.rows}%`,
              }}
            />
            {atlas && (
              <div
                aria-hidden
                style={{
                  position: 'absolute', pointerEvents: 'none', outline: `2px solid ${token.colorPrimary}`, outlineOffset: '-2px',
                  left: `${cursor.x * 100 / grid.columns}%`, top: `${cursor.y * 100 / grid.rows}%`,
                  width: `${100 / grid.columns}%`, height: `${100 / grid.rows}%`,
                }}
              />
            )}
          </div>
          <Typography.Text type="secondary" id={`${id}-controls`}>{t('tileMapKeyboardHint')}</Typography.Text>
        </Flex>
      </Flex>
      </div>
    </Card>
  )
}
