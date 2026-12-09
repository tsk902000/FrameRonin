import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { App, Button, Card, Flex, Typography, Upload } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import type { AutoRule } from '../lib/autotiles'
import { addVariation, createLayer, prunedWeights, removeVariation, setVariationWeight, TILE_MAP_MAX_LAYERS, type TileLayer } from '../lib/tileLayers'
import { TILE_MAP_MAX_ATLAS_BYTES, getAtlasGrid, saveTileMapProject, type AtlasSpacing } from '../lib/tileMapProject'
import { readTilePreferences, writeTilePreferences, type TilePreferences } from '../lib/tileAutosave'
import {
  createProp, paletteRange, propAnchorOffset, propRangeError, TILE_MAP_MAX_PROPS, TILE_PROP_MAX_SIDE, type PropRangeError,
} from '../lib/tileProps'
import { terrainIndex } from '../lib/tileTerrain'
import { themeTileProps, type ThemePlan } from '../lib/tileThemeAtlas'
import { collisionOf, terrainNames, type TileCollisionSettings } from '../lib/tileCollision'
import type { TileExportInput } from '../lib/tileExport/shared'
import TileMapEditorAdjust from './TileMapEditorAdjust'
import StashDropZone from './StashDropZone'
import TileAutotilePanel from './tileMap/TileAutotilePanel'
import TileBorderBuilder from './tileMap/TileBorderBuilder'
import TileCollisionPanel from './tileMap/TileCollisionPanel'
import TileCustomExports from './tileMap/TileCustomExports'
import TileExportButtons from './tileMap/TileExportButtons'
import TileGridFields from './tileMap/TileGridFields'
import TileLayersPanel from './tileMap/TileLayersPanel'
import TileMapCanvas, { type TileTool } from './tileMap/TileMapCanvas'
import TilePalette, { type PaletteAtlas } from './tileMap/TilePalette'
import TileProjectBar, { TileAutosaveOffer } from './tileMap/TileProjectBar'
import TilePropsPanel from './tileMap/TilePropsPanel'
import TileRelationsPanel from './tileMap/TileRelationsPanel'
import TileThemeAtlas, { type ThemeSheet } from './tileMap/TileThemeAtlas'
import TileToolbar, { type BrushAction } from './tileMap/TileToolbar'
import TileVariationsPanel from './tileMap/TileVariationsPanel'
import { emptyTileDoc, savedDocument } from './tileMap/tileDoc'
import { initialTileHistory, moveLayer, tileHistoryReducer, withLayer } from './tileMap/tileHistory'
import { useRuleNames, useTileText } from './tileMap/tileMapText'
import TileModelTools from './tileMap/TileModelTools'
import { useTileModelText } from './tileMap/tileModelText'
import { useTileAutosave } from './tileMap/useTileAutosave'
import { ATLAS_SOURCE_ID, useTileModelOps } from './tileMap/useTileModelOps'
import { DEFAULT_GRID, useTileProject } from './tileMap/useTileProject'
import { useTileSelection } from './tileMap/useTileSelection'
import { useReleaseUnusedImages, useTileSet } from './tileMap/useTileSet'
import { useTileShortcuts } from './tileMap/useTileShortcuts'
import { useTileStrokes } from './tileMap/useTileStrokes'
import { useTileCollisions } from './tileMap/useTileCollisions'

const NO_SPACING: AtlasSpacing = { marginX: 0, marginY: 0, gapX: 0, gapY: 0 }

