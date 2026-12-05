import { TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'

/**
 * Tile definitions: every palette tile is drawn from one or more source sheet cells (bottom layer first),
 * each with its own rotation, flips and per-edge cutoff. The atlas that the canvas, palette and every
 * exporter use is baked from these definitions (see tileBake.ts), so engines never see raw source sheets.
 */
/** Source sheets per tile set: imported sheets plus one per generated border set. */
export const TILE_MAP_MAX_SOURCES = 12
export const TILE_MAX_COMPOSITE_LAYERS = 4
export const TILE_SOURCE_NAME_LENGTH = 80
const MAX_TILES = 1024
const MAX_ATLAS_SIDE = 4096

export type TileRotation = 0 | 90 | 180 | 270
export const TILE_ROTATIONS: readonly TileRotation[] = [0, 90, 180, 270]
export type TileEdge = 'up' | 'right' | 'down' | 'left'
export const TILE_EDGES: readonly TileEdge[] = ['up', 'right', 'down', 'left']
export type TileCutoff = Readonly<Record<TileEdge, number>>
export const NO_CUTOFF: TileCutoff = { up: 0, right: 0, down: 0, left: 0 }

export interface TileSourceLayer {
  source: string
  /** Row-major cell of the source sheet, sliced with the project tile size. */
  cell: number
  rotation: TileRotation
  flipX: boolean
  flipY: boolean
  /** Pixels cleared from each edge of the transformed tile. */
  cutoff: TileCutoff
}

export interface TileDefinition {
  /** Bottom layer first; more than one layer makes a composite tile. No layers is a blank tile. */
  layers: readonly TileSourceLayer[]
}

export interface TileSourceMeta {
  id: string
  name: string
  width: number
  height: number
}

export interface TileSetModel {
  /** Tiles per row of the baked atlas. */
  columns: number
  sources: readonly TileSourceMeta[]
  /** One definition per baked atlas tile; the length is always a multiple of `columns`. */
  tiles: readonly TileDefinition[]
  /** Proxy (alias) tile → the tile whose baked pixels it always shows. */
  proxies: Readonly<Record<number, number>>
}

export interface TileSize {
  tileWidth: number
  tileHeight: number
}

export type TileSetError = 'sourceLimit' | 'sourceInUse' | 'lastSource' | 'tileLimit' | 'layerLimit' | 'proxySelf' | 'proxyChain'

let sourceCounter = 0

export function newSourceId(): string {
  sourceCounter += 1
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)
  return `src-${sourceCounter}-${random}`
}

export function sourceGrid(meta: Pick<TileSourceMeta, 'width' | 'height'>, size: TileSize): { columns: number; rows: number } {
  return { columns: Math.floor(meta.width / size.tileWidth), rows: Math.floor(meta.height / size.tileHeight) }
}

export function sourceCellCount(meta: Pick<TileSourceMeta, 'width' | 'height'>, size: TileSize): number {
  const { columns, rows } = sourceGrid(meta, size)
  return columns * rows
}

export function sourceLayer(source: string, cell: number): TileSourceLayer {
  return { source, cell, rotation: 0, flipX: false, flipY: false, cutoff: NO_CUTOFF }
}

/** Most tiles a baked atlas with this many columns can hold within the atlas size and pixel limits. */
export function maxTileCount(columns: number, size: TileSize): number {
  if (columns < 1 || columns * size.tileWidth > MAX_ATLAS_SIDE) return 0
  const rowsBySide = Math.floor(MAX_ATLAS_SIDE / size.tileHeight)
  const rowsByPixels = Math.floor(TILE_MAP_MAX_IMAGE_PIXELS / (columns * size.tileWidth * size.tileHeight))
  return Math.min(MAX_TILES - (MAX_TILES % columns), Math.min(rowsBySide, rowsByPixels) * columns)
}

function padded(tiles: readonly TileDefinition[], columns: number): TileDefinition[] {
  const rows = Math.max(1, Math.ceil(tiles.length / columns))
  return [...tiles, ...Array.from({ length: rows * columns - tiles.length }, () => ({ layers: [] }))]
}

/** A one-source tile set whose tiles are the source cells unchanged (what a plain atlas means). */
export function identityTileSet(meta: TileSourceMeta, size: TileSize): TileSetModel {
  const { columns, rows } = sourceGrid(meta, size)
  const tiles = Array.from({ length: columns * rows }, (_, cell) => ({ layers: [sourceLayer(meta.id, cell)] }))
  return { columns, sources: [meta], tiles, proxies: {} }
}

export function emptyTileSet(columns: number): TileSetModel {
  return { columns, sources: [], tiles: padded([], columns), proxies: {} }
}

/** Index after the last tile that draws anything; appended tiles start here. */
export function usedTileCount(model: TileSetModel): number {
  for (let index = model.tiles.length - 1; index >= 0; index--) {
    if (model.tiles[index].layers.length || model.proxies[index] !== undefined) return index + 1
  }
  return 0
}

/** Append definitions after the last used tile; returns the first new index, or an error at the size limit. */
export function appendTiles(model: TileSetModel, definitions: readonly TileDefinition[], size: TileSize): { model: TileSetModel; first: number } | TileSetError {
  const first = usedTileCount(model)
  if (first + definitions.length > maxTileCount(model.columns, size)) return 'tileLimit'
  const head = model.tiles.slice(0, first)
  return { model: { ...model, tiles: padded([...head, ...definitions], model.columns) }, first }
}

