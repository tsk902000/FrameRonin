import { useEffect, useRef, useState, type Dispatch } from 'react'
import { App } from 'antd'
import { useLanguage } from '../../i18n/context'
import { retile, ruleLayout, textureAtlas, type AutoRule } from '../../lib/autotiles'
import type { BorderRelation, BuiltBorderSet } from '../../lib/tileBorders'
import { maxTileCount, TILE_MAP_MAX_SOURCES, usedTileCount } from '../../lib/tileDefinitions'
import { isoSizeFromSquare, isoTileError, projectAtlasFile, type TileMapShape } from '../../lib/tileIsometric'
import { convertRuleCells, createLayer, prunedWeights, type TileLayer } from '../../lib/tileLayers'
import {
  TILE_MAP_MAX_ATLAS_BYTES, closeTileSources, getAtlasGrid, loadTileMapProject, packSpacedAtlas, readTileAtlas, resizeTileMapCells,
  validTileMapGrid, type AtlasSpacing, type TileMapGrid,
} from '../../lib/tileMapProject'
import { liveProxies, newRelationId, placeRelation, relationSpan, TILE_MAP_MAX_RELATIONS, type TerrainRelation } from '../../lib/tileTerrain'
import { seamlessTextureFile } from '../../lib/textureSeams'
import { TILE_MAP_MAX_IMAGE_PIXELS } from '../../lib/tileMapLimits'
import { emptyTileDoc, settleTerrain, type TileDoc } from './tileDoc'
import type { TileHistoryAction } from './tileHistory'
import { useTileText } from './tileMapText'
import { useTileModelText } from './tileModelText'
import { tileSetFailureText } from './useTileModelOps'
import type { TileSetController } from './useTileSet'

export const DEFAULT_GRID: TileMapGrid = { tileWidth: 16, tileHeight: 16, columns: 16, rows: 12 }
export const DEFAULT_ISO_GRID: TileMapGrid = { tileWidth: 32, tileHeight: 16, columns: 12, rows: 12 }
const FIT_SIZES = [16, 32, 64, 128, 256]

export interface ImportOptions {
  rule?: AutoRule
  tileSize?: { tileWidth: number; tileHeight: number }
  spacing?: AtlasSpacing
}

export interface TileProjectOptions {
  doc: TileDoc
  dispatch: Dispatch<TileHistoryAction>
  tileSets: TileSetController
  layout: { columns: number; rows: number } | null
  choice: AutoRule
  onChoice: (rule: AutoRule) => void
  /** Clear selections that refer to atlas indices; `select` picks a palette tile afterwards. */
  onAtlasChanged: (select?: number) => void
  /** A whole new document: choose its active layer and reset the cursor. */
  onDocumentReset: (layers: TileLayer[], active?: string) => void
}

const cellCount = (grid: TileMapGrid) => grid.columns * grid.rows

/** A layer without prop placements (props are dropped when the atlas or tile size changes). */
function withoutPlacements(layer: TileLayer, cells: number[]): TileLayer {
  return { id: layer.id, name: layer.name, visible: layer.visible, cells, ...(layer.raw ? { raw: true } : {}) }
}

/** A document after a grid change: layers resized (and retiled); a tile size change flattens the tile set. */
function resizedDoc(current: TileDoc, next: TileMapGrid, tileChanged: boolean, tileCount: number,
  atlasColumns: { previous: number; next: number } | undefined, shownAtlas: File | undefined): TileDoc {
  const keep = { ...current, grid: next }
  const layers = current.layers.map(layer => {
    const cells = resizeTileMapCells(layer.cells, current.grid, next, tileCount, atlasColumns)
    const placements = tileChanged ? undefined : layer.placements?.filter(placement => placement.x < next.columns && placement.y < next.rows)
    const resized: TileLayer = { ...withoutPlacements(layer, cells), ...(placements?.length ? { placements } : {}) }
    if (layer.raw) return resized
    if (current.autoRule) return { ...resized, cells: retile(cells, next.columns, current.autoRule, undefined, current.terrainProxies) }
    return tileChanged ? resized : { ...resized, cells: settleTerrain(keep, cells, placements) }
  })
  const syncRegions = current.syncRegions.filter(region => region.x < next.columns && region.y < next.rows)
  if (!tileChanged) return { ...keep, layers, syncRegions }
  return {
    ...keep, layers, syncRegions: [], base: shownAtlas ?? current.base, tileSet: undefined, relations: [], terrainProxies: {},
    variations: {}, variationWeights: {}, props: [], collision: undefined,
  }
}

