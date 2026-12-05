import { useEffect, useMemo, useRef, useState } from 'react'
import { bakeTileSet, bakeTileSetCanvas, copyImage, imagePixels, type TileSourceImage } from '../../lib/tileBake'
import {
  addSource, appendTiles, emptyTileSet, identityTileSet, isTileSetError, newSourceId, replaceSource, sourceGrid, usedTileCount,
  type TileSetError, type TileSetModel, type TileSize, type TileSourceMeta,
} from '../../lib/tileDefinitions'
import { dedupeCells, sliceTilePixels, sourceCellDefinitions } from '../../lib/tileImageImport'
import { closeTileSource, readTileAtlas, type LoadedTileSource, type TileSetDocument } from '../../lib/tileMapProject'

const DEFAULT_COLUMNS = 16

export interface TileSetState {
  model: TileSetModel
  sources: ReadonlyMap<string, LoadedTileSource>
  size: TileSize
}

export interface TileSetHost {
  /** The atlas a new tile set starts from (one identity source). */
  atlas?: { file: File; bitmap: ImageBitmap }
  size: TileSize
  onBaked: (file: File, bitmap: ImageBitmap) => void
  onBakeFailed: () => void
}

/** Cells of an image sheet mapped onto tiles: existing ones reused, distinct new ones appended. */
export interface SlicedSheet {
  source: string
  columns: number
  rows: number
  cells: number[]
  added: number
}

export type TileSetFailure = TileSetError | 'invalidImage' | 'noTileSet'

export interface TileSetController {
  state?: TileSetState
  document?: TileSetDocument
  baking: boolean
  edit: (update: (state: TileSetState) => TileSetModel | TileSetError) => TileSetModel | TileSetFailure
  /** Add an image as a source sheet; with `place` its cells are also deduplicated into the tile set. */
  addSheet: (file: File, place: boolean, keepSource: boolean) => Promise<SlicedSheet | TileSetFailure>
  appendSourceTiles: (id: string) => Promise<SlicedSheet | TileSetFailure>
  /**
   * Swap a source's image and re-bake. With `append` (a sync region shows this source) cells that no tile
   * shows yet become new tiles; without it no tiles are added.
   */
  replaceSheet: (id: string, file: File, append: boolean) => Promise<SlicedSheet | TileSetFailure>
  reset: () => void
  adopt: (model: TileSetModel, sources: ReadonlyMap<string, LoadedTileSource>, size: TileSize) => void
}

function release(previous: TileSetState | undefined, next: TileSetState | undefined) {
  if (!previous) return
  for (const [id, source] of previous.sources) if (next?.sources.get(id)?.bitmap !== source.bitmap) closeTileSource(source)
}

function images(state: TileSetState) {
  return new Map([...state.sources].map(([id, source]) => [id, source.bitmap]))
}

/** Pixels of every baked tile, to find identical cells. */
function bakedTilePixels(state: TileSetState) {
  const { canvas } = bakeTileSetCanvas(state.model, images(state), state.size)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  return sliceTilePixels(ctx.getImageData(0, 0, canvas.width, canvas.height), state.size)
}

/** Deduplicate a source's cells against the baked tiles and append the new ones as definitions of that source. */
function mergeSheet(state: TileSetState, source: string, bitmap: TileSourceImage): { model: TileSetModel; sheet: SlicedSheet } | TileSetError {
  const incoming = sliceTilePixels(imagePixels(bitmap), state.size)
  const deduped = dedupeCells(bakedTilePixels(state), incoming, usedTileCount(state.model))
  const appended = appendTiles(state.model, sourceCellDefinitions(source, deduped.added), state.size)
  if (isTileSetError(appended)) return appended
  const { columns, rows } = sourceGrid(bitmap, state.size)
  return { model: appended.model, sheet: { source, columns, rows, cells: deduped.cells, added: deduped.added.length } }
}

async function readSheet(file: File, size: TileSize): Promise<ImageBitmap | undefined> {
  try {
    const bitmap = await readTileAtlas(file)
    if (sourceGrid(bitmap, size).columns > 0 && sourceGrid(bitmap, size).rows > 0) return bitmap
    bitmap.close()
  } catch {
    // Reported as invalidImage below.
  }
  return undefined
}

