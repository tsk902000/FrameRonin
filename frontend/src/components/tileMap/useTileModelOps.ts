import { useState, type Dispatch } from 'react'
import { App } from 'antd'
import {
  appendTiles, clearProxy, copyTileSource, isTileSetError, maxTileCount, pasteTileSource, removeSource, setProxy, sourceLayer,
  TILE_MAP_MAX_SOURCES, TILE_MAX_COMPOSITE_LAYERS, type TileDefinition, type TileSetError, type TileSetModel, type TileSize,
} from '../../lib/tileDefinitions'
import { buildFaceCells, FACE_PIECE_SIDE } from '../../lib/tileFaces'
import { createSyncRegion, placeCells, TILE_MAP_MAX_SYNC_REGIONS, type TileSyncRegion } from '../../lib/tileImageImport'
import { createRawLayer, TILE_MAP_MAX_LAYERS, type TileLayer } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { withLayerCells, type TileHistoryAction } from './tileHistory'
import { useTileModelText, type ModelTextFn } from './tileModelText'
import type { SlicedSheet, TileSetController, TileSetFailure } from './useTileSet'

/** Source id that stands for the plain atlas before the first edit turns it into a tile set. */
export const ATLAS_SOURCE_ID = '@atlas'

export interface TileModelOpsOptions {
  tileSets: TileSetController
  grid: TileMapGrid
  layers: readonly TileLayer[]
  activeLayer: TileLayer
  /** Whether a cell of a layer counts as raised ground for faces. */
  solid: (layer: TileLayer, cell: number) => boolean
  dispatch: Dispatch<TileHistoryAction>
  onActivateLayer: (id: string) => void
  onSelectTile: (tile: number) => void
}

function failureText(text: ModelTextFn, failure: TileSetFailure, columns: number, size: TileSize): string {
  if (failure === 'sourceLimit') return text('sourceLimit', { max: TILE_MAP_MAX_SOURCES })
  if (failure === 'tileLimit') return text('tileLimit', { max: maxTileCount(columns, size) })
  if (failure === 'layerLimit') return text('layerLimit', { max: TILE_MAX_COMPOSITE_LAYERS })
  if (failure === 'invalidImage') return text('invalidImage')
  if (failure === 'noTileSet') return text('bakeFailed')
  return text(failure)
}

function remapAtlasSource(clip: TileDefinition, model: TileSetModel): TileDefinition {
  const primary = model.sources[0]?.id
  return { layers: clip.layers.map(layer => layer.source === ATLAS_SOURCE_ID && primary ? { ...layer, source: primary } : layer) }
}

