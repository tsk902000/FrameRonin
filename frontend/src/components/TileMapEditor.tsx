import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { App, Button, Card, Flex, Typography, Upload } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { retile, ruleLayout, textureAtlas, type AutoRule } from '../lib/autotiles'
import type { BorderRelation, BuiltBorderSet } from '../lib/tileBorders'
import { isoSizeFromSquare, isoTileError, projectAtlasFile, type TileMapShape } from '../lib/tileIsometric'
import {
  addVariation, convertRuleCells, createLayer, removeVariation, TILE_MAP_MAX_LAYERS, type TileLayer, type TileVariations,
} from '../lib/tileLayers'
import {
  TILE_MAP_MAX_ATLAS_BYTES, closeTileSources, getAtlasGrid, loadTileMapProject, packSpacedAtlas,
  readTileAtlas, resizeTileMapCells, saveTileMapProject, validTileMapGrid, type AtlasSpacing, type TileMapDocument, type TileMapGrid,
} from '../lib/tileMapProject'
import { readTilePreferences, writeTilePreferences, type TilePreferences } from '../lib/tileAutosave'
import {
  createProp, paletteRange, propRangeError, TILE_MAP_MAX_PROPS, TILE_PROP_MAX_SIDE, type PropRangeError, type TileProp,
} from '../lib/tileProps'
import type { TileExportInput } from '../lib/tileExport/shared'
import TileMapEditorAdjust from './TileMapEditorAdjust'
import StashDropZone from './StashDropZone'
import TileAutotilePanel from './tileMap/TileAutotilePanel'
import TileBorderBuilder from './tileMap/TileBorderBuilder'
import TileExportButtons from './tileMap/TileExportButtons'
import TileGridFields from './tileMap/TileGridFields'
import TileLayersPanel from './tileMap/TileLayersPanel'
import TileMapCanvas, { type TileTool } from './tileMap/TileMapCanvas'
import TilePalette, { type PaletteAtlas } from './tileMap/TilePalette'
import TileProjectBar, { TileAutosaveOffer } from './tileMap/TileProjectBar'
import TilePropsPanel from './tileMap/TilePropsPanel'
import TileToolbar, { type BrushAction } from './tileMap/TileToolbar'
import TileVariationsPanel from './tileMap/TileVariationsPanel'
import { initialTileHistory, moveLayer, tileHistoryReducer, withLayer } from './tileMap/tileHistory'
import { useRuleNames, useTileText } from './tileMap/tileMapText'
import TileModelTools from './tileMap/TileModelTools'
import { useTileModelText } from './tileMap/tileModelText'
import { useTileAutosave } from './tileMap/useTileAutosave'
import { ATLAS_SOURCE_ID, useTileModelOps } from './tileMap/useTileModelOps'
import { useTileSet } from './tileMap/useTileSet'
import { useTileStrokes } from './tileMap/useTileStrokes'

const DEFAULT_GRID: TileMapGrid = { tileWidth: 16, tileHeight: 16, columns: 16, rows: 12 }
const DEFAULT_ISO_GRID: TileMapGrid = { tileWidth: 32, tileHeight: 16, columns: 12, rows: 12 }
const FIT_SIZES = [16, 32, 64, 128]
const NO_SPACING: AtlasSpacing = { marginX: 0, marginY: 0, gapX: 0, gapY: 0 }

interface AtlasSource {
  file: File
  bitmap: ImageBitmap
  url: string
}

interface ImportOptions {
  rule?: AutoRule
  tileSize?: { tileWidth: number; tileHeight: number }
  spacing?: AtlasSpacing
  relation?: BorderRelation
  variations?: TileVariations
}

interface TileMapEditorProps {
  onBack: () => void
  initialMode?: 'adjust'
  initialRule?: AutoRule
}

