import { useEffect, useRef, useState, type Dispatch } from 'react'
import { bakeTileSet, bakeTileSetCanvas, copyImage, imagePixels, type TileSourceImage } from '../../lib/tileBake'
import {
  addSource, appendTiles, emptyTileSet, identityTileSet, isTileSetError, newSourceId, replaceSource, sourceGrid, usedTileCount,
  type TileSetError, type TileSetModel, type TileSize, type TileSourceMeta,
} from '../../lib/tileDefinitions'
import { dedupeCells, sliceTilePixels, sourceCellDefinitions } from '../../lib/tileImageImport'
import { readTileAtlas, type LoadedTileSource } from '../../lib/tileMapProject'
import type { TileDoc } from './tileDoc'
import { historyDocs, type TileHistory, type TileHistoryAction } from './tileHistory'

const DEFAULT_COLUMNS = 16

export interface TileSetState {
  model: TileSetModel
  sources: ReadonlyMap<string, LoadedTileSource>
  size: TileSize
}

/** The atlas on screen: baked from the tile set, or the plain atlas decoded. */
export interface ShownAtlas {
  file: File
  bitmap: ImageBitmap
  url: string
}

export interface TileSetHost {
  doc: TileDoc
  dispatch: Dispatch<TileHistoryAction>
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

/** A sheet appended cell by cell (generated border sets, raw pastes): tile `first + i` is cell i. */
export interface AppendedSheet {
  source: string
  first: number
  count: number
}

export type TileSetFailure = TileSetError | 'invalidImage' | 'noTileSet'

/** Further document changes made in the same undo step as a tile set change. */
export type DocChange<T> = (doc: TileDoc, result: T) => TileDoc

export interface TileSetController {
  state?: TileSetState
  atlas?: ShownAtlas
  baking: boolean
  /**
   * Show an already decoded atlas at once instead of decoding or baking it again: the document's plain
   * `base` file, or (`source`) the tile set state it was baked from.
   */
  show: (file: File, bitmap: ImageBitmap, source?: TileSetState) => void
  edit: (update: (state: TileSetState) => TileSetModel | TileSetError, also?: DocChange<TileSetModel>) => TileSetModel | TileSetFailure
  /** Add an image as a source sheet; with `place` its cells are also deduplicated into the tile set. */
  addSheet: (file: File, place: boolean, keepSource: boolean, also?: DocChange<SlicedSheet>) => Promise<SlicedSheet | TileSetFailure>
  /** Add an image as a source sheet and append `count` of its cells, in order, as new tiles. */
  appendSheet: (file: File, count: number | undefined, columns: number, also?: DocChange<AppendedSheet>) => Promise<AppendedSheet | TileSetFailure>
  appendSourceTiles: (id: string) => Promise<SlicedSheet | TileSetFailure>
  /**
   * Swap a source's image and re-bake. With `append` (a sync region shows this source) cells that no tile
   * shows yet become new tiles; without it no tiles are added.
   */
  replaceSheet: (id: string, file: File, append: boolean, also?: DocChange<SlicedSheet>) => Promise<SlicedSheet | TileSetFailure>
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

function tileSize(doc: TileDoc): TileSize {
  return { tileWidth: doc.grid.tileWidth, tileHeight: doc.grid.tileHeight }
}

/**
 * Close decoded source sheets that no document in the history refers to any more (an undo can bring
 * back any document it still holds, so their images stay decoded until the entry is dropped).
 */
export function useReleaseUnusedImages(history: TileHistory): void {
  const known = useRef(new Set<ImageBitmap>())
  useEffect(() => {
    const live = new Set<ImageBitmap>()
    for (const doc of historyDocs(history)) {
      for (const source of doc.tileSet?.sources.values() ?? []) if ('close' in source.bitmap) live.add(source.bitmap)
    }
    for (const bitmap of known.current) if (!live.has(bitmap)) bitmap.close()
    known.current = live
  }, [history])
  useEffect(() => () => {
    for (const bitmap of known.current) bitmap.close()
    known.current = new Set()
  }, [])
}

interface Shown extends ShownAtlas {
  /** The tile set state or plain atlas file this image shows. */
  source: object
}

/** Shows the atlas of the current document (baking the tile set after every change) and edits its tile set. */
export function useTileSet({ doc, dispatch, onBakeFailed }: TileSetHost): TileSetController {
  const [shown, setShown] = useState<Shown>()
  const [failed, setFailed] = useState<object>()
  const shownSource = useRef<object | undefined>(undefined)
  const shownImage = useRef<ImageBitmap | undefined>(undefined)
  const request = useRef(0)
  const docRef = useRef(doc)
  const failRef = useRef(onBakeFailed)
  useEffect(() => {
    docRef.current = doc
    failRef.current = onBakeFailed
  })
  const source: object | undefined = doc.tileSet ?? doc.base

  useEffect(() => () => {
    if (!shown) return
    shown.bitmap.close()
    URL.revokeObjectURL(shown.url)
  }, [shown])

  function display(next: object, file: File, bitmap: ImageBitmap) {
    shownSource.current = next
    shownImage.current = bitmap
    setShown({ source: next, file, bitmap, url: URL.createObjectURL(file) })
  }

  useEffect(() => {
    if (!source || shownSource.current === source) return
    const id = ++request.current
    const state = doc.tileSet
    const plain = doc.base
    void (async () => {
      try {
        const file = state ? await bakeTileSet(state.model, images(state), state.size) : plain
        if (!file) return
        const bitmap = await createImageBitmap(file)
        if (id !== request.current) bitmap.close()
        else display(source, file, bitmap)
      } catch {
        if (id !== request.current) return
        setFailed(source)
        failRef.current()
      }
    })()
  }, [source, doc.tileSet, doc.base])

  /**
   * The current tile set, or a new one: one identity source copied (synchronously, so the first edit
   * applies at once) from the shown plain atlas, or an empty set when there is no atlas yet.
   */
  function draft(columns = DEFAULT_COLUMNS): TileSetState | undefined {
    const current = docRef.current
    if (current.tileSet) return current.tileSet
    const size = tileSize(current)
    if (!current.base) return { model: emptyTileSet(columns), sources: new Map(), size }
    if (shownSource.current !== current.base || !shownImage.current) return undefined
    const bitmap = copyImage(shownImage.current)
    const meta: TileSourceMeta = { id: newSourceId(), name: current.base.name, width: bitmap.width, height: bitmap.height }
    return { model: identityTileSet(meta, size), sources: new Map([[meta.id, { file: current.base, bitmap }]]), size }
  }

  function commit<T>(next: TileSetState, result: T, also?: DocChange<T>) {
    dispatch({ type: 'edit', update: current => {
      const withSet: TileDoc = { ...current, tileSet: next }
      return also ? also(withSet, result) : withSet
    } })
  }

  function edit(update: (state: TileSetState) => TileSetModel | TileSetError, also?: DocChange<TileSetModel>): TileSetModel | TileSetFailure {
    const base = draft()
    if (!base) return 'noTileSet'
    const next = update(base)
    if (isTileSetError(next)) return next
    commit({ ...base, model: next }, next, also)
    return next
  }

  async function addSheet(file: File, place: boolean, keepSource: boolean, also?: DocChange<SlicedSheet>): Promise<SlicedSheet | TileSetFailure> {
    const size = tileSize(docRef.current)
    const bitmap = await readSheet(file, size)
    if (!bitmap) return 'invalidImage'
    const base = draft(Math.min(DEFAULT_COLUMNS, sourceGrid(bitmap, size).columns))
    const meta: TileSourceMeta = { id: newSourceId(), name: file.name, width: bitmap.width, height: bitmap.height }
    const withSource = base ? addSource(base.model, meta) : 'noTileSet'
    if (!base || typeof withSource === 'string') {
      bitmap.close()
      return withSource as TileSetFailure
    }
    const merged = place ? mergeSheet({ ...base, model: withSource }, meta.id, bitmap) : undefined
    if (isTileSetError(merged)) {
      bitmap.close()
      return merged
    }
    const sheet = merged?.sheet ?? { source: meta.id, ...sourceGrid(bitmap, size), cells: [], added: 0 }
    if (merged && !merged.sheet.added && !keepSource) {
      // Every cell is already a tile: nothing to add, only the placement (if any) changes the document.
      bitmap.close()
      if (also) dispatch({ type: 'edit', update: current => also(current, sheet) })
      return sheet
    }
    commit({ ...base, model: merged?.model ?? withSource, sources: new Map([...base.sources, [meta.id, { file, bitmap }]]) }, sheet, also)
    return sheet
  }

  async function appendSheet(file: File, count: number | undefined, columns: number,
    also?: DocChange<AppendedSheet>): Promise<AppendedSheet | TileSetFailure> {
    const size = tileSize(docRef.current)
    const bitmap = await readSheet(file, size)
    if (!bitmap) return 'invalidImage'
    const base = draft(columns)
    const meta: TileSourceMeta = { id: newSourceId(), name: file.name, width: bitmap.width, height: bitmap.height }
    const withSource = base ? addSource(base.model, meta) : 'noTileSet'
    const grid = sourceGrid(bitmap, size)
    const cells = Math.min(count ?? Infinity, grid.columns * grid.rows)
    const appended = typeof withSource === 'string'
      ? withSource : appendTiles(withSource, sourceCellDefinitions(meta.id, Array.from({ length: cells }, (_, cell) => cell)), size)
    if (!base || typeof appended === 'string') {
      bitmap.close()
      return appended as TileSetFailure
    }
    const result = { source: meta.id, first: appended.first, count: cells }
    commit({ ...base, model: appended.model, sources: new Map([...base.sources, [meta.id, { file, bitmap }]]) }, result, also)
    return result
  }

  async function appendSourceTiles(id: string): Promise<SlicedSheet | TileSetFailure> {
    const base = docRef.current.tileSet
    const sheetSource = base?.sources.get(id)
    if (!base || !sheetSource) return 'noTileSet'
    const merged = mergeSheet(base, id, sheetSource.bitmap)
    if (isTileSetError(merged)) return merged
    if (merged.sheet.added) commit({ ...base, model: merged.model }, merged.sheet)
    return merged.sheet
  }

  async function replaceSheet(id: string, file: File, append: boolean, also?: DocChange<SlicedSheet>): Promise<SlicedSheet | TileSetFailure> {
    const before = docRef.current.tileSet
    if (!before?.sources.has(id)) return 'noTileSet'
    const bitmap = await readSheet(file, before.size)
    // Read the tile set again after decoding, so edits made meanwhile are kept.
    const base = docRef.current.tileSet
    if (!bitmap || !base?.sources.has(id)) {
      bitmap?.close()
      return bitmap ? 'noTileSet' : 'invalidImage'
    }
    const meta: TileSourceMeta = { id, name: file.name, width: bitmap.width, height: bitmap.height }
    const swapped: TileSetState = {
      ...base, model: replaceSource(base.model, meta, base.size), sources: new Map([...base.sources, [id, { file, bitmap }]]),
    }
    if (!append) {
      // Transformed tiles no longer match their raw cells, so merging would append duplicates of them.
      const sheet = { source: id, ...sourceGrid(bitmap, base.size), cells: [], added: 0 }
      commit(swapped, sheet, also)
      return sheet
    }
    const merged = mergeSheet(swapped, id, bitmap)
    if (isTileSetError(merged)) {
      bitmap.close()
      return merged
    }
    commit({ ...swapped, model: merged.model }, merged.sheet, also)
    return merged.sheet
  }

  const current = !!source && shown?.source === source
  return {
    state: doc.tileSet,
    // While a new bake runs the previous atlas stays on screen.
    atlas: source ? shown : undefined,
    baking: !!source && !current && failed !== source,
    show: (file, bitmap, state) => display(state ?? file, file, bitmap),
    edit, addSheet, appendSheet, appendSourceTiles, replaceSheet,
  }
}
