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
  resizeTileMapCells,
  saveTileMapProject,
  validTileMapGrid,
  type TileMapGrid,
} from '../lib/tileMapProject'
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

export default function TileMapEditor({ onBack }: { onBack: () => void }) {
  const { t } = useLanguage()
  const { message } = App.useApp()
  const { token } = theme.useToken()
  const id = useId()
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
    setCells((current) => resizeTileMapCells(current, grid, next, tileCount, atlasColumns))
    if (key === 'tileWidth' || key === 'tileHeight') setSelectedTile(0)
    setCursor(({ x, y }) => ({ x: Math.min(x, next.columns - 1), y: Math.min(y, next.rows - 1) }))
  }

  async function importAtlas(file: File) {
    const request = ++requestId.current
    setLoading(true)
    try {
      const bitmap = await readTileAtlas(file)
      if (request !== requestId.current) {
        bitmap.close()
        return false
      }
      const canFitInitialAtlas = !atlas && grid.tileWidth === DEFAULT_GRID.tileWidth && grid.tileHeight === DEFAULT_GRID.tileHeight
      let next = grid
      if (canFitInitialAtlas && !getAtlasGrid(bitmap, grid)) {
        next = [16, 32, 64, 128].map((size) => ({
          ...grid, tileWidth: Math.min(size, bitmap.width), tileHeight: Math.min(size, bitmap.height),
        })).find((candidate) => validTileMapGrid(candidate) && getAtlasGrid(bitmap, candidate)) ?? grid
      }
      const dimensions = getAtlasGrid(bitmap, next)
      if (!dimensions) {
        bitmap.close()
        void message.warning(t('tileMapLimit'))
        return false
      }
      const png = file.type === 'image/png' ? file : new File([file], file.name, { type: 'image/png' })
      setAtlas({ file: png, bitmap, url: URL.createObjectURL(png) })
      const atlasColumns = layout ? { previous: layout.columns, next: dimensions.columns } : undefined
      setCells((current) => resizeTileMapCells(current, grid, next, dimensions.columns * dimensions.rows, atlasColumns))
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
    const tile = erasing ? EMPTY_TILE : selectedTile
    setCells((current) => {
      if (current[position] === tile) return current
      const next = [...current]
      next[position] = tile
      return next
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
      download(await saveTileMapProject(grid, cells, atlas.file), 'tile-map.json')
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
        <Button type="primary" disabled={!atlas || loading} icon={<DownloadOutlined />} onClick={exportPng}>
          {t('tileMapExport')}
        </Button>
      </Flex>
      <Flex wrap="wrap" gap={20} align="start">
        <Flex vertical gap={12} style={{ flex: '1 1 250px', minWidth: 0, maxWidth: 350 }}>
          <StashDropZone
            onStashDrop={importAtlas}
            maxSizeMB={TILE_MAP_MAX_ATLAS_BYTES / (1024 * 1024)}
            onSizeError={() => void message.error(t('tileMapInvalidAtlas'))}
          >
            <Upload.Dragger
              accept=".png,image/png"
              disabled={loading}
              showUploadList={false}
              beforeUpload={(file) => {
                void importAtlas(file)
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
                  disabled={loading}
                  style={{ width: 88 }}
                />
              </Flex>
            ))}
          </Flex>
          {atlas && layout && (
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
    </Card>
  )
}