export function cutoffLimit(size: TileSize, edge: TileEdge): number {
  return (edge === 'up' || edge === 'down' ? size.tileHeight : size.tileWidth) - 1
}

/** Clamp a layer to what the tile size allows: quarter turns need square tiles, cutoffs stay inside the tile. */
export function normalizedLayer(layer: TileSourceLayer, size: TileSize): TileSourceLayer {
  const square = size.tileWidth === size.tileHeight
  const rotation = square || layer.rotation === 0 || layer.rotation === 180 ? layer.rotation : 0
  const cutoff = Object.fromEntries(TILE_EDGES.map(edge => {
    const value = Math.round(layer.cutoff[edge])
    return [edge, Math.min(cutoffLimit(size, edge), Math.max(0, Number.isFinite(value) ? value : 0))]
  })) as Record<TileEdge, number>
  return { ...layer, rotation, cutoff }
}

function withTile(model: TileSetModel, tile: number, update: (definition: TileDefinition) => TileDefinition): TileSetModel {
  if (tile < 0 || tile >= model.tiles.length) return model
  return { ...model, tiles: model.tiles.map((definition, index) => index === tile ? update(definition) : definition) }
}

export function updateTileLayer(model: TileSetModel, tile: number, index: number, patch: Partial<TileSourceLayer>, size: TileSize): TileSetModel {
  return withTile(model, tile, definition => ({
    layers: definition.layers.map((layer, at) => at === index ? normalizedLayer({ ...layer, ...patch }, size) : layer),
  }))
}

export function addTileLayer(model: TileSetModel, tile: number, layer: TileSourceLayer): TileSetModel | TileSetError {
  if (model.tiles[tile]?.layers.length >= TILE_MAX_COMPOSITE_LAYERS) return 'layerLimit'
  return withTile(model, tile, definition => ({ layers: [...definition.layers, layer] }))
}

export function removeTileLayer(model: TileSetModel, tile: number, index: number): TileSetModel {
  return withTile(model, tile, definition => ({ layers: definition.layers.filter((_, at) => at !== index) }))
}

export function moveTileLayer(model: TileSetModel, tile: number, index: number, delta: number): TileSetModel {
  return withTile(model, tile, definition => {
    const to = index + delta
    if (to < 0 || to >= definition.layers.length) return definition
    const layers = [...definition.layers]
    const [moved] = layers.splice(index, 1)
    layers.splice(to, 0, moved)
    return { layers }
  })
}

/** Copy of a tile's source settings (all layers) for Copy Source / Paste Source. */
export function copyTileSource(model: TileSetModel, tile: number): TileDefinition | undefined {
  const definition = model.tiles[tile]
  return definition && { layers: definition.layers.map(layer => ({ ...layer, cutoff: { ...layer.cutoff } })) }
}

export function pasteTileSource(model: TileSetModel, tile: number, clip: TileDefinition, size: TileSize): TileSetModel {
  const known = new Set(model.sources.map(source => source.id))
  const layers = clip.layers.filter(layer => known.has(layer.source)).map(layer => normalizedLayer(layer, size))
  return withTile(model, tile, () => ({ layers }))
}

export function proxyTarget(model: TileSetModel, tile: number): number | undefined {
  return model.proxies[tile]
}

/** Make `alias` always show `target`. Proxies never chain: a target cannot be an alias, nor an alias a target. */
export function setProxy(model: TileSetModel, alias: number, target: number): TileSetModel | TileSetError {
  if (alias === target) return 'proxySelf'
  const targets = new Set(Object.values(model.proxies))
  if (model.proxies[target] !== undefined || targets.has(alias)) return 'proxyChain'
  if (alias < 0 || target < 0 || alias >= model.tiles.length || target >= model.tiles.length) return model
  return { ...model, proxies: { ...model.proxies, [alias]: target } }
}

export function clearProxy(model: TileSetModel, alias: number): TileSetModel {
  if (model.proxies[alias] === undefined) return model
  const proxies: Record<number, number> = { ...model.proxies }
  delete proxies[alias]
  return { ...model, proxies }
}

export function sourceInUse(model: TileSetModel, id: string): boolean {
  return model.tiles.some(definition => definition.layers.some(layer => layer.source === id))
}

export function addSource(model: TileSetModel, meta: TileSourceMeta): TileSetModel | TileSetError {
  if (model.sources.length >= TILE_MAP_MAX_SOURCES) return 'sourceLimit'
  return { ...model, sources: [...model.sources, meta] }
}

export function removeSource(model: TileSetModel, id: string): TileSetModel | TileSetError {
  if (sourceInUse(model, id)) return 'sourceInUse'
  if (model.sources.length <= 1) return 'lastSource'
  return { ...model, sources: model.sources.filter(source => source.id !== id) }
}

/** Swap a source's image; layers that point past the new image's cells are dropped. */
export function replaceSource(model: TileSetModel, meta: TileSourceMeta, size: TileSize): TileSetModel {
  const cells = sourceCellCount(meta, size)
  return {
    ...model,
    sources: model.sources.map(source => source.id === meta.id ? meta : source),
    tiles: model.tiles.map(definition => {
      const layers = definition.layers.filter(layer => layer.source !== meta.id || layer.cell < cells)
      return layers.length === definition.layers.length ? definition : { layers }
    }),
  }
}

export function isTileSetError(value: unknown): value is TileSetError {
  return typeof value === 'string'
}
