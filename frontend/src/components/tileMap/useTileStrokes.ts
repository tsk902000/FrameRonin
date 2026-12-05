import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { applyPaint, brushPositions, rectPositions, type PaintAction, type PaintRule, type TileLayer } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { applyStamp, propAnchorOffset, stampPlacements, type TileProp } from '../../lib/tileProps'
import { relationOfTile } from '../../lib/tileTerrain'
import type { Cell, TileTool } from './TileMapCanvas'
import { terrainContext, withCellEdit, type TileDoc } from './tileDoc'
import type { TileHistoryAction } from './tileHistory'
import type { BrushAction } from './TileToolbar'

export interface TileStrokeOptions {
  grid: TileMapGrid
  /** Painting is possible: an atlas is laid out and nothing is loading. */
  ready: boolean
  action: BrushAction
  tool: TileTool
  doc: TileDoc
  selectedTile: number
  brushSize: number
  activeProp?: TileProp
  /** Palette tile the active prop was picked by: the stamp is placed with that tile under the cursor. */
  propAnchor?: number
  activeLayer: TileLayer
  dispatch: Dispatch<TileHistoryAction>
}

export interface TileStrokes {
  cursor: Cell
  setCursor: Dispatch<SetStateAction<Cell>>
  anchor?: Cell
  setAnchor: Dispatch<SetStateAction<Cell | undefined>>
  strokeStart: (cell: Cell) => void
  strokeMove: (cell: Cell) => void
  strokeEnd: () => void
  /** Keyboard activation at the cursor: a brush dab, or a rectangle corner. */
  activate: () => void
  /** Paint every empty cell of the active layer with the selected relation's border terrain. */
  fillBorder: () => void
}

/** Cells on the straight line between two cells (Bresenham), both ends included. */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const cells: Cell[] = []
  const dx = Math.abs(to.x - from.x), dy = -Math.abs(to.y - from.y)
  const sx = from.x < to.x ? 1 : -1, sy = from.y < to.y ? 1 : -1
  let error = dx + dy
  let { x, y } = from
  for (;;) {
    cells.push({ x, y })
    if (x === to.x && y === to.y) return cells
    const doubled = 2 * error
    if (doubled >= dy) { error += dy; x += sx }
    if (doubled <= dx) { error += dx; y += sy }
  }
}

/** How a layer is painted: plain tiles (decoration layers, maps without autotiles), a whole-atlas rule or relation sets. */
export function paintRuleFor(doc: TileDoc, layer: TileLayer): PaintRule {
  if (layer.raw) return { columns: doc.grid.columns }
  if (doc.autoRule) return { columns: doc.grid.columns, rule: doc.autoRule, alias: doc.terrainProxies }
  return { columns: doc.grid.columns, terrain: terrainContext(doc, layer.placements) }
}

function paintActionFor(options: TileStrokeOptions): PaintAction {
  const { action, doc, activeLayer, selectedTile } = options
  if (action === 'erase') return { kind: 'erase' }
  if (action === 'border') return { kind: 'border', relation: relationOfTile(selectedTile, doc.relations, doc.terrainProxies) }
  // On a whole-atlas rule layer painting means terrain, except a proxy tile, which is placed as itself.
  if (doc.autoRule && !activeLayer.raw && doc.terrainProxies[selectedTile] === undefined) return { kind: 'base' }
  return { kind: 'tile', tile: selectedTile }
}

/** Brush, prop stamp and rectangle painting on the active layer, with one undo step per pointer stroke. */
export function useTileStrokes(options: TileStrokeOptions): TileStrokes {
  const { grid, ready, action, tool, brushSize, activeProp, activeLayer, dispatch } = options
  const [cursor, setCursor] = useState<Cell>({ x: 0, y: 0 })
  const [anchor, setAnchor] = useState<Cell>()
  const pointerStroke = useRef(false)
  const lastCell = useRef<Cell | undefined>(undefined)

  function paint(positions: number[], paintAction: PaintAction) {
    if (!positions.length) return
    const target = activeLayer.id
    dispatch({ type: 'edit', update: doc => withCellEdit(doc, target, (cells, layer) => applyPaint(cells, positions, paintAction, paintRuleFor(doc, layer))) })
  }

  function paintCells(positions: number[]) {
    if (ready) paint(positions, paintActionFor(options))
  }

  function stamp(prop: TileProp, cell: Cell) {
    const { dx, dy } = propAnchorOffset(prop, options.propAnchor)
    const x = cell.x - dx, y = cell.y - dy
    const placements = stampPlacements(prop, x, y, grid)
    if (!placements.length) return
    const target = activeLayer.id
    dispatch({ type: 'edit', update: doc => withCellEdit(doc, target, cells => applyStamp(cells, placements),
      { placement: { prop: prop.id, x, y }, positions: placements.map(placement => placement.position) }) })
  }

  /** Brush dabs along the line from the previous cell, so fast strokes leave no gaps; a prop stamps once per cell. */
  function dabLine(from: Cell | undefined, cell: Cell) {
    if (!ready) return
    if (activeProp && action === 'paint') {
      stamp(activeProp, cell)
      return
    }
    const positions = new Set<number>()
    for (const point of from ? lineCells(from, cell) : [cell]) {
      for (const position of brushPositions(point.x, point.y, brushSize, grid)) positions.add(position)
    }
    paintCells([...positions])
  }

  function strokeStart(cell: Cell) {
    if (!ready) return
    pointerStroke.current = true
    if (tool === 'rect') {
      setAnchor(cell)
      return
    }
    dispatch({ type: 'begin' })
    lastCell.current = cell
    dabLine(undefined, cell)
  }

  function strokeMove(cell: Cell) {
    if (!pointerStroke.current || tool !== 'brush') return
    const from = lastCell.current
    if (from && from.x === cell.x && from.y === cell.y) return
    lastCell.current = cell
    dabLine(from, cell)
  }

  function strokeEnd() {
    if (!pointerStroke.current) return
    pointerStroke.current = false
    lastCell.current = undefined
    if (tool === 'brush') {
      dispatch({ type: 'end' })
      return
    }
    if (anchor) paintCells(rectPositions(anchor, cursor, grid))
    setAnchor(undefined)
  }

  function activate() {
    if (tool === 'brush') {
      dabLine(undefined, cursor)
      return
    }
    if (!anchor) {
      setAnchor(cursor)
      return
    }
    paintCells(rectPositions(anchor, cursor, grid))
    setAnchor(undefined)
  }

  function fillBorder() {
    const relation = relationOfTile(options.selectedTile, options.doc.relations, options.doc.terrainProxies)
    const empty = activeLayer.cells.flatMap((cell, index) => cell < 0 ? [index] : [])
    if (relation && empty.length) paint(empty, { kind: 'border', relation })
  }

  return { cursor, setCursor, anchor, setAnchor, strokeStart, strokeMove, strokeEnd, activate, fillBorder }
}
