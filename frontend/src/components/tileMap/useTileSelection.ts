import { useState, type Dispatch } from 'react'
import { App } from 'antd'
import {
  clearCells, copyCells, copyTiles, moveCells, pasteCells, pastedExtras, pasteTiles, type CellRect, type TileClip, type TilesClip,
} from '../../lib/tileClipboard'
import { isTileSetError, sourceLayer, type TileDefinition } from '../../lib/tileDefinitions'
import { resolvedCells, type TileLayer } from '../../lib/tileLayers'
import { paletteRange } from '../../lib/tileProps'
import { TILE_MAP_MAX_RELATIONS } from '../../lib/tileTerrain'
import type { Cell, TileSelection } from './TileMapCanvas'
import { settleTerrain, withCellEdit, type TileDoc } from './tileDoc'
import type { TileHistoryAction } from './tileHistory'
import { useTileText } from './tileMapText'
import { ATLAS_SOURCE_ID, type TileModelOps } from './useTileModelOps'
import type { TileSetController } from './useTileSet'

/** Where Copy, Copy Raw and Paste act: the map selection or the palette (tile set) selection. */
export type TileFocus = 'map' | 'tileset'

export interface TileSelectionOptions {
  doc: TileDoc
  activeLayer: TileLayer
  dispatch: Dispatch<TileHistoryAction>
  tileSets: TileSetController
  ops: TileModelOps
  atlas?: ImageBitmap
  /** Palette layout (tiles per row and rows). */
  palette?: { columns: number; rows: number }
  selectedTile: number
  rangeEnd?: number
  cursor: Cell
  /** Why images cannot be placed on the active layer (raw pastes onto the map use image import). */
  importBlocked?: string
  onSelectTile: (tile: number) => void
}

function rectOf(a: Cell, b: Cell): TileSelection {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, columns: Math.abs(a.x - b.x) + 1, rows: Math.abs(a.y - b.y) + 1 }
}

function contains(rect: TileSelection | undefined, cell: Cell): boolean {
  return !!rect && cell.x >= rect.x && cell.y >= rect.y && cell.x < rect.x + rect.columns && cell.y < rect.y + rect.rows
}