/** Owns the tile definitions and their source bitmaps, and bakes the atlas after every change. */
export function useTileSet(host: TileSetHost): TileSetController {
  const [state, setState] = useState<TileSetState>()
  const [baking, setBaking] = useState(false)
  const current = useRef<TileSetState>(undefined)
  const bakeRequest = useRef(0)
  const hostRef = useRef(host)
  useEffect(() => { hostRef.current = host })
  useEffect(() => () => {
    bakeRequest.current++
    release(current.current, undefined)
  }, [])

  async function bake(next: TileSetState) {
    const request = ++bakeRequest.current
    setBaking(true)
    try {
      const file = await bakeTileSet(next.model, images(next), next.size)
      const bitmap = await createImageBitmap(file)
      if (request !== bakeRequest.current) bitmap.close()
      else hostRef.current.onBaked(file, bitmap)
    } catch {
      if (request === bakeRequest.current) hostRef.current.onBakeFailed()
    } finally {
      if (request === bakeRequest.current) setBaking(false)
    }
  }

  function commit(next: TileSetState | undefined, rebake = true) {
    const previous = current.current
    current.current = next
    setState(next)
    release(previous, next)
    if (next && rebake) {
      void bake(next)
      return
    }
    bakeRequest.current++
    setBaking(false)
  }

  /**
   * The current tile set, or a new uncommitted one: one identity source copied (synchronously, so the
   * first edit applies at once) from the decoded atlas, or an empty set when there is no atlas yet.
   */
  function draft(columns = DEFAULT_COLUMNS): TileSetState {
    if (current.current) return current.current
    const { atlas, size } = hostRef.current
    if (!atlas) return { model: emptyTileSet(columns), sources: new Map(), size }
    const bitmap = copyImage(atlas.bitmap)
    const meta: TileSourceMeta = { id: newSourceId(), name: atlas.file.name, width: bitmap.width, height: bitmap.height }
    return { model: identityTileSet(meta, size), sources: new Map([[meta.id, { file: atlas.file, bitmap }]]), size }
  }

  function discardDraft(draftState: TileSetState) {
    if (draftState !== current.current) release(draftState, current.current)
  }

  function edit(update: (state: TileSetState) => TileSetModel | TileSetError): TileSetModel | TileSetFailure {
    const base = draft()
    const next = update(base)
    if (isTileSetError(next)) {
      discardDraft(base)
      return next
    }
    commit({ ...base, model: next })
    return next
  }

  async function addSheet(file: File, place: boolean, keepSource: boolean): Promise<SlicedSheet | TileSetFailure> {
    const size = hostRef.current.size
    const bitmap = await readSheet(file, size)
    if (!bitmap) return 'invalidImage'
    const base = draft(Math.min(DEFAULT_COLUMNS, sourceGrid(bitmap, size).columns))
    const meta: TileSourceMeta = { id: newSourceId(), name: file.name, width: bitmap.width, height: bitmap.height }
    const withSource = addSource(base.model, meta)
    const merged = isTileSetError(withSource) ? withSource : place ? mergeSheet({ ...base, model: withSource }, meta.id, bitmap) : undefined
    if (isTileSetError(merged)) {
      bitmap.close()
      discardDraft(base)
      return merged
    }
    const model = merged?.model ?? (withSource as TileSetModel)
    if (merged && !merged.sheet.added && !keepSource) {
      bitmap.close()
      discardDraft(base)
      return merged.sheet
    }
    commit({ ...base, model, sources: new Map([...base.sources, [meta.id, { file, bitmap }]]) })
    return merged?.sheet ?? { source: meta.id, ...sourceGrid(bitmap, size), cells: [], added: 0 }
  }

  async function appendSourceTiles(id: string): Promise<SlicedSheet | TileSetFailure> {
    const base = current.current
    const source = base?.sources.get(id)
    if (!base || !source) return 'noTileSet'
    const merged = mergeSheet(base, id, source.bitmap)
    if (isTileSetError(merged)) return merged
    if (merged.sheet.added) commit({ ...base, model: merged.model })
    return merged.sheet
  }

  async function replaceSheet(id: string, file: File, append: boolean): Promise<SlicedSheet | TileSetFailure> {
    const base = current.current
    if (!base?.sources.has(id)) return 'noTileSet'
    const bitmap = await readSheet(file, base.size)
    if (!bitmap) return 'invalidImage'
    const meta: TileSourceMeta = { id, name: file.name, width: bitmap.width, height: bitmap.height }
    const swapped: TileSetState = {
      ...base, model: replaceSource(base.model, meta, base.size), sources: new Map([...base.sources, [id, { file, bitmap }]]),
    }
    if (!append) {
      // Transformed tiles no longer match their raw cells, so merging would append duplicates of them.
      commit(swapped)
      return { source: id, ...sourceGrid(bitmap, base.size), cells: [], added: 0 }
    }
    const merged = mergeSheet(swapped, id, bitmap)
    if (isTileSetError(merged)) {
      bitmap.close()
      return merged
    }
    commit({ ...swapped, model: merged.model })
    return merged.sheet
  }

  const document = useMemo<TileSetDocument | undefined>(() => state
    ? { model: state.model, files: new Map([...state.sources].map(([id, source]) => [id, source.file])) } : undefined, [state])

  return {
    state, document, baking, edit, addSheet, appendSourceTiles, replaceSheet,
    reset: () => commit(undefined),
    adopt: (model, sources, size) => commit({ model, sources, size }, false),
  }
}
