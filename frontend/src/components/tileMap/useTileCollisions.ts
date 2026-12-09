import { useMemo } from 'react'
import type { TileRect } from '../../lib/tileCollision'
import { tileCollisions } from '../../lib/tileExport/shared'
import type { TileDoc } from './tileDoc'

export interface TileCollisions {
  /** Solid parts by atlas tile, for every tile that blocks somewhere. */
  solids: ReadonlyMap<number, readonly TileRect[]>
  /** Kinds of tile placed on the map that block somewhere. */
  blockingKinds: number
}

/**
 * What blocks on the map: computed again only when the document changes (each edit makes a new one), never on a
 * cursor move.
 */
export function useTileCollisions(doc: TileDoc, layout: { columns: number; rows: number } | null): TileCollisions {
  const columns = layout?.columns ?? 0, rows = layout?.rows ?? 0
  return useMemo(() => {
    if (!columns || !rows) return { solids: new Map(), blockingKinds: 0 }
    const solids = tileCollisions({
      atlas: new Blob(), layout: { columns, rows }, grid: doc.grid, shape: doc.shape, layers: doc.layers, variations: doc.variations,
      rule: doc.autoRule, relations: doc.relations, proxies: doc.terrainProxies, props: doc.props, collision: doc.collision,
    })
    return { solids, blockingKinds: new Set(doc.layers.flatMap(layer => layer.cells.filter(cell => solids.has(cell)))).size }
  }, [doc, columns, rows])
}