/** Editor actions on the tile set that also touch map layers: image import, sync regions, faces and decoration layers. */
export function useTileModelOps(options: TileModelOpsOptions) {
  const { tileSets, grid, layers, activeLayer, dispatch } = options
  const text = useTileModelText()
  const { message } = App.useApp()
  const [syncRegions, setSyncRegions] = useState<TileSyncRegion[]>([])
  const [clipboard, setClipboard] = useState<TileDefinition>()
  const [proxyFor, setProxyFor] = useState<number>()
  const size = { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight }
  const columns = tileSets.state?.model.columns ?? 1

  function report<T extends object>(result: T | TileSetFailure): result is T {
    if (typeof result === 'object') return true
    void message.warning(failureText(text, result, columns, size))
    return false
  }

  function edit(update: (model: TileSetModel) => TileSetModel | TileSetError): boolean {
    return report(tileSets.edit(state => update(state.model)))
  }

  function place(sheet: SlicedSheet, layerId: string, at: { x: number; y: number }, clearBlank: boolean) {
    const placement = { ...at, columns: sheet.columns, rows: sheet.rows }
    dispatch({ type: 'apply', update: current => withLayerCells(current, layerId, cells => {
      const next = placeCells(cells, grid, placement, sheet.cells, clearBlank)
      return next.every((value, index) => value === cells[index]) ? cells : next
    }) })
  }

  async function importImage(file: File, at: { x: number; y: number }, keepSync: boolean) {
    if (keepSync && syncRegions.length >= TILE_MAP_MAX_SYNC_REGIONS) {
      void message.warning(text('regionLimit', { max: TILE_MAP_MAX_SYNC_REGIONS }))
      return
    }
    const sheet = await tileSets.addSheet(file, true, keepSync)
    if (!report(sheet)) return
    place(sheet, activeLayer.id, at, false)
    if (keepSync) {
      const region = createSyncRegion(file.name, activeLayer.id, sheet.source, { ...at, columns: sheet.columns, rows: sheet.rows })
      setSyncRegions(current => [...current, region])
    }
    void message.success(text('imported', { cells: sheet.cells.filter(cell => cell >= 0).length, added: sheet.added }))
  }

  /**
   * Swap a source sheet's image; every sync region bound to it is re-sliced in place as one undo step.
   * New tiles are added only for such regions, so a plain replace never duplicates transformed tiles.
   */
  async function replaceSheet(id: string, file: File) {
    const bound = syncRegions.filter(region => region.source === id && layers.some(layer => layer.id === region.layer))
    const sheet = await tileSets.replaceSheet(id, file, bound.length > 0)
    if (!report(sheet)) return
    dispatch({ type: 'begin' })
    bound.forEach(region => place(sheet, region.layer, region, true))
    dispatch({ type: 'end' })
    setSyncRegions(current => current.map(region => region.source === id ? { ...region, columns: sheet.columns, rows: sheet.rows } : region))
  }

  async function appendSourceTiles(id: string) {
    const sheet = await tileSets.appendSourceTiles(id)
    if (!report(sheet)) return
    if (sheet.added) void message.success(text('appended', { n: sheet.added }))
    else void message.info(text('noNewTiles'))
  }

  async function addSourceSheet(file: File) {
    report(await tileSets.addSheet(file, false, true))
  }

  function removeSourceSheet(id: string) {
    if (syncRegions.some(region => region.source === id)) {
      void message.warning(text('sourceInUse'))
      return
    }
    edit(model => removeSource(model, id))
  }

  function duplicateTile(tile: number) {
    const clip = tileSets.state ? copyTileSource(tileSets.state.model, tile) : { layers: [sourceLayer(ATLAS_SOURCE_ID, tile)] }
    if (!clip) return
    let first = -1
    const ok = edit(model => {
      const appended = appendTiles(model, [remapAtlasSource(clip, model)], size)
      if (isTileSetError(appended)) return appended
      first = appended.first
      return appended.model
    })
    if (ok && first >= 0) options.onSelectTile(first)
  }

  function pickProxyTarget(target: number) {
    const alias = proxyFor
    setProxyFor(undefined)
    if (alias !== undefined) edit(model => setProxy(model, alias, target))
  }

  function generateFaces(layerId: string, height: number, piece?: readonly number[]) {
    const source = layers.find(layer => layer.id === layerId)
    if (!piece || piece.length !== FACE_PIECE_SIDE * FACE_PIECE_SIDE || !source) {
      void message.warning(text('facePiece'))
      return
    }
    if (layers.length >= TILE_MAP_MAX_LAYERS) return
    const cells = buildFaceCells(source.cells, { columns: grid.columns, rows: grid.rows, piece, height, solid: cell => options.solid(source, cell) })
    if (cells.every(cell => cell < 0)) {
      void message.warning(text('noFaces'))
      return
    }
    const layer = createRawLayer(text('facesLayer', { name: source.name, h: height }), cells)
    dispatch({ type: 'apply', update: current => {
      const index = current.findIndex(entry => entry.id === layerId)
      return [...current.slice(0, index + 1), layer, ...current.slice(index + 1)]
    } })
    options.onActivateLayer(layer.id)
  }

  function addDecorLayer() {
    if (layers.length >= TILE_MAP_MAX_LAYERS) return
    const layer = createRawLayer(text('decorName', { n: layers.filter(entry => entry.raw).length + 1 }), Array(grid.columns * grid.rows).fill(-1))
    dispatch({ type: 'apply', update: current => [...current, layer] })
    options.onActivateLayer(layer.id)
  }

  return {
    syncRegions, setSyncRegions, clipboard, proxyFor, setProxyFor, pickProxyTarget,
    edit, importImage, replaceSheet, appendSourceTiles, addSourceSheet, removeSourceSheet, duplicateTile, generateFaces, addDecorLayer,
    copy: (tile: number) => setClipboard(tileSets.state ? copyTileSource(tileSets.state.model, tile) : { layers: [sourceLayer(ATLAS_SOURCE_ID, tile)] }),
    paste: (tile: number) => { if (clipboard) edit(model => pasteTileSource(model, tile, remapAtlasSource(clipboard, model), size)) },
    clearProxy: (tile: number) => { edit(model => clearProxy(model, tile)) },
    deleteRegion: (id: string) => setSyncRegions(current => current.filter(region => region.id !== id)),
  }
}

export type TileModelOps = ReturnType<typeof useTileModelOps>
