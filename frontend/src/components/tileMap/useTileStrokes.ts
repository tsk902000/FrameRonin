import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { AutoRule } from '../../lib/autotiles'
import type { BorderRelation } from '../../lib/tileBorders'
import { applyPaint, brushPositions, rectPositions, type PaintAction, type TileLayer } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { applyStamp, stampPlacements, type TileProp } from '../../lib/tileProps'
import type { Cell, TileTool } from './TileMapCanvas'
import { withLayerCells, type TileHistoryAction } from './tileHistory'
import type { BrushAction } from './TileToolbar'

export interface TileStrokeOptions {
  grid: TileMapGrid
  /** Painting is possible: an atlas is laid out and nothing is loading. */
  ready: boolean
  action: BrushAction
  tool: TileTool
  autoRule?: AutoRule
  relation?: BorderRelation
  selectedTile: number
  brushSize: number
  activeProp?: TileProp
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
  /** Paint every empty cell of the active layer with the relation's border terrain. */
  fillBorder: () => void
}

function paintActionFor(options: TileStrokeOptions): PaintAction {
  const { action, relation, autoRule, selectedTile } = options
  if (action === 'erase') return { kind: 'erase' }
  if (action === 'border' && relation) return { kind: 'border' }
  return autoRule ? { kind: 'base' } : { kind: 'tile', tile: selectedTile }
}

/** Brush, prop stamp and rectangle painting on the active layer, with one undo step per pointer stroke. */
export function useTileStrokes(options: TileStrokeOptions): TileStrokes {
  const { grid, ready, action, tool, autoRule, relation, brushSize, activeProp, activeLayer, dispatch } = options
  const [cursor, setCursor] = useState<Cell>({ x: 0, y: 0 })
  const [anchor, setAnchor] = useState<Cell>()
  const pointerStroke = useRef(false)

  function paint(positions: number[], paintAction: PaintAction) {
    const rule = { columns: grid.columns, rule: autoRule, fill: relation?.fill }
    const target = activeLayer.id
    dispatch({ type: 'apply', update: current => withLayerCells(current, target, cells => applyPaint(cells, positions, paintAction, rule)) })
  }

  function paintCells(positions: number[]) {
    if (ready) paint(positions, paintActionFor(options))
  }

  /** Brush dab at a cell: the active prop is stamped with its top-left corner there, otherwise an N × N brush. */
  function dab(cell: Cell) {
    if (!activeProp || action !== 'paint') {
      paintCells(brushPositions(cell.x, cell.y, brushSize, grid))
      return
    }
    if (!ready) return
    const placements = stampPlacements(activeProp, cell.x, cell.y, grid)
    const target = activeLayer.id
    dispatch({ type: 'apply', update: current => withLayerCells(current, target, cells => applyStamp(cells, placements)) })
  }

  function strokeStart(cell: Cell) {
    if (!ready) return
    pointerStroke.current = true
    if (tool === 'rect') {
      setAnchor(cell)
      return
    }
    dispatch({ type: 'begin' })
    dab(cell)
  }

  function strokeMove(cell: Cell) {
    if (pointerStroke.current && tool === 'brush') dab(cell)
  }

  function strokeEnd() {
    if (!pointerStroke.current) return
    pointerStroke.current = false
    if (tool === 'brush') {
      dispatch({ type: 'end' })
      return
    }
    if (anchor) paintCells(rectPositions(anchor, cursor, grid))
    setAnchor(undefined)
  }

  function activate() {
    if (tool === 'brush') {
      dab(cursor)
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
    const empty = activeLayer.cells.flatMap((cell, index) => cell < 0 ? [index] : [])
    if (relation && empty.length) paint(empty, { kind: 'border' })
  }

  return { cursor, setCursor, anchor, setAnchor, strokeStart, strokeMove, strokeEnd, activate, fillBorder }
}