const cellCount = (grid: TileMapGrid) => grid.columns * grid.rows

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function TileMapEditor({ onBack, initialMode, initialRule = 'terrain16' }: TileMapEditorProps) {
  const { t, lang } = useLanguage()
  const text = useTileText()
  const modelText = useTileModelText()
  const ruleNames = useRuleNames()
  const { message, modal } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [adjust, setAdjust] = useState(initialMode === 'adjust')
  const [shape, setShape] = useState<TileMapShape>('orthogonal')
  const [grid, setGrid] = useState(DEFAULT_GRID)
  const [history, dispatch] = useReducer(tileHistoryReducer, null,
    () => initialTileHistory([createLayer(text('layerName', { n: 1 }), cellCount(DEFAULT_GRID))]))
  const layers = history.present
  const [activeId, setActiveId] = useState(() => history.present[0].id)
  const activeLayer = layers.find(layer => layer.id === activeId) ?? layers[0]
  const [atlas, setAtlas] = useState<AtlasSource>()
  const [autoRule, setAutoRule] = useState<AutoRule>()
  const [choice, setChoice] = useState<AutoRule>(initialRule)
  const [relation, setRelation] = useState<BorderRelation>()
  const [variations, setVariations] = useState<TileVariations>({})
  const [selectedTile, setSelectedTile] = useState(0)
  const [rangeEnd, setRangeEnd] = useState<number>()
  const [props, setProps] = useState<TileProp[]>([])
  const [activePropId, setActivePropId] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [action, setAction] = useState<BrushAction>('paint')
  const [tool, setTool] = useState<TileTool>('brush')
  const [prefs, setPrefs] = useState<TilePreferences>(readTilePreferences)
  const [loading, setLoading] = useState(false)
  const [spacing, setSpacing] = useState<AtlasSpacing>(NO_SPACING)
  const requestId = useRef(0)
  const preview = useRef<HTMLCanvasElement>(null)
  const layout = atlas ? getAtlasGrid(atlas.bitmap, grid) : null
  const iso = shape === 'isometric'
  // Decoration (raw) layers take palette tiles directly, even on an autotiled map.
  const rawPaint = !autoRule || !!activeLayer.raw
  const tileSets = useTileSet({
    atlas, size: { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight },
    onBaked: (file, bitmap) => setAtlas({ file, bitmap, url: URL.createObjectURL(file) }),
    onBakeFailed: () => void message.error(modelText('bakeFailed')),
  })
  const ops = useTileModelOps({
    tileSets, grid, layers, activeLayer, dispatch, onActivateLayer: setActiveId,
    solid: (layer, cell) => cell >= 0 && (!!layer.raw || !autoRule || cell !== relation?.fill),
    onSelectTile: tile => { setSelectedTile(tile); setRangeEnd(undefined) },
  })
  // Regions on missing layers or outside the map are never saved (the loader rejects or drops them).
  const syncRegions = useMemo(() => ops.syncRegions.filter(region => layers.some(layer => layer.id === region.layer)
    && region.x < grid.columns && region.y < grid.rows), [ops.syncRegions, layers, grid.columns, grid.rows])
  const doc = useMemo<TileMapDocument>(() => ({
    shape, grid, autoRule, relation, layers, activeLayer: activeLayer.id, variations, props, tileSet: tileSets.document, syncRegions,
  }), [shape, grid, autoRule, relation, layers, activeLayer.id, variations, props, tileSets.document, syncRegions])
  const activeProp = rawPaint ? props.find(prop => prop.id === activePropId) : undefined
  const autosave = useTileAutosave(doc, atlas?.file)
  const strokes = useTileStrokes({
    grid, ready: !!layout && !loading, action, tool, autoRule: activeLayer.raw ? undefined : autoRule,
    relation: activeLayer.raw ? undefined : relation, selectedTile, brushSize: prefs.brushSize, activeProp, activeLayer, dispatch,
  })
  const { cursor, setCursor, anchor, setAnchor } = strokes
  const range = layout && rangeEnd !== undefined ? paletteRange(selectedTile, rangeEnd, layout.columns) : undefined
  const propError = propRangeError(range ?? { columns: 1, rows: 1 }, props.length)

  useEffect(() => () => {
    if (!atlas) return
    atlas.bitmap.close()
    URL.revokeObjectURL(atlas.url)
  }, [atlas])

  useEffect(() => () => { requestId.current++ }, [])

  useEffect(() => {
    if (adjust) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) dispatch({ type: 'undo' })
      else if (key === 'y' || (key === 'z' && event.shiftKey)) dispatch({ type: 'redo' })
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adjust])

  function resetLayers(next: TileLayer[], active?: string) {
    dispatch({ type: 'reset', layers: next })
    setActiveId(active && next.some(layer => layer.id === active) ? active : next[0].id)
  }

  /** Selection state that refers to atlas indices; cleared whenever the atlas or its tile size changes. */
  function resetTileSelection(nextProps: TileProp[] = []) {
    setSelectedTile(0)
    setRangeEnd(undefined)
    setProps(nextProps)
    setActivePropId(undefined)
    setPicking(false)
  }

  /** Definitions refer to source cells at the current tile size; the baked atlas stays as a plain atlas. */
  function flattenTileSet(notify = true) {
    if (notify && tileSets.state) void message.info(modelText('flattened'))
    tileSets.reset()
    ops.setSyncRegions([])
    ops.setProxyFor(undefined)
  }

  function updatePrefs(patch: Partial<TilePreferences>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    writeTilePreferences(next)
  }

  function resizeGrid(next: TileMapGrid) {
    const nextLayout = atlas && getAtlasGrid(atlas.bitmap, next)
    const shapeError = iso ? isoTileError(next) : null
    if (!validTileMapGrid(next) || (atlas && !nextLayout) || shapeError) {
      void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
      return
    }
    const tileCount = nextLayout ? nextLayout.columns * nextLayout.rows : 0
    const atlasColumns = layout && nextLayout ? { previous: layout.columns, next: nextLayout.columns } : undefined
    const tileChanged = next.tileWidth !== grid.tileWidth || next.tileHeight !== grid.tileHeight
    resetLayers(layers.map(layer => {
      const resized = resizeTileMapCells(layer.cells, grid, next, tileCount, atlasColumns)
      return { ...layer, cells: autoRule && !layer.raw ? retile(resized, next.columns, autoRule, relation?.fill) : resized }
    }), activeLayer.id)
    setGrid(next)
    ops.setSyncRegions(current => current.filter(region => region.x < next.columns && region.y < next.rows))
    if (tileChanged) {
      resetTileSelection()
      setVariations({})
      flattenTileSet()
    }
    setAnchor(undefined)
    setCursor(({ x, y }) => ({ x: Math.min(x, next.columns - 1), y: Math.min(y, next.rows - 1) }))
  }

  function fittedGrid(bitmap: ImageBitmap, options: ImportOptions): TileMapGrid {
    if (options.tileSize) return { ...grid, ...options.tileSize }
    const desired = options.rule && ruleLayout(options.rule)
    if (desired) return { ...grid, tileWidth: bitmap.width / desired.columns, tileHeight: bitmap.height / desired.rows }
    const start = iso ? DEFAULT_ISO_GRID : DEFAULT_GRID
    const canFit = !atlas && grid.tileWidth === start.tileWidth && grid.tileHeight === start.tileHeight
    if (!canFit || getAtlasGrid(bitmap, grid)) return grid
    return FIT_SIZES.map(size => ({
      ...grid, tileWidth: Math.min(size, bitmap.width), tileHeight: Math.min(iso ? size / 2 : size, bitmap.height),
    })).find(candidate => validTileMapGrid(candidate) && getAtlasGrid(bitmap, candidate) && (!iso || !isoTileError(candidate))) ?? grid
  }

  /** Whether adopting a new atlas would drop work held only by the tile set, sync regions or decoration layers. */
  function atlasSwapLosesWork(): boolean {
    const model = tileSets.state?.model
    return (!!model && (model.sources.length > 1 || Object.keys(model.proxies).length > 0)) || ops.syncRegions.length > 0
      || layers.some(layer => layer.raw && layer.cells.some(cell => cell >= 0))
  }

  /** Ask before a new atlas replaces such work: it cannot be undone because the undo history is reset. */
  async function confirmAtlasSwap(): Promise<boolean> {
    if (!atlasSwapLosesWork()) return true
    return await modal.confirm({ title: modelText('replaceAtlasTitle'), content: modelText('replaceAtlasBody') })
  }

  // Importing or opening never answers a pending autosave offer: autosave stays paused until Restore or Discard.
  function adoptAtlas(file: File, bitmap: ImageBitmap, next: TileMapGrid, options: ImportOptions, tileCount: number) {
    const png = file.type === 'image/png' ? file : new File([file], file.name, { type: 'image/png' })
    const atlasColumns = layout ? { previous: layout.columns, next: Math.floor(bitmap.width / next.tileWidth) } : undefined
    const from = { rule: autoRule, fill: relation?.fill }
    const empty = layers.every(layer => layer.cells.every(cell => cell < 0))
    const nextLayers = layers.map((layer, index) => {
      if (!options.rule || layer.raw) return { ...layer, cells: resizeTileMapCells(layer.cells, grid, next, tileCount, atlasColumns) }
      if (options.relation && empty && index === 0) return { ...layer, cells: Array<number>(layer.cells.length).fill(options.relation.fill) }
      return { ...layer, cells: convertRuleCells(layer.cells, grid.columns, from, { rule: options.rule, fill: options.relation?.fill }) }
    })
    setAtlas({ file: png, bitmap, url: URL.createObjectURL(png) })
    tileSets.reset()
    ops.setSyncRegions([])
    setAutoRule(options.rule)
    if (options.rule) setChoice(options.rule)
    setRelation(options.relation)
    setVariations(options.variations ?? {})
    setGrid(next)
    resetLayers(nextLayers, activeLayer.id)
    resetTileSelection()
    setAction('paint')
    setAnchor(undefined)
  }

  async function importAtlas(file: File, options: ImportOptions = {}) {
    const request = ++requestId.current
    setLoading(true)
    try {
      const spaced = options.spacing && Object.values(options.spacing).some(value => value > 0)
      const source = spaced && options.spacing ? await packSpacedAtlas(file, grid, options.spacing, options.rule) : file
      const bitmap = await readTileAtlas(source)
      if (request !== requestId.current) {
        bitmap.close()
        return false
      }
      const next = fittedGrid(bitmap, options)
      const dimensions = getAtlasGrid(bitmap, next)
      const shapeError = iso ? isoTileError(next) : null
      if (!dimensions || !validTileMapGrid(next) || shapeError) {
        bitmap.close()
        void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
        return false
      }
      if (!await confirmAtlasSwap() || request !== requestId.current) {
        bitmap.close()
        return false
      }
      adoptAtlas(source, bitmap, next, options, dimensions.columns * dimensions.rows)
      return true
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  /** Replace the working project with a saved one; resolves true when it was opened. */
  async function openProject(file: Blob): Promise<boolean> {
    const request = ++requestId.current
    setLoading(true)
    try {
      const project = await loadTileMapProject(file)
      if (request !== requestId.current) {
        project.bitmap.close()
        closeTileSources(project.sources)
        return false
      }
      const { doc: loaded } = project
      setAtlas({ file: project.atlas, bitmap: project.bitmap, url: URL.createObjectURL(project.atlas) })
      if (loaded.tileSet) tileSets.adopt(loaded.tileSet.model, project.sources, { tileWidth: loaded.grid.tileWidth, tileHeight: loaded.grid.tileHeight })
      else tileSets.reset()
      ops.setSyncRegions([...(loaded.syncRegions ?? [])])
      setShape(loaded.shape)
      setAutoRule(loaded.autoRule)
      if (loaded.autoRule) setChoice(loaded.autoRule)
      setRelation(loaded.relation)
      setVariations(loaded.variations)
      setGrid(loaded.grid)
      resetLayers(loaded.layers, loaded.activeLayer)
      resetTileSelection(loaded.props)
      setAction('paint')
      setCursor({ x: 0, y: 0 })
      setAnchor(undefined)
      return true
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidProject'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  /** Restore the offered autosave; the offer (and the autosave pause) ends only once it has opened. */
  async function restoreAutosave() {
    const offer = autosave.offer
    if (offer && await openProject(offer.project)) autosave.dismiss()
  }

  function newProject(nextShape: TileMapShape) {
    requestId.current++
    const nextGrid = nextShape === 'isometric' ? DEFAULT_ISO_GRID : DEFAULT_GRID
    setLoading(false)
    setShape(nextShape)
    setGrid(nextGrid)
    setAtlas(undefined)
    flattenTileSet(false)
    setAutoRule(undefined)
    setRelation(undefined)
    setVariations({})
    resetTileSelection()
    setAction('paint')
    setCursor({ x: 0, y: 0 })
    setAnchor(undefined)
    resetLayers([createLayer(text('layerName', { n: 1 }), cellCount(nextGrid))])
  }

  async function convertToIso() {
    if (iso) {
      void message.warning(text('onlyOrthoConvert'))
      return
    }
    const size = grid.tileWidth === grid.tileHeight ? isoSizeFromSquare(grid.tileWidth) : null
    if (!size || !validTileMapGrid({ ...grid, ...size })) {
      void message.warning(text('cannotDeriveIso'))
      return
    }
    if (atlas) {
      try {
        const file = await projectAtlasFile(atlas.file, grid.tileWidth)
        const bitmap = await readTileAtlas(file)
        setAtlas({ file, bitmap, url: URL.createObjectURL(file) })
        flattenTileSet()
      } catch {
        void message.error(text('cannotDeriveIso'))
        return
      }
    }
    setShape('isometric')
    setGrid(current => ({ ...current, ...size }))
    setAnchor(undefined)
  }

  async function buildTexture(file: File) {
    const request = ++requestId.current
    setLoading(true)
    try {
      if (file.size > TILE_MAP_MAX_ATLAS_BYTES) throw new Error('texture')
      if (iso && grid.tileWidth !== grid.tileHeight * 2) {
        void message.warning(text('isoBorderSize'))
        return false
      }
      const side = grid.tileHeight
      const square = await textureAtlas(file, choice, iso ? side : grid.tileWidth, side)
      const sheet = iso ? await projectAtlasFile(square, side) : square
      if (request !== requestId.current) return false
      return await importAtlas(sheet, { rule: choice, tileSize: iso ? { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight } : undefined })
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  async function bordersBuilt(set: BuiltBorderSet) {
    return importAtlas(set.file, {
      rule: set.rule, tileSize: { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight }, relation: set.relation, variations: set.variations,
    })
  }

  function applyRule() {
    if (!atlas) return
    const target = ruleLayout(choice)
    const next = { ...grid, tileWidth: atlas.bitmap.width / target.columns, tileHeight: atlas.bitmap.height / target.rows }
    const shapeError = iso ? isoTileError(next) : null
    if (!validTileMapGrid(next) || shapeError) {
      void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
      return
    }
    const from = { rule: autoRule, fill: relation?.fill }
    resetLayers(layers.map(layer => layer.raw ? layer
      : { ...layer, cells: convertRuleCells(layer.cells, grid.columns, from, { rule: choice }) }), activeLayer.id)
    if (next.tileWidth !== grid.tileWidth || next.tileHeight !== grid.tileHeight) flattenTileSet()
    setGrid(next)
    setAutoRule(choice)
    setRelation(undefined)
    resetTileSelection()
    setAction('paint')
  }

  function manualMode() {
    setAutoRule(undefined)
    setRelation(undefined)
    setAction('paint')
  }

  function addLayer() {
    if (layers.length >= TILE_MAP_MAX_LAYERS) return
    const layer = createLayer(text('layerName', { n: layers.length + 1 }), cellCount(grid))
    dispatch({ type: 'apply', update: current => [...current, layer] })
    setActiveId(layer.id)
  }

  function deleteLayer(target: string) {
    if (layers.length <= 1) return
    const index = layers.findIndex(layer => layer.id === target)
    const remaining = layers.filter(layer => layer.id !== target)
    dispatch({ type: 'apply', update: current => current.length > 1 ? current.filter(layer => layer.id !== target) : current })
    if (target === activeLayer.id) setActiveId(remaining[Math.max(0, index - 1)].id)
  }

  function pickTile(index: number, extend: boolean) {
    if (ops.proxyFor !== undefined) {
      ops.pickProxyTarget(index)
      return
    }
    if (picking) {
      setVariations(current => addVariation(current, selectedTile, index))
      return
    }
    if (extend) {
      setRangeEnd(index)
      return
    }
    setSelectedTile(index)
    setRangeEnd(undefined)
    setActivePropId(undefined)
    if (rawPaint) setAction('paint')
  }

  function propNotice(error: PropRangeError) {
    return text(error, { max: error === 'propLimit' ? TILE_MAP_MAX_PROPS : TILE_PROP_MAX_SIDE })
  }

  function groupProp() {
    if (!range) return
    // The project loader rejects larger or extra props, so refuse them here rather than at the next load.
    const error = propRangeError(range, props.length)
    if (error) {
      void message.warning(propNotice(error))
      return
    }
    const prop = createProp(text('propName', { n: props.length + 1 }), range)
    setProps(current => [...current, prop])
    setActivePropId(prop.id)
    setRangeEnd(undefined)
    setAction('paint')
    setTool('brush')
  }

  async function saveProject() {
    if (!atlas) return
    try {
      download(await saveTileMapProject(doc, atlas.file), 'tile-map.json')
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

  const paletteAtlas: PaletteAtlas | undefined = atlas && layout ? {
    url: atlas.url, width: atlas.bitmap.width, height: atlas.bitmap.height, columns: layout.columns, rows: layout.rows,
    tileWidth: grid.tileWidth, tileHeight: grid.tileHeight,
  } : undefined
  // Every exporter receives the atlas baked from the tile definitions; exports wait while a bake is running.
  const exportInput: TileExportInput | undefined = atlas && layout
    ? { atlas: atlas.file, layout, grid, shape, layers, variations, rule: autoRule, relation } : undefined
  const busy = loading || !atlas
  const atlasSource = atlas ? { id: ATLAS_SOURCE_ID, name: atlas.file.name, width: atlas.bitmap.width, height: atlas.bitmap.height } : undefined
  const facePiece = range?.columns === 3 && range.rows === 3 ? range.tiles : undefined
  const importBlocked = iso ? modelText('isoImport') : rawPaint ? undefined : modelText('importManual')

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
        if (await importAtlas(file, { tileSize: { tileWidth, tileHeight } })) setAdjust(false)
      }} /></div>
      <div hidden={adjust}>
      <Typography.Paragraph type="secondary">{t('tileMapIntro')}</Typography.Paragraph>
      <TileAutosaveOffer offer={autosave.offer} failed={autosave.failed} confirmRestore={!!atlas}
        onRestore={() => void restoreAutosave()} onDiscard={() => void autosave.discard()} />
      <TileProjectBar iso={iso} loading={loading} canSave={!busy} onNew={newProject} onConvertIso={() => void convertToIso()}
        onOpen={file => void openProject(file)} onSave={() => void saveProject()} />
      <div style={{ marginBottom: 16 }}>
        <TileExportButtons input={exportInput} disabled={loading || tileSets.baking} onDownload={download} onPng={exportPng} />
      </div>
      <Flex wrap="wrap" gap={20} align="start">
        <Flex vertical gap={12} role="region" aria-label={text('propsPanel')} style={{ flex: '1 1 280px', minWidth: 0, maxWidth: 380 }}>
          <StashDropZone
            onStashDrop={file => importAtlas(file, { spacing })}
            maxSizeMB={TILE_MAP_MAX_ATLAS_BYTES / (1024 * 1024)}
            onSizeError={() => void message.error(t('tileMapInvalidAtlas'))}
          >
            <Upload.Dragger accept=".png,image/png" disabled={loading} showUploadList={false}
              beforeUpload={(file) => { void importAtlas(file, { spacing }); return false }}>
              <PictureOutlined aria-hidden />
              <div>{t('tileMapUploadAtlas')}</div>
            </Upload.Dragger>
          </StashDropZone>
          <TileGridFields grid={grid} iso={iso} ruleLocked={!!autoRule} loading={loading} spacing={spacing}
            onResize={resizeGrid} onSpacing={setSpacing} />
          <TileAutotilePanel choice={choice} autoRule={autoRule} relation={relation} tileWidth={grid.tileWidth} tileHeight={grid.tileHeight}
            hasAtlas={!!atlas} atlasUrl={atlas?.url} atlasFile={atlas?.file} loading={loading} onChoice={setChoice}
            onImportRuleAtlas={file => void importAtlas(file, { rule: choice, spacing })} onApplyRule={applyRule} onManual={manualMode}
            onBuildTexture={file => void buildTexture(file)} onDownload={download}
            onGenerateTexture={() => openGenerator({ title: ruleNames[choice],
              initialPrompt: 'Create one seamless, top-down pixel-art ' + (choice === 'wall16' ? 'stone wall' : 'ground') + ' material texture. Fill the entire image edge to edge, with no borders, objects, text or grid.',
              onUseImage: buildTexture })} />
          <TileBorderBuilder grid={grid} shape={shape} selectedTile={selectedTile} disabled={loading} onBuilt={bordersBuilt}
            atlas={atlas && layout ? { bitmap: atlas.bitmap, columns: layout.columns } : undefined} />
          {paletteAtlas && <>
            <Typography.Text strong>{t('tileMapPalette')}</Typography.Text>
            {autoRule && <Typography.Text type="secondary">{text('autotilePalette')}</Typography.Text>}
            <TilePalette atlas={paletteAtlas} selectedTile={selectedTile} pressed={rawPaint && action === 'paint' && !activeProp}
              picking={picking || ops.proxyFor !== undefined} variationBases={new Set(Object.keys(variations).map(Number))} onPick={pickTile}
              range={range ? new Set(range.tiles) : undefined} proxies={new Set(Object.keys(tileSets.state?.model.proxies ?? {}).map(Number))} />
            <TileVariationsPanel atlas={paletteAtlas} base={selectedTile} variations={variations} picking={picking} disabled={loading}
              onPicking={setPicking} onRemove={tile => setVariations(current => removeVariation(current, selectedTile, tile))} />
            <TilePropsPanel atlas={paletteAtlas} props={props} activeId={activeProp?.id} manual={rawPaint} disabled={loading}
              canGroup={!!range && rangeEnd !== selectedTile && !propError} notice={propError ? propNotice(propError) : undefined}
              onGroup={groupProp}
              onSelect={target => { setActivePropId(target); setAction('paint'); setTool('brush') }}
              onDelete={target => setProps(current => current.filter(prop => prop.id !== target))} />
          </>}
          <TileModelTools tileSets={tileSets} ops={ops} grid={grid} layers={layers} activeLayer={activeLayer} selectedTile={selectedTile}
            palette={paletteAtlas} atlasSource={atlasSource} facePiece={facePiece} cursor={cursor} importBlocked={importBlocked}
            disabled={loading} onDownload={download}
            onUseAtlas={(file, tileWidth, tileHeight) => void importAtlas(file, { tileSize: { tileWidth, tileHeight } })} />
          <TileLayersPanel layers={layers} activeId={activeLayer.id} disabled={loading} onSelect={setActiveId} onAdd={addLayer} onAddDecor={ops.addDecorLayer}
            onRename={(target, name) => dispatch({ type: 'apply', update: current => withLayer(current, target, { name }) })}
            onToggle={target => dispatch({ type: 'apply', update: current => withLayer(current, target, { visible: !current.find(layer => layer.id === target)?.visible }) })}
            onDelete={deleteLayer} onMove={(target, delta) => dispatch({ type: 'apply', update: current => moveLayer(current, target, delta) })} />
        </Flex>
        <Flex vertical gap={8} role="region" aria-label={text('mapPanel')} style={{ flex: '3 1 340px', minWidth: 0 }}>
          <TileToolbar disabled={busy} action={action} tool={tool} brushSize={prefs.brushSize} showGrid={prefs.showGrid}
            canBorder={!!relation && !activeLayer.raw} canUndo={history.past.length > 0} canRedo={history.future.length > 0}
            onAction={value => { setAction(value); setPicking(false) }} onTool={value => { setTool(value); setAnchor(undefined) }}
            onBrushSize={brushSize => updatePrefs({ brushSize })} onShowGrid={showGrid => updatePrefs({ showGrid })}
            onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })} onFillBorder={strokes.fillBorder} />
          {!activeLayer.visible && <Typography.Text type="warning">{text('hiddenLayer')}</Typography.Text>}
          <TileMapCanvas canvasRef={preview} label={t('tileMapCanvas')} describedBy={`${id}-controls`} grid={grid} shape={shape}
            layers={layers} variations={variations} atlas={atlas?.bitmap} cursor={cursor} anchor={anchor} tool={tool}
            brushSize={prefs.brushSize} stamp={action === 'paint' ? activeProp : undefined} showGrid={prefs.showGrid} interactive={!!atlas && !loading}
            onCursor={setCursor} onStrokeStart={strokes.strokeStart} onStrokeMove={strokes.strokeMove} onStrokeEnd={strokes.strokeEnd}
            onActivate={strokes.activate} onEscape={() => setAnchor(undefined)} />
          <Typography.Text type="secondary" id={`${id}-controls`}>
            {t('tileMapKeyboardHint')}{tool === 'rect' ? ' ' + text('rectangleHint') : ''}
          </Typography.Text>
        </Flex>
      </Flex>
      </div>
    </Card>
  )
}