interface TileMapEditorProps {
  onBack: () => void
  initialMode?: 'adjust'
  initialRule?: AutoRule
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** RoninTile document title while the editor is open (set after the app's own title update), restored on exit. */
function usePageTitle(title: string, restore: string) {
  useEffect(() => {
    queueMicrotask(() => { document.title = title })
    return () => { document.title = restore }
  }, [title, restore])
}

function withoutProp(layer: TileLayer, prop: string): TileLayer {
  const placements = layer.placements?.filter(placement => placement.prop !== prop) ?? []
  const base: TileLayer = { id: layer.id, name: layer.name, visible: layer.visible, cells: layer.cells, ...(layer.raw ? { raw: true } : {}) }
  return placements.length ? { ...base, placements } : base
}

export default function TileMapEditor({ onBack, initialMode, initialRule = 'terrain16' }: TileMapEditorProps) {
  const { t, lang } = useLanguage()
  const text = useTileText()
  const modelText = useTileModelText()
  const ruleNames = useRuleNames()
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [adjust, setAdjust] = useState(initialMode === 'adjust')
  const [history, dispatch] = useReducer(tileHistoryReducer, null, () => initialTileHistory(emptyTileDoc('orthogonal', DEFAULT_GRID,
    [createLayer(text('layerName', { n: 1 }), DEFAULT_GRID.columns * DEFAULT_GRID.rows)])))
  useReleaseUnusedImages(history)
  const doc = history.present
  const { shape, grid, layers, autoRule, props } = doc
  const [activeId, setActiveId] = useState(() => history.present.layers[0].id)
  const activeLayerId = layers.some(layer => layer.id === activeId) ? activeId : layers[0].id
  const activeLayer = layers.find(layer => layer.id === activeLayerId) ?? layers[0]
  const [choice, setChoice] = useState<AutoRule>(initialRule)
  const [selectedTile, setSelectedTile] = useState(0)
  const [rangeEnd, setRangeEnd] = useState<number>()
  const [activePropId, setActivePropId] = useState<string>()
  const [propAnchor, setPropAnchor] = useState<number>()
  const [propBackground, setPropBackground] = useState(-1)
  const [picking, setPicking] = useState(false)
  const [action, setAction] = useState<BrushAction>('paint')
  const [tool, setTool] = useState<TileTool>('brush')
  const [prefs, setPrefs] = useState<TilePreferences>(readTilePreferences)
  const [spacing, setSpacing] = useState<AtlasSpacing>(NO_SPACING)
  const [showCollision, setShowCollision] = useState(false)
  const preview = useRef<HTMLCanvasElement>(null)
  const iso = shape === 'isometric'
  // Decoration (raw) layers take palette tiles directly, even on a whole-atlas rule map.
  const rawPaint = !autoRule || !!activeLayer.raw
  usePageTitle(text('pageTitle'), t('pageTitle'))
  const tileSets = useTileSet({ doc, dispatch, onBakeFailed: () => void message.error(modelText('bakeFailed')) })
  const atlas = tileSets.atlas
  const layout = atlas ? getAtlasGrid(atlas.bitmap, grid) : null
  const ops = useTileModelOps({
    tileSets, doc, activeLayer, dispatch, onActivateLayer: setActiveId, onSelectTile: selectTile,
    solid: (layer, cell) => cell >= 0 && (!!layer.raw || !terrainIndex(doc.relations).get(cell)?.fill),
  })
  const project = useTileProject({
    doc, dispatch, tileSets, layout, choice, onChoice: setChoice, onAtlasChanged: resetTileSelection, onDocumentReset: resetMap,
  })
  const loading = project.loading
  const activeProp = rawPaint ? props.find(prop => prop.id === activePropId) : undefined
  const atlasFile = doc.tileSet ? atlas?.file : doc.base
  const saved = useMemo(() => savedDocument(doc, activeLayerId), [doc, activeLayerId])
  const autosave = useTileAutosave(saved, atlasFile)
  const strokes = useTileStrokes({
    grid, ready: !!layout && !loading, action, tool, doc, selectedTile, brushSize: prefs.brushSize, activeProp, propAnchor, activeLayer, dispatch,
  })
  const { cursor, setCursor, anchor, setAnchor } = strokes
  const range = layout && rangeEnd !== undefined ? paletteRange(selectedTile, rangeEnd, layout.columns) : undefined
  const importBlocked = iso ? modelText('isoImport') : rawPaint ? undefined : modelText('importManual')
  const selection = useTileSelection({
    doc, activeLayer, dispatch, tileSets, ops, atlas: atlas?.bitmap, palette: layout ?? undefined, selectedTile, rangeEnd, cursor,
    importBlocked, onSelectTile: selectTile,
  })
  const groupRange = range ?? { columns: 1, rows: 1, tiles: [selectedTile] }
  const propError = propRangeError(groupRange, props.length, propBackground)
  const selecting = tool === 'select'

  useTileShortcuts(!adjust, {
    undo: () => dispatch({ type: 'undo' }), redo: () => dispatch({ type: 'redo' }),
    copy: raw => void selection.copy(raw), paste: () => void selection.paste(), clear: () => selecting && selection.clear(),
  })

  function selectTile(tile: number) {
    setSelectedTile(tile)
    setRangeEnd(undefined)
  }

  /** Selection state that refers to atlas indices; cleared whenever the atlas or its tile size changes. */
  function resetTileSelection(select?: number) {
    setSelectedTile(select ?? 0)
    setRangeEnd(undefined)
    setActivePropId(undefined)
    setPropAnchor(undefined)
    setPropBackground(-1)
    setPicking(false)
    ops.setPicking(undefined)
    setAction('paint')
  }

  /** A whole new document (open, new, restore): pick its active layer and reset the cursor and selections. */
  function resetMap(next: readonly TileLayer[], active?: string) {
    setActiveId(active && next.some(layer => layer.id === active) ? active : next[0].id)
    setCursor({ x: 0, y: 0 })
    setAnchor(undefined)
    selection.escape()
  }

  function updatePrefs(patch: Partial<TilePreferences>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    writeTilePreferences(next)
  }

  function addLayer() {
    if (layers.length >= TILE_MAP_MAX_LAYERS) return
    const layer = createLayer(text('layerName', { n: layers.length + 1 }), grid.columns * grid.rows)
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

  /** A palette click: pick a link/proxy target, add a variation, extend the range, or select (a prop tile stamps its prop). */
  function pickTile(index: number, extend: boolean, single = false) {
    selection.setFocus('tileset')
    if (ops.picking) {
      ops.pickTarget(index)
      return
    }
    if (picking) {
      dispatch({ type: 'edit', update: current => ({ ...current, variations: addVariation(current.variations, selectedTile, index) }) })
      return
    }
    if (extend) {
      setRangeEnd(index)
      return
    }
    selectTile(index)
    const owner = single || !rawPaint ? undefined : props.find(prop => prop.tiles.includes(index))
    setActivePropId(owner?.id)
    setPropAnchor(owner ? index : undefined)
    if (rawPaint) setAction('paint')
    if (owner) setTool('brush')
  }

  function propNotice(error: PropRangeError) {
    if (error === 'propNeedsBackground') return text('propNeedsBackground')
    return text(error, { max: error === 'propLimit' ? TILE_MAP_MAX_PROPS : TILE_PROP_MAX_SIDE })
  }

  function groupProp() {
    // The project loader rejects larger or extra props, so refuse them here rather than at the next load.
    if (propError) {
      void message.warning(propNotice(propError))
      return
    }
    const prop = createProp(text('propName', { n: props.length + 1 }), groupRange, propBackground)
    dispatch({ type: 'edit', update: current => ({ ...current, props: [...current.props, prop] }) })
    setActivePropId(prop.id)
    setPropAnchor(undefined)
    setRangeEnd(undefined)
    setAction('paint')
    setTool('brush')
  }

  function deleteProp(target: string) {
    dispatch({ type: 'edit', update: current => ({
      ...current,
      props: current.props.filter(prop => prop.id !== target),
      layers: current.layers.map(layer => layer.placements?.some(placement => placement.prop === target) ? withoutProp(layer, target) : layer),
    }) })
    if (target === activePropId) setActivePropId(undefined)
  }

  function setWeight(tile: number, weight: number) {
    const next = setVariationWeight(doc.variations, doc.variationWeights, selectedTile, tile, weight)
    if (!next) {
      void message.warning(text('weightRefused'))
      return
    }
    dispatch({ type: 'edit', update: current => ({ ...current, variationWeights: next }) })
  }

  function removeVariant(tile: number) {
    dispatch({ type: 'edit', update: current => {
      const variations = removeVariation(current.variations, selectedTile, tile)
      return { ...current, variations, variationWeights: prunedWeights(variations, current.variationWeights) }
    } })
  }

  async function saveProject() {
    if (!atlasFile) return
    try {
      download(await saveTileMapProject(saved, atlasFile), 'tile-map.json')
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

  /** Terrain sets and props of a themed atlas sheet, added in one undo step; resolves how many sets were added. */
  async function addThemeSheet({ file, plan, columns }: ThemeSheet): Promise<number> {
    const sets = plan.sets.map(set => ({ relation: { ...set.relation, fill: 0, full: 0, edge: 25, style: 'straight' as const, outline: false }, local: set.local }))
    const added = await project.addTerrainSheet(file, sets, plan.tiles, columns,
      (current, first) => ({ ...current, props: [...current.props, ...themeTileProps(plan, first)].slice(0, TILE_MAP_MAX_PROPS) }))
    return added?.length ?? 0
  }

  function themeRefusal(plan: ThemePlan, columns: number): string | undefined {
    if (props.length + plan.props.length > TILE_MAP_MAX_PROPS) return propNotice('propLimit')
    return project.terrainSheetRefusal(plan.sets.length, plan.tiles, columns)
  }

  /** Restore the offered autosave; the offer (and the autosave pause) ends only once it has opened. */
  async function restoreAutosave() {
    const offer = autosave.offer
    if (offer && await project.openProject(offer.project)) autosave.dismiss()
  }

  const paletteAtlas: PaletteAtlas | undefined = atlas && layout ? {
    url: atlas.url, width: atlas.bitmap.width, height: atlas.bitmap.height, columns: layout.columns, rows: layout.rows,
    tileWidth: grid.tileWidth, tileHeight: grid.tileHeight,
  } : undefined
  // Every exporter receives the atlas baked from the tile definitions; exports wait while a bake is running.
  const exportInput: TileExportInput | undefined = atlas && layout ? {
    atlas: atlas.file, layout, grid, shape, layers, variations: doc.variations, variationWeights: doc.variationWeights,
    rule: autoRule, relations: doc.relations, proxies: doc.terrainProxies, props, collision: doc.collision,
  } : undefined
  const collisionSettings = collisionOf(doc.collision, autoRule)
  const { solids, blockingKinds } = useTileCollisions(doc, layout)
  const setCollision = (collision: TileCollisionSettings) => dispatch({ type: 'edit', update: current => ({ ...current, collision }) })
  const busy = loading || !atlas
  const atlasSource = atlas ? { id: ATLAS_SOURCE_ID, name: atlas.file.name, width: atlas.bitmap.width, height: atlas.bitmap.height } : undefined
  // A 3 × 3 palette selection, or a selected 3 × 3 prop (such as a themed atlas's cliff or wall face), is the face piece.
  const facePiece = range?.columns === 3 && range.rows === 3 ? range.tiles
    : activeProp?.columns === 3 && activeProp.rows === 3 ? activeProp.tiles : undefined
  const selectedRelation = terrainIndex(doc.relations, doc.terrainProxies).get(selectedTile)?.relation
  const stamp = action === 'paint' && activeProp
    ? { columns: activeProp.columns, rows: activeProp.rows, ...propAnchorOffset(activeProp, propAnchor) } : undefined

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
      <div hidden={!adjust}><TileMapEditorAdjust onPaint={async (file, tileWidth, tileHeight, rule) => {
        if (await project.importAtlas(file, { tileSize: { tileWidth, tileHeight }, rule })) setAdjust(false)
      }} /></div>
      <div hidden={adjust}>
      <Typography.Paragraph type="secondary">{t('tileMapIntro')}</Typography.Paragraph>
      <TileAutosaveOffer offer={autosave.offer} failed={autosave.failed} confirmRestore={!!atlas}
        onRestore={() => void restoreAutosave()} onDiscard={() => void autosave.discard()} />
      <TileProjectBar iso={iso} loading={loading} canSave={!busy} onNew={project.newProject} onConvertIso={() => void project.convertToIso()}
        onOpen={file => void project.openProject(file)} onSave={() => void saveProject()} />
      <Flex vertical gap={8} style={{ marginBottom: 16 }}>
        <TileExportButtons input={exportInput} disabled={loading || tileSets.baking} onDownload={download} onPng={exportPng} />
        <TileCustomExports input={exportInput} disabled={loading || tileSets.baking} onDownload={download} />
      </Flex>
      <Flex wrap="wrap" gap={20} align="start">
        <Flex vertical gap={12} role="region" aria-label={text('propsPanel')} style={{ flex: '1 1 280px', minWidth: 0, maxWidth: 420 }}>
          <StashDropZone
            onStashDrop={file => project.importAtlas(file, { spacing })}
            maxSizeMB={TILE_MAP_MAX_ATLAS_BYTES / (1024 * 1024)}
            onSizeError={() => void message.error(t('tileMapInvalidAtlas'))}
          >
            <Upload.Dragger accept=".png,image/png" disabled={loading} showUploadList={false}
              beforeUpload={(file) => { void project.importAtlas(file, { spacing }); return false }}>
              <PictureOutlined aria-hidden />
              <div>{t('tileMapUploadAtlas')}</div>
            </Upload.Dragger>
          </StashDropZone>
          <TileGridFields grid={grid} iso={iso} ruleLocked={!!autoRule} loading={loading} spacing={spacing} onSpacing={setSpacing}
            onResize={next => {
              project.resizeGrid(next)
              selection.escape()
              setAnchor(undefined)
              setCursor(({ x, y }) => ({ x: Math.min(x, next.columns - 1), y: Math.min(y, next.rows - 1) }))
            }} />
          <TileAutotilePanel choice={choice} autoRule={autoRule} tileWidth={grid.tileWidth} tileHeight={grid.tileHeight}
            hasAtlas={!!atlas} atlasUrl={atlas?.url} atlasFile={atlas?.file} loading={loading} onChoice={setChoice}
            onImportRuleAtlas={file => void project.importAtlas(file, { rule: choice, spacing })} onApplyRule={project.applyRule}
            onManual={project.manualMode} onBuildTexture={file => void project.buildTexture(file)} onDownload={download}
            onGenerateTexture={() => openGenerator({ title: ruleNames[choice],
              initialPrompt: 'Create one seamless, top-down pixel-art ' + (choice === 'wall16' ? 'stone wall' : 'ground') + ' material texture. Fill the entire image edge to edge, with no borders, objects, text or grid.',
              onUseImage: project.buildTexture })} />
          <TileBorderBuilder grid={grid} shape={shape} selectedTile={selectedTile} disabled={loading} onBuilt={project.addBorderSet}
            atlas={atlas && layout ? { bitmap: atlas.bitmap, columns: layout.columns } : undefined} />
          <TileThemeAtlas grid={grid} shape={shape} disabled={loading} onDownload={download} onSheet={addThemeSheet} refusal={themeRefusal} />
          <TileRelationsPanel relations={doc.relations} atlas={paletteAtlas} disabled={loading}
            onPaint={tile => pickTile(tile, false, true)} onRemove={project.removeRelation} />
          {paletteAtlas && <>
            <Typography.Text strong>{t('tileMapPalette')}</Typography.Text>
            {autoRule && <Typography.Text type="secondary">{text('autotilePalette')}</Typography.Text>}
            <TilePalette atlas={paletteAtlas} selectedTile={selectedTile} pressed={rawPaint && action === 'paint' && !activeProp}
              picking={picking || ops.picking !== undefined} variationBases={new Set(Object.keys(doc.variations).map(Number))}
              onPick={pickTile} range={range ? new Set(range.tiles) : undefined}
              proxies={new Set(Object.keys(doc.tileSet?.model.proxies ?? {}).map(Number))} />
            <TileVariationsPanel atlas={paletteAtlas} base={selectedTile} variations={doc.variations} weights={doc.variationWeights}
              picking={picking} disabled={loading} onPicking={setPicking} onRemove={removeVariant} onWeight={setWeight} />
            <TileCollisionPanel terrains={terrainNames(autoRule, doc.relations)} settings={collisionSettings} selectedTile={selectedTile}
              blockingKinds={blockingKinds} show={showCollision} disabled={loading} onChange={setCollision} onShow={setShowCollision} />
            <TilePropsPanel atlas={paletteAtlas} props={props} activeId={activeProp?.id} manual={rawPaint} disabled={loading}
              canGroup={!propError} notice={propError && (range || propBackground >= 0) ? propNotice(propError) : undefined}
              background={propBackground} onBackground={setPropBackground} onGroup={groupProp} onDelete={deleteProp}
              onSelect={target => { setActivePropId(target); setPropAnchor(undefined); setAction('paint'); setTool('brush') }} />
          </>}
          <TileModelTools tileSets={tileSets} ops={ops} grid={grid} layers={layers} activeLayer={activeLayer} selectedTile={selectedTile}
            palette={paletteAtlas} atlasSource={atlasSource} facePiece={facePiece} tileProps={props} cursor={cursor} importBlocked={importBlocked}
            proxyTarget={doc.terrainProxies[selectedTile]} disabled={loading} onDownload={download}
            onUseAtlas={(file, tileWidth, tileHeight) => void project.importAtlas(file, { tileSize: { tileWidth, tileHeight } })} />
          <TileLayersPanel layers={layers} activeId={activeLayer.id} disabled={loading} onSelect={setActiveId} onAdd={addLayer} onAddDecor={ops.addDecorLayer}
            onRename={(target, name) => dispatch({ type: 'apply', update: current => withLayer(current, target, { name }) })}
            onToggle={target => dispatch({ type: 'apply', update: current => withLayer(current, target, { visible: !current.find(layer => layer.id === target)?.visible }) })}
            onDelete={deleteLayer} onMove={(target, delta) => dispatch({ type: 'apply', update: current => moveLayer(current, target, delta) })} />
        </Flex>
        <Flex vertical gap={8} role="region" aria-label={text('mapPanel')} style={{ flex: '3 1 340px', minWidth: 0 }}>
          <TileToolbar disabled={busy} action={action} tool={tool} brushSize={prefs.brushSize} showGrid={prefs.showGrid}
            canBorder={!!selectedRelation && !activeLayer.raw} canUndo={history.past.length > 0} canRedo={history.future.length > 0}
            canCopy={selection.focus === 'tileset' || !!selection.selection} canPaste={!!selection.clip} canClear={!!selection.selection}
            onAction={value => { setAction(value); setPicking(false); if (selecting) setTool('brush') }}
            onTool={value => { setTool(value); setAnchor(undefined); selection.escape() }}
            onBrushSize={brushSize => updatePrefs({ brushSize })} onShowGrid={showGrid => updatePrefs({ showGrid })}
            onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })} onFillBorder={strokes.fillBorder}
            onCopy={raw => void selection.copy(raw)} onPaste={() => void selection.paste()} onClear={selection.clear} />
          {!activeLayer.visible && <Typography.Text type="warning">{text('hiddenLayer')}</Typography.Text>}
          <TileMapCanvas canvasRef={preview} label={t('tileMapCanvas')} describedBy={`${id}-controls`} grid={grid} shape={shape}
            layers={layers} variations={doc.variations} variationWeights={doc.variationWeights} tileProps={props} atlas={atlas?.bitmap} cursor={cursor}
            anchor={selecting ? selection.anchor : anchor} tool={tool} brushSize={prefs.brushSize} stamp={stamp}
            selection={selection.selection} moveOffset={selection.moveOffset} showGrid={prefs.showGrid} interactive={!!atlas && !loading}
            solids={showCollision ? solids : undefined}
            active={!adjust} onCursor={setCursor}
            onStrokeStart={selecting ? selection.strokeStart : cell => { selection.setFocus('map'); strokes.strokeStart(cell) }}
            onStrokeMove={selecting ? selection.strokeMove : strokes.strokeMove}
            onStrokeEnd={selecting ? selection.strokeEnd : strokes.strokeEnd}
            onActivate={selecting ? selection.activate : strokes.activate}
            onEscape={() => { setAnchor(undefined); selection.escape() }} />
          <Typography.Text type="secondary" id={`${id}-controls`}>
            {t('tileMapKeyboardHint')}{tool === 'rect' ? ' ' + text('rectangleHint') : ''}{selecting ? ' ' + text('selectHint') : ''}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text('clipboardTarget', { target: text(selection.focus === 'map' ? 'focusMap' : 'focusTileset') })}
          </Typography.Text>
        </Flex>
      </Flex>
      </div>
    </Card>
  )
}