async function canvasFile(canvas: OffscreenCanvas, name: string): Promise<File> {
  return new File([await canvas.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' })
}

function context(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.imageSmoothingEnabled = false
  return ctx
}

/** Flatten the visible layers of a map rectangle into one image, cell by cell (variations resolved). */
async function flattenMap(doc: TileDoc, atlas: ImageBitmap, rect: CellRect): Promise<File> {
  const { tileWidth: w, tileHeight: h, columns } = doc.grid
  const canvas = new OffscreenCanvas(rect.columns * w, rect.rows * h)
  const ctx = context(canvas)
  const atlasColumns = Math.floor(atlas.width / w)
  for (const layer of doc.layers.filter(entry => entry.visible)) {
    const cells = resolvedCells(layer, columns, doc.variations, doc.variationWeights)
    for (let index = 0; index < rect.columns * rect.rows; index++) {
      const cx = index % rect.columns, cy = Math.floor(index / rect.columns)
      const tile = cells[(rect.y + cy) * columns + rect.x + cx]
      if (tile >= 0) ctx.drawImage(atlas, (tile % atlasColumns) * w, Math.floor(tile / atlasColumns) * h, w, h, cx * w, cy * h, w, h)
    }
  }
  return canvasFile(canvas, 'copied-map.png')
}

/** The baked pixels of a palette rectangle as one image. */
async function flattenTiles(doc: TileDoc, atlas: ImageBitmap, tiles: readonly number[], columns: number): Promise<File> {
  const { tileWidth: w, tileHeight: h } = doc.grid
  const canvas = new OffscreenCanvas(columns * w, Math.ceil(tiles.length / columns) * h)
  const ctx = context(canvas)
  const atlasColumns = Math.floor(atlas.width / w)
  tiles.forEach((tile, index) => ctx.drawImage(atlas, (tile % atlasColumns) * w, Math.floor(tile / atlasColumns) * h, w, h,
    (index % columns) * w, Math.floor(index / columns) * h, w, h))
  return canvasFile(canvas, 'copied-tiles.png')
}

function fallbackDefinition(tile: number): TileDefinition {
  return { layers: [sourceLayer(ATLAS_SOURCE_ID, tile)] }
}

/** Map selection tool and the in-app clipboard: Copy, Copy Raw, Paste, move by drag and Delete. */
export function useTileSelection(options: TileSelectionOptions) {
  const { doc, activeLayer, dispatch, tileSets, palette, atlas, cursor } = options
  const text = useTileText()
  const { message } = App.useApp()
  const [selection, setSelection] = useState<TileSelection>()
  const [anchor, setAnchor] = useState<Cell>()
  const [move, setMove] = useState<{ origin: Cell; offset: Cell }>()
  const [clip, setClip] = useState<TileClip>()
  const [focus, setFocus] = useState<TileFocus>('map')
  const tileCount = palette ? palette.columns * palette.rows : 0
  const range = palette && options.rangeEnd !== undefined ? paletteRange(options.selectedTile, options.rangeEnd, palette.columns)
    : { columns: 1, rows: 1, tiles: [options.selectedTile] }

  /** One undo step on the active layer; autotiles around the edited cells follow. */
  function editLayer(update: (cells: number[]) => number[]) {
    const target = activeLayer.id
    dispatch({ type: 'edit', update: current => withCellEdit(current, target, (cells, layer) => {
      const next = update(cells)
      return next === cells || layer.raw ? next : settleTerrain(current, next, layer.placements)
    }) })
  }

  function strokeStart(cell: Cell) {
    setFocus('map')
    if (contains(selection, cell)) {
      setMove({ origin: cell, offset: { x: 0, y: 0 } })
      return
    }
    setSelection(undefined)
    setAnchor(cell)
  }

  function strokeMove(cell: Cell) {
    if (move) setMove({ origin: move.origin, offset: { x: cell.x - move.origin.x, y: cell.y - move.origin.y } })
  }

  function strokeEnd() {
    if (move && selection) {
      const { offset } = move
      if (offset.x || offset.y) {
        editLayer(cells => moveCells(cells, doc.grid, selection, offset, tileCount))
        setSelection(rectOf({ x: selection.x + offset.x, y: selection.y + offset.y },
          { x: selection.x + offset.x + selection.columns - 1, y: selection.y + offset.y + selection.rows - 1 }))
      }
      setMove(undefined)
      return
    }
    if (anchor) setSelection(rectOf(anchor, cursor))
    setAnchor(undefined)
  }

  /** Keyboard: Space marks one corner, then the opposite corner. */
  function activate() {
    setFocus('map')
    if (!anchor) {
      setSelection(undefined)
      setAnchor(cursor)
      return
    }
    setSelection(rectOf(anchor, cursor))
    setAnchor(undefined)
  }

  function escape() {
    setAnchor(undefined)
    setMove(undefined)
    setSelection(undefined)
  }

  async function makeClip(raw: boolean): Promise<TileClip | undefined> {
    if (focus === 'map') {
      if (!selection) return undefined
      if (raw && atlas) return { kind: 'raw', columns: selection.columns, rows: selection.rows, image: await flattenMap(doc, atlas, selection) }
      return { kind: 'cells', columns: selection.columns, rows: selection.rows, cells: copyCells(activeLayer.cells, doc.grid.columns, selection) }
    }
    if (!palette) return undefined
    if (raw && atlas) return { kind: 'raw', columns: range.columns, rows: range.rows, image: await flattenTiles(doc, atlas, range.tiles, range.columns) }
    const extras = { relations: doc.relations, proxies: doc.terrainProxies, variations: doc.variations, weights: doc.variationWeights }
    return copyTiles(doc.tileSet?.model, range.tiles, range, extras, fallbackDefinition)
  }

  /** Copy the map or palette selection; resolves false when there was nothing to copy. */
  async function copy(raw: boolean): Promise<boolean> {
    try {
      const next = await makeClip(raw)
      if (!next) return false
      setClip(next)
      void message.success(text(raw ? 'copiedRaw' : 'copied'))
      return true
    } catch {
      void message.error(text('copyFailed'))
      return false
    }
  }

  function pasteTileSet(tilesClip: TilesClip) {
    const at = options.selectedTile
    let mapping: ReadonlyMap<number, number> = new Map()
    const extrasOf = (current: TileDoc) => pastedExtras({ relations: current.relations, proxies: current.terrainProxies,
      variations: current.variations, weights: current.variationWeights }, tilesClip, mapping, current.autoRule)
    const result = tileSets.edit(state => {
      const primary = state.model.sources[0]?.id
      const pasted = pasteTiles(state.model, tilesClip, at, state.size, definition => ({
        layers: definition.layers.map(layer => layer.source === ATLAS_SOURCE_ID && primary ? { ...layer, source: primary } : layer),
      }))
      if (isTileSetError(pasted)) return pasted
      mapping = pasted.mapping
      return pasted.model
    }, current => {
      const extras = extrasOf(current)
      return { ...current, relations: extras.relations, terrainProxies: extras.proxies, variations: extras.variations, variationWeights: extras.weights }
    })
    if (typeof result === 'string') {
      void message.warning(text('pasteFailed'))
      return
    }
    options.onSelectTile(at)
    // The history applies the edit later; the warning is worked out from the document the paste started from.
    if (extrasOf(doc).skippedRelations) void message.warning(text('pasteSetsSkipped', { max: TILE_MAP_MAX_RELATIONS }))
  }

  function pasteMap(cells: readonly number[], columns: number, rows: number) {
    const at = selection ? { x: selection.x, y: selection.y } : cursor
    editLayer(current => pasteCells(current, doc.grid, at, { columns, rows, cells }, tileCount))
    setSelection({ x: at.x, y: at.y, columns: Math.min(columns, doc.grid.columns - at.x), rows: Math.min(rows, doc.grid.rows - at.y) })
  }

  async function pasteRaw(image: File) {
    if (focus === 'tileset') {
      const appended = await tileSets.appendSheet(image, undefined, palette?.columns ?? 16)
      if (typeof appended === 'string') void message.warning(text('pasteFailed'))
      else options.onSelectTile(appended.first)
      return
    }
    if (options.importBlocked) {
      void message.warning(options.importBlocked)
      return
    }
    await options.ops.importImage(image, selection ? { x: selection.x, y: selection.y } : cursor, false)
  }

  /** Paste the clipboard at the map selection (or cursor) or at the selected palette tile; false when empty. */
  async function paste(): Promise<boolean> {
    if (!clip) return false
    if (clip.kind === 'raw') await pasteRaw(clip.image)
    else if (focus === 'tileset' && clip.kind === 'tiles') pasteTileSet(clip)
    else if (focus === 'map') pasteMap(clip.kind === 'cells' ? clip.cells : clip.tiles, clip.columns, clip.rows)
    else void message.info(text('pasteMapOnly'))
    return true
  }

  /** Empty the selected map cells (Delete / Backspace); false when nothing is selected. */
  function clear(): boolean {
    if (focus !== 'map' || !selection) return false
    editLayer(cells => clearCells(cells, doc.grid.columns, selection))
    return true
  }

  return { selection, anchor, moveOffset: move?.offset, clip, focus, setFocus, strokeStart, strokeMove, strokeEnd, activate, escape, copy, paste, clear }
}

export type TileSelectionTool = ReturnType<typeof useTileSelection>
