import { retile, type AutoRule } from '../../lib/autotiles'
import type { TileMapShape } from '../../lib/tileIsometric'
import type { TileLayer, TileVariations, TileVariationWeights } from '../../lib/tileLayers'
import type { TileMapDocument, TileMapGrid } from '../../lib/tileMapProject'
import {
  coveredCells, placedCells, ringPositions, settlePlacements, TILE_MAP_MAX_PLACEMENTS, type PropPlacement, type TileProp,
} from '../../lib/tileProps'
import type { TileCollisionSettings } from '../../lib/tileCollision'
import type { TileSyncRegion } from '../../lib/tileImageImport'
import { paintPropRing, retileTerrain, type TerrainContext, type TerrainProxies, type TerrainRelation } from '../../lib/tileTerrain'
import type { TileSetState } from './useTileSet'

/**
 * Everything one undo step restores: the map layers and the whole tile set (definitions, decoded source
 * sheets, pixel links), terrain relations and proxies, variations, props and sync regions, plus the grid,
 * shape and plain atlas, so tile set edits and atlas swaps share one history with painting.
 */
export interface TileDoc {
  shape: TileMapShape
  grid: TileMapGrid
  /** The plain atlas while there is no tile set; with one, the shown atlas is baked from it. */
  base?: File
  tileSet?: TileSetState
  autoRule?: AutoRule
  relations: readonly TerrainRelation[]
  terrainProxies: TerrainProxies
  layers: TileLayer[]
  variations: TileVariations
  variationWeights: TileVariationWeights
  props: TileProp[]
  syncRegions: readonly TileSyncRegion[]
  /** Which terrains and tiles block characters; without it, the default for the rule. */
  collision?: TileCollisionSettings
}

export function emptyTileDoc(shape: TileMapShape, grid: TileMapGrid, layers: TileLayer[]): TileDoc {
  return { shape, grid, relations: [], terrainProxies: {}, layers, variations: {}, variationWeights: {}, props: [], syncRegions: [] }
}

/** The saved form of a document (the tile set as source files) for project files and autosave. */
export function savedDocument(doc: TileDoc, activeLayer: string): TileMapDocument {
  const tileSet = doc.tileSet && {
    model: doc.tileSet.model, files: new Map([...doc.tileSet.sources].map(([id, source]) => [id, source.file])),
  }
  // Regions on missing layers or outside the map are never saved (the loader rejects or drops them).
  const syncRegions = doc.syncRegions.filter(region => doc.layers.some(layer => layer.id === region.layer)
    && region.x < doc.grid.columns && region.y < doc.grid.rows)
  return {
    shape: doc.shape, grid: doc.grid, autoRule: doc.autoRule, relations: doc.relations, terrainProxies: doc.terrainProxies,
    layers: doc.layers, activeLayer, variations: doc.variations, variationWeights: doc.variationWeights, props: doc.props,
    tileSet, syncRegions, ...(doc.collision ? { collision: doc.collision } : {}),
  }
}

/** The terrain context for painting one layer: relation sets, proxies and the cells its props cover. */
export function terrainContext(doc: TileDoc, placements?: readonly PropPlacement[]): TerrainContext {
  return { relations: doc.relations, proxies: doc.terrainProxies, covered: coveredCells(placements, doc.props, doc.grid) }
}

/** Recompute autotiles of a non-decoration layer (whole-atlas rule or relation sets). */
export function settleTerrain(doc: TileDoc, cells: readonly number[], placements?: readonly PropPlacement[]): number[] {
  if (doc.autoRule) return retile([...cells], doc.grid.columns, doc.autoRule, undefined, doc.terrainProxies)
  if (!doc.relations.length) return [...cells]
  return retileTerrain(cells, doc.grid.columns, terrainContext(doc, placements))
}

function sameCells(a: readonly number[], b: readonly number[]) {
  return a === b || (a.length === b.length && a.every((value, index) => value === b[index]))
}

function layerWith(layer: TileLayer, cells: number[], placements: readonly PropPlacement[]): TileLayer {
  const base: TileLayer = { id: layer.id, name: layer.name, visible: layer.visible, cells, ...(layer.raw ? { raw: true } : {}) }
  return placements.length ? { ...base, placements } : base
}

export interface StampedProp {
  placement: PropPlacement
  /** Cells the new stamp wrote: an older prop broken by it never gets its background back there. */
  positions: readonly number[]
}

/**
 * A newly stamped prop whose background is a terrain-set tile (Blob 47 or Wang 16) gets that terrain painted in the
 * ring around it, on terrain-set layers only; cells of placed props are never painted.
 */
function withPropRing(doc: TileDoc, cells: number[], placements: readonly PropPlacement[], stamped: StampedProp): number[] {
  const prop = doc.props.find(entry => entry.id === stamped.placement.prop)
  if (prop?.background === undefined || doc.autoRule || !doc.relations.length) return cells
  return paintPropRing(cells, ringPositions(stamped.positions, doc.grid), prop.background, doc.grid.columns,
    terrainContext(doc, placements), placedCells(placements, doc.props, doc.grid))
}

/**
 * Edit one layer's cells, then keep placed props linked (a prop painted over is removed and its background
 * restored) and the autotiles around them consistent. `stamped` records a newly placed prop.
 */
export function withCellEdit(doc: TileDoc, layerId: string, update: (cells: number[], layer: TileLayer) => number[],
  stamped?: StampedProp): TileDoc {
  let changed = false
  const layers = doc.layers.map(layer => {
    if (layer.id !== layerId) return layer
    const cells = update(layer.cells, layer)
    const { placement } = stamped ?? {}
    const added = placement && !layer.placements?.some(entry => entry.prop === placement.prop && entry.x === placement.x && entry.y === placement.y)
      ? placement : undefined
    if (cells === layer.cells && !added) return layer
    const settled = settlePlacements(cells, layer.placements, doc.props, doc.grid, new Set(stamped?.positions ?? []))
    const placements = added ? [...settled.placements, added].slice(-TILE_MAP_MAX_PLACEMENTS) : settled.placements
    const terrain = (settled.broken || added) && !layer.raw ? settleTerrain(doc, settled.cells, placements) : settled.cells
    const retiled = added && stamped && !layer.raw ? withPropRing(doc, terrain, placements, stamped) : terrain
    if (!added && !settled.broken && sameCells(retiled, layer.cells)) return layer
    changed = true
    return layerWith(layer, retiled, placements)
  })
  return changed ? { ...doc, layers } : doc
}