/** A generated terrain set inside an appended sheet: its relation settings and where its first tile sits. */
export interface SheetSet {
  relation: BorderRelation
  /** Index of the set's first tile within the sheet. */
  local: number
  /** Variations in sheet tile indices. */
  variations?: Readonly<Record<number, number[]>>
}

/**
 * Add placed relations and their variations; a map with nothing painted starts filled with the first border terrain.
 * The whole-atlas rule is switched off, so proxies of its tiles go, and the relation count stays within the limit.
 */
function withTerrainSets(current: TileDoc, placed: readonly TerrainRelation[], sets: readonly SheetSet[], first: number): TileDoc {
  const relations = [...current.relations, ...placed].slice(0, TILE_MAP_MAX_RELATIONS)
  const variations: Record<number, readonly number[]> = { ...current.variations }
  for (const set of sets) {
    for (const [base, list] of Object.entries(set.variations ?? {})) variations[Number(base) + first] = list.map(tile => tile + first)
  }
  const empty = !current.relations.length && current.layers.every(layer => layer.cells.every(cell => cell < 0))
  const target = current.layers.find(layer => !layer.raw)
  const layers = empty && target && placed.length
    ? current.layers.map(layer => layer === target ? { ...layer, cells: Array<number>(layer.cells.length).fill(placed[0].fill) } : layer)
    : current.layers
  return {
    ...current, autoRule: undefined, relations, terrainProxies: liveProxies(current.terrainProxies, relations), variations,
    variationWeights: prunedWeights(variations, current.variationWeights), layers,
  }
}

