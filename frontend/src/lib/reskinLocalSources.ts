/** Reskin sources made from atlases produced locally (Max+1, Max+2, NPC 2000 or one-image results). */
import standard from '../../../skills/frameronin-local/assets/hd2d/max-layouts.json'
import { prepareReskinSource, type ReskinSource } from './reskin'
import { rasterDimensions } from './rasterDimensions'

export type LocalResultKind = 'max1' | 'max2' | 'grid'
export const LOCAL_RESULT_KINDS: readonly LocalResultKind[] = ['max1', 'max2', 'grid']
export const LOCAL_GRID_LIMIT = 64
const MAX_BYTES = 20 * 1024 * 1024

export interface LocalGrid { columns: number; rows: number }

/** A sheet another tool hands to Quick Reskin ('Reskin this sheet'); it is added like a local result. */
export interface LocalResultHandoff { file: File; kind: LocalResultKind; grid: LocalGrid }

/** Hand-off for a One Image Max sheet; Quick Reskin checks its size against the standard layout. */
export function maxResultHandoff(file: File, kind: 'max1' | 'max2'): LocalResultHandoff {
  const { columns, rows } = maxAtlasGrid(kind)
  return { file, kind, grid: { columns, rows } }
}

/** Max atlases use the standard layout: fixed 64 px cells and one frame rate for every clip. */
export function maxAtlasGrid(kind: 'max1' | 'max2'): LocalGrid & { width: number; height: number; delay: number } {
  const layout = standard.layouts[kind]
  return {
    width: layout.width, height: layout.height,
    columns: layout.width / standard.cellSize, rows: layout.height / standard.cellSize,
    delay: Math.round(1000 / standard.fps),
  }
}

/** Validate a local result PNG and turn it into a reskin source that keeps the atlas layout cell for cell. */
export async function localResultSource(file: File, kind: LocalResultKind, grid: LocalGrid, remainingFrames: number, maxCell: number): Promise<ReskinSource> {
  if (file.type !== 'image/png' || !file.size || file.size > MAX_BYTES) throw new Error(`${file.name}: PNG up to 20 MiB`)
  if (kind === 'grid') {
    const columns = Math.round(grid.columns), rows = Math.round(grid.rows)
    if (columns < 1 || rows < 1 || columns > LOCAL_GRID_LIMIT || rows > LOCAL_GRID_LIMIT) throw new Error(`Grid: 1–${LOCAL_GRID_LIMIT} columns and rows`)
    return prepareReskinSource(file, columns, rows, remainingFrames, undefined, maxCell)
  }
  const expected = maxAtlasGrid(kind)
  const size = rasterDimensions(await file.arrayBuffer(), file.type)
  if (size.width !== expected.width || size.height !== expected.height) {
    throw new Error(`${file.name}: ${size.width} × ${size.height} px (expected ${expected.width} × ${expected.height} px)`)
  }
  const source = await prepareReskinSource(file, expected.columns, expected.rows, remainingFrames, undefined, maxCell)
  return { ...source, delays: source.delays.map(() => expected.delay) }
}
