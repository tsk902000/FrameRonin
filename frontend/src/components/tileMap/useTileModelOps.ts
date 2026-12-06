import { useState, type Dispatch } from 'react'
import { App } from 'antd'
import {
  appendTiles, clearProxy, copyTileSource, isTileSetError, maxTileCount, pasteTileSource, removeSource, setProxy, sourceLayer,
  TILE_MAP_MAX_SOURCES, TILE_MAX_COMPOSITE_LAYERS, type TileDefinition, type TileSetError, type TileSetModel, type TileSize,
} from '../../lib/tileDefinitions'
import { buildFaceCells, FACE_PIECE_SIDE } from '../../lib/tileFaces'
import { createSyncRegion, placeCells, TILE_MAP_MAX_SYNC_REGIONS, type TileSyncRegion } from '../../lib/tileImageImport'
import { addVariation, createRawLayer, TILE_MAP_MAX_LAYERS, type TileLayer } from '../../lib/tileLayers'
import { coveredCells } from '../../lib/tileProps'
import { ruleTileCount, terrainIndex, validProxy } from '../../lib/tileTerrain'
import { withCellEdit, type TileDoc } from './tileDoc'
import type { TileHistoryAction } from './tileHistory'
import { useTileModelText, type ModelTextFn } from './tileModelText'
import type { SlicedSheet, TileSetController, TileSetFailure } from './useTileSet'

/** Source id that stands for the plain atlas before the first edit turns it into a tile set. */
export const ATLAS_SOURCE_ID = '@atlas'

export interface TileModelOpsOptions {
  tileSets: TileSetController
  doc: TileDoc
  activeLayer: TileLayer
  /** Whether a cell of a layer counts as raised ground for faces. */
  solid: (layer: TileLayer, cell: number) => boolean
  dispatch: Dispatch<TileHistoryAction>
  onActivateLayer: (id: string) => void
  onSelectTile: (tile: number) => void
}

/** A palette pick in progress: a pixel link (shows the target's pixels) or a terrain proxy (autotiles as the target). */
export interface TilePicking {
  kind: 'link' | 'proxy'
  tile: number
}

export type TerrainProxyError = 'proxySelf' | 'proxyTarget' | 'proxyOnTerrain'