/** Project-level edits: atlas import and swap, open/new, isometric conversion, grid size, rules and border sets. */
export function useTileProject(options: TileProjectOptions) {
  const { doc, dispatch, tileSets, layout } = options
  const { t } = useLanguage()
  const text = useTileText()
  const modelText = useTileModelText()
  const { message, modal } = App.useApp()
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)
  const iso = doc.shape === 'isometric'
  useEffect(() => () => { requestId.current++ }, [])

  function fittedGrid(bitmap: ImageBitmap, importOptions: ImportOptions): TileMapGrid {
    const { grid } = doc
    if (importOptions.tileSize) return { ...grid, ...importOptions.tileSize }
    const desired = importOptions.rule && ruleLayout(importOptions.rule)
    if (desired) return { ...grid, tileWidth: bitmap.width / desired.columns, tileHeight: bitmap.height / desired.rows }
    const start = iso ? DEFAULT_ISO_GRID : DEFAULT_GRID
    const canFit = !doc.base && !doc.tileSet && grid.tileWidth === start.tileWidth && grid.tileHeight === start.tileHeight
    if (!canFit || getAtlasGrid(bitmap, grid)) return grid
    return FIT_SIZES.map(size => ({
      ...grid, tileWidth: Math.min(size, bitmap.width), tileHeight: Math.min(iso ? size / 2 : size, bitmap.height),
    })).find(candidate => validTileMapGrid(candidate) && getAtlasGrid(bitmap, candidate) && (!iso || !isoTileError(candidate))) ?? grid
  }

  /** Whether a new atlas would replace work held only by the tile set, terrain sets, sync regions or decoration layers. */
  function atlasSwapLosesWork(): boolean {
    const model = doc.tileSet?.model
    return (!!model && (model.sources.length > 1 || Object.keys(model.proxies).length > 0)) || doc.syncRegions.length > 0
      || doc.relations.length > 0 || doc.layers.some(layer => layer.raw && layer.cells.some(cell => cell >= 0))
  }

  async function confirmAtlasSwap(): Promise<boolean> {
    if (!atlasSwapLosesWork()) return true
    return await modal.confirm({ title: modelText('replaceAtlasTitle'), content: modelText('replaceAtlasBody') })
  }

  /** Replace the atlas in one undo step; rule maps convert their painted cells, other layers keep in-range tiles. */
  function adoptAtlas(file: File, bitmap: ImageBitmap, next: TileMapGrid, importOptions: ImportOptions, tileCount: number) {
    const png = file.type === 'image/png' ? file : new File([file], file.name, { type: 'image/png' })
    const atlasColumns = layout ? { previous: layout.columns, next: Math.floor(bitmap.width / next.tileWidth) } : undefined
    const rule = importOptions.rule
    const layers = doc.layers.map(layer => withoutPlacements(layer, !rule || layer.raw
      ? resizeTileMapCells(layer.cells, doc.grid, next, tileCount, atlasColumns)
      : convertRuleCells(layer.cells, doc.grid.columns, { rule: doc.autoRule }, { rule })))
    tileSets.show(png, bitmap)
    dispatch({ type: 'edit', update: current => ({
      ...current, grid: next, base: png, tileSet: undefined, autoRule: rule, relations: [], terrainProxies: {}, layers,
      variations: {}, variationWeights: {}, props: [], syncRegions: [],
    }) })
    if (rule) options.onChoice(rule)
    options.onAtlasChanged()
  }

  async function importAtlas(file: File, importOptions: ImportOptions = {}): Promise<boolean> {
    const request = ++requestId.current
    setLoading(true)
    try {
      const spaced = importOptions.spacing && Object.values(importOptions.spacing).some(value => value > 0)
      const source = spaced && importOptions.spacing ? await packSpacedAtlas(file, doc.grid, importOptions.spacing, importOptions.rule) : file
      const bitmap = await readTileAtlas(source)
      const next = fittedGrid(bitmap, importOptions)
      const dimensions = getAtlasGrid(bitmap, next)
      const shapeError = iso ? isoTileError(next) : null
      if (request !== requestId.current || !dimensions || !validTileMapGrid(next) || shapeError) {
        bitmap.close()
        if (request === requestId.current) void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
        return false
      }
      if (!await confirmAtlasSwap() || request !== requestId.current) {
        bitmap.close()
        return false
      }
      adoptAtlas(source, bitmap, next, importOptions, dimensions.columns * dimensions.rows)
      return true
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  /** Replace the working project with a saved one (a new history); resolves true when it was opened. */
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
      const loaded = project.doc
      const size = { tileWidth: loaded.grid.tileWidth, tileHeight: loaded.grid.tileHeight }
      const tileSet = loaded.tileSet ? { model: loaded.tileSet.model, sources: project.sources, size } : undefined
      tileSets.show(project.atlas, project.bitmap, tileSet)
      dispatch({ type: 'reset', doc: {
        shape: loaded.shape, grid: loaded.grid, base: project.atlas, tileSet, autoRule: loaded.autoRule, relations: loaded.relations,
        terrainProxies: loaded.terrainProxies, layers: loaded.layers, variations: loaded.variations, variationWeights: loaded.variationWeights,
        props: loaded.props, syncRegions: loaded.syncRegions ?? [], collision: loaded.collision,
      } })
      if (loaded.autoRule) options.onChoice(loaded.autoRule)
      options.onAtlasChanged()
      options.onDocumentReset(loaded.layers, loaded.activeLayer)
      return true
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidProject'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  function newProject(shape: TileMapShape) {
    requestId.current++
    setLoading(false)
    const grid = shape === 'isometric' ? DEFAULT_ISO_GRID : DEFAULT_GRID
    const layers = [createLayer(text('layerName', { n: 1 }), cellCount(grid))]
    dispatch({ type: 'reset', doc: emptyTileDoc(shape, grid, layers) })
    options.onAtlasChanged()
    options.onDocumentReset(layers)
  }

  async function convertToIso() {
    if (iso) {
      void message.warning(text('onlyOrthoConvert'))
      return
    }
    const size = doc.grid.tileWidth === doc.grid.tileHeight ? isoSizeFromSquare(doc.grid.tileWidth) : null
    if (!size || !validTileMapGrid({ ...doc.grid, ...size })) {
      void message.warning(text('cannotDeriveIso'))
      return
    }
    const atlas = tileSets.atlas
    try {
      const file = atlas ? await projectAtlasFile(atlas.file, doc.grid.tileWidth) : undefined
      const bitmap = file ? await readTileAtlas(file) : undefined
      if (file && bitmap) tileSets.show(file, bitmap)
      // Tile order is kept, so cells, terrain sets, variations and props stay valid; definitions are flattened.
      dispatch({ type: 'edit', update: current => ({ ...current, shape: 'isometric', grid: { ...current.grid, ...size },
        ...(file ? { base: file, tileSet: undefined } : {}) }) })
      if (doc.tileSet) void message.info(modelText('flattened'))
    } catch {
      void message.error(text('cannotDeriveIso'))
    }
  }

  /** Map size changes keep everything; a tile size change flattens the tile set and drops tile-index state. */
  function resizeGrid(next: TileMapGrid) {
    const atlas = tileSets.atlas
    const nextLayout = atlas && getAtlasGrid(atlas.bitmap, next)
    const shapeError = iso ? isoTileError(next) : null
    if (!validTileMapGrid(next) || (atlas && !nextLayout) || shapeError) {
      void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
      return
    }
    const tileCount = nextLayout ? nextLayout.columns * nextLayout.rows : 0
    const tileChanged = next.tileWidth !== doc.grid.tileWidth || next.tileHeight !== doc.grid.tileHeight
    const atlasColumns = layout && nextLayout ? { previous: layout.columns, next: nextLayout.columns } : undefined
    dispatch({ type: 'edit', update: current => resizedDoc(current, next, tileChanged, tileCount, atlasColumns, atlas?.file) })
    if (!tileChanged) return
    if (doc.tileSet) void message.info(modelText('flattened'))
    options.onAtlasChanged()
  }

  function applyRule() {
    const atlas = tileSets.atlas
    if (!atlas) return
    const rule = options.choice
    const target = ruleLayout(rule)
    const next = { ...doc.grid, tileWidth: atlas.bitmap.width / target.columns, tileHeight: atlas.bitmap.height / target.rows }
    const shapeError = iso ? isoTileError(next) : null
    if (!validTileMapGrid(next) || shapeError) {
      void message.warning(shapeError ? text(shapeError) : t('tileMapLimit'))
      return
    }
    const flatten = next.tileWidth !== doc.grid.tileWidth || next.tileHeight !== doc.grid.tileHeight
    dispatch({ type: 'edit', update: current => ({
      ...current, grid: next, autoRule: rule, relations: [], terrainProxies: {},
      ...(flatten ? { base: atlas.file, tileSet: undefined, variations: {}, variationWeights: {}, props: [] } : {}),
      layers: current.layers.map(layer => layer.raw ? layer : withoutPlacements(layer, convertRuleCells(layer.cells, current.grid.columns,
        { rule: current.autoRule }, { rule }))),
    }) })
    if (flatten && doc.tileSet) void message.info(modelText('flattened'))
    options.onAtlasChanged()
  }

  async function buildTexture(file: File): Promise<boolean> {
    const request = ++requestId.current
    setLoading(true)
    try {
      if (file.size > TILE_MAP_MAX_ATLAS_BYTES) throw new Error('texture')
      // Every tile repeats the whole texture, so a texture whose edges do not meet would show a grid of seams.
      const repaired = await seamlessTextureFile(file, TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS)
      if (request !== requestId.current) return false
      if (repaired.blended) void message.info(modelText('seamBlended'))
      const { grid } = doc
      // Isometric textures are laid out as squares (side = tile height) and projected to the map's diamonds at any allowed ratio.
      const side = grid.tileHeight
      const square = await textureAtlas(repaired.file, options.choice, iso ? side : grid.tileWidth, side)
      const sheet = iso ? await projectAtlasFile(square, side, grid) : square
      if (request !== requestId.current) return false
      return await importAtlas(sheet, { rule: options.choice, tileSize: iso ? { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight } : undefined })
    } catch {
      if (request === requestId.current) void message.error(t('tileMapInvalidAtlas'))
      return false
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }

  /** Why a sheet of `sets` terrain sets (`tiles` tiles, `columns` wide) cannot be added now, or undefined. */
  function terrainSheetRefusal(sets: number, tiles: number, columns: number): string | undefined {
    if (doc.relations.length + sets > TILE_MAP_MAX_RELATIONS) return text('relationLimit', { max: TILE_MAP_MAX_RELATIONS })
    const model = tileSets.state?.model
    const size = { tileWidth: doc.grid.tileWidth, tileHeight: doc.grid.tileHeight }
    // Without a tile set yet, the plain atlas becomes one (every atlas tile used) or a new empty one is started.
    const setColumns = model?.columns ?? layout?.columns ?? columns
    const used = model ? usedTileCount(model) : layout ? layout.columns * layout.rows : 0
    if ((model?.sources.length ?? (doc.base ? 1 : 0)) >= TILE_MAP_MAX_SOURCES) return modelText('sourceLimit', { max: TILE_MAP_MAX_SOURCES })
    const limit = maxTileCount(setColumns, size)
    return used + tiles > limit ? modelText('tileLimit', { max: limit }) : undefined
  }

  /**
   * Write generated terrain sets into the tile set next to existing tiles (one new source sheet) and add their
   * relations, all in one undo step. `extra` adds more from the same sheet (for example props), given the index of
   * the sheet's first tile. Resolves the placed relations, or undefined when nothing was added.
   */
  async function addTerrainSheet(file: File, sets: readonly SheetSet[], count: number, columns: number,
    extra?: (doc: TileDoc, first: number) => TileDoc): Promise<TerrainRelation[] | undefined> {
    const refusal = terrainSheetRefusal(sets.length, count, columns)
    if (refusal) {
      void message.warning(refusal)
      return undefined
    }
    const ids = sets.map(() => newRelationId())
    const place = (first: number) => sets.map((set, index) => placeRelation(set.relation, first + set.local, ids[index]))
    const ruled = !!doc.autoRule
    const result = await tileSets.appendSheet(file, count, columns, (current, appended) => {
      const withSets = withTerrainSets(current, place(appended.first), sets, appended.first)
      return extra ? extra(withSets, appended.first) : withSets
    })
    if (typeof result === 'string') {
      const size = { tileWidth: doc.grid.tileWidth, tileHeight: doc.grid.tileHeight }
      void message.warning(tileSetFailureText(modelText, result, doc.tileSet?.model.columns ?? columns, size))
      return undefined
    }
    if (ruled) void message.info(text('ruleReplaced'))
    const relations = place(result.first)
    options.onAtlasChanged(relations[0].full)
    return relations
  }

  /** Write a generated border set into the tile set next to existing tiles and add its terrain relation (one undo step). */
  async function addBorderSet(set: BuiltBorderSet): Promise<boolean> {
    const variants = Object.values(set.variations).reduce((sum, list) => sum + list.length, 0)
    const count = relationSpan(set.relation.kind) + variants
    const [added] = await addTerrainSheet(set.file, [{ relation: set.relation, local: 0, variations: set.variations }], count,
      ruleLayout(set.rule).columns) ?? []
    if (!added) return false
    void message.success(text('bordersAdded', { base: added.base, border: added.border, kind: added.kind === 'blob' ? 'Blob 47' : 'Wang 16',
      first: added.offset + 1, last: added.offset + relationSpan(added.kind) }))
    return true
  }

  function removeRelation(id: string) {
    dispatch({ type: 'edit', update: current => {
      if (!current.relations.some(entry => entry.id === id)) return current
      const relations = current.relations.filter(entry => entry.id !== id)
      return { ...current, relations, terrainProxies: liveProxies(current.terrainProxies, relations, current.autoRule) }
    } })
  }

  /** Switch the whole-atlas rule off: proxies that stood for its tiles go with it. */
  function manualMode() {
    dispatch({ type: 'edit', update: current => current.autoRule
      ? { ...current, autoRule: undefined, terrainProxies: liveProxies(current.terrainProxies, current.relations) } : current })
  }

  return {
    loading, importAtlas, openProject, newProject, convertToIso, resizeGrid, applyRule, buildTexture, addBorderSet, addTerrainSheet, removeRelation,
    manualMode, terrainSheetRefusal,
  }
}

export type TileProject = ReturnType<typeof useTileProject>