/** The message for a refused tile set change. */
export function tileSetFailureText(text: ModelTextFn, failure: TileSetFailure, columns: number, size: TileSize): string {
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

/** Place a sliced sheet's cells on a layer (one undo step together with the tile set change). */
function placeSheet(doc: TileDoc, sheet: SlicedSheet, layerId: string, at: { x: number; y: number }, clearBlank: boolean): TileDoc {
  const placement = { ...at, columns: sheet.columns, rows: sheet.rows }
  return withCellEdit(doc, layerId, cells => {
    const next = placeCells(cells, doc.grid, placement, sheet.cells, clearBlank)
    return next.every((value, index) => value === cells[index]) ? cells : next
  })
}

/** Why a tile cannot become a terrain proxy of `target`, or null. */
export function terrainProxyError(doc: TileDoc, proxy: number, target: number): TerrainProxyError | null {
  if (proxy === target) return 'proxySelf'
  const members = terrainIndex(doc.relations)
  const ruleTiles = ruleTileCount(doc.autoRule)
  if (members.has(proxy) || proxy < ruleTiles) return 'proxyOnTerrain'
  return validProxy(members, ruleTiles, proxy, target) ? null : 'proxyTarget'
}

/** Editor actions on the tile set that also touch map layers: image import, sync regions, faces and decoration layers. */
export function useTileModelOps(options: TileModelOpsOptions) {
  const { tileSets, doc, activeLayer, dispatch } = options
  const text = useTileModelText()
  const { message } = App.useApp()
  const [clipboard, setClipboard] = useState<TileDefinition>()
  const [picking, setPicking] = useState<TilePicking>()
  const size = { tileWidth: doc.grid.tileWidth, tileHeight: doc.grid.tileHeight }
  const columns = tileSets.state?.model.columns ?? 1

  function report<T extends object>(result: T | TileSetFailure): result is T {
    if (typeof result === 'object') return true
    void message.warning(tileSetFailureText(text, result, columns, size))
    return false
  }

  function edit(update: (model: TileSetModel) => TileSetModel | TileSetError): boolean {
    return report(tileSets.edit(state => update(state.model)))
  }

  async function importImage(file: File, at: { x: number; y: number }, keepSync: boolean) {
    if (keepSync && doc.syncRegions.length >= TILE_MAP_MAX_SYNC_REGIONS) {
      void message.warning(text('regionLimit', { max: TILE_MAP_MAX_SYNC_REGIONS }))
      return
    }
    const layerId = activeLayer.id
    const sheet = await tileSets.addSheet(file, true, keepSync, (current, sliced) => {
      const placed = placeSheet(current, sliced, layerId, at, false)
      if (!keepSync) return placed
      const region = createSyncRegion(file.name, layerId, sliced.source, { ...at, columns: sliced.columns, rows: sliced.rows })
      return { ...placed, syncRegions: [...placed.syncRegions, region] }
    })
    if (!report(sheet)) return
    void message.success(text('imported', { cells: sheet.cells.filter(cell => cell >= 0).length, added: sheet.added }))
  }

  /**
   * Swap a source sheet's image; every sync region bound to it is re-sliced in place in the same undo step
   * (the source swap included). New tiles are added only for such regions, so a plain replace never duplicates.
   */
  async function replaceSheet(id: string, file: File) {
    const bound = doc.syncRegions.filter(region => region.source === id && doc.layers.some(layer => layer.id === region.layer))
    const sheet = await tileSets.replaceSheet(id, file, bound.length > 0, (current, sliced) => {
      const regions = current.syncRegions.filter(region => region.source === id && current.layers.some(layer => layer.id === region.layer))
      const placed = regions.reduce((next, region) => placeSheet(next, sliced, region.layer, region, true), current)
      return {
        ...placed,
        syncRegions: placed.syncRegions.map((region): TileSyncRegion => region.source === id ? { ...region, columns: sliced.columns, rows: sliced.rows } : region),
      }
    })
    report(sheet)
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
    if (doc.syncRegions.some(region => region.source === id)) {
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

  /** Make `proxy` autotile as `target` (it keeps its own pixels) and add it to the target's variations. */
  function setTerrainProxy(proxy: number, target: number) {
    const error = terrainProxyError(doc, proxy, target)
    if (error) {
      void message.warning(text(error))
      return
    }
    dispatch({ type: 'edit', update: current => ({
      ...current,
      terrainProxies: { ...current.terrainProxies, [proxy]: target },
      variations: addVariation(current.variations, target, proxy),
    }) })
  }

  function clearTerrainProxy(proxy: number) {
    dispatch({ type: 'edit', update: current => {
      if (current.terrainProxies[proxy] === undefined) return current
      const terrainProxies: Record<number, number> = { ...current.terrainProxies }
      delete terrainProxies[proxy]
      return { ...current, terrainProxies }
    } })
  }

  function pickTarget(target: number) {
    const pending = picking
    setPicking(undefined)
    if (!pending) return
    if (pending.kind === 'link') edit(model => setProxy(model, pending.tile, target))
    else setTerrainProxy(pending.tile, target)
  }

  function generateFaces(layerId: string, height: number, piece?: readonly number[], notches: readonly (readonly number[])[] = []) {
    const source = doc.layers.find(layer => layer.id === layerId)
    if (!piece || piece.length !== FACE_PIECE_SIDE * FACE_PIECE_SIDE || !source) {
      void message.warning(text('facePiece'))
      return
    }
    if (doc.layers.length >= TILE_MAP_MAX_LAYERS) return
    // A placed prop counts as its background tile here too, as it does for autotile neighbours.
    const covered = coveredCells(source.placements, doc.props, doc.grid)
    const resolved = covered.size ? source.cells.map((cell, position) => covered.get(position) ?? cell) : source.cells
    const cells = buildFaceCells(resolved, {
      columns: doc.grid.columns, rows: doc.grid.rows, piece, height, notches, solid: cell => options.solid(source, cell),
    })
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
    if (doc.layers.length >= TILE_MAP_MAX_LAYERS) return
    const layer = createRawLayer(text('decorName', { n: doc.layers.filter(entry => entry.raw).length + 1 }), Array(doc.grid.columns * doc.grid.rows).fill(-1))
    dispatch({ type: 'apply', update: current => [...current, layer] })
    options.onActivateLayer(layer.id)
  }

  return {
    syncRegions: doc.syncRegions, clipboard, picking, setPicking, pickTarget, clearTerrainProxy,
    edit, importImage, replaceSheet, appendSourceTiles, addSourceSheet, removeSourceSheet, duplicateTile, generateFaces, addDecorLayer,
    copy: (tile: number) => setClipboard(tileSets.state ? copyTileSource(tileSets.state.model, tile) : { layers: [sourceLayer(ATLAS_SOURCE_ID, tile)] }),
    paste: (tile: number) => { if (clipboard) edit(model => pasteTileSource(model, tile, remapAtlasSource(clipboard, model), size)) },
    clearLink: (tile: number) => { edit(model => clearProxy(model, tile)) },
    deleteRegion: (id: string) => dispatch({ type: 'edit', update: current => ({ ...current, syncRegions: current.syncRegions.filter(region => region.id !== id) }) }),
  }
}

export type TileModelOps = ReturnType<typeof useTileModelOps>
