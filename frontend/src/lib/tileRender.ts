import { cellOrigin, mapPixelSize, type TileMapShape } from './tileIsometric'
import { resolvedCells, type TileLayer, type TileVariations, type TileVariationWeights } from './tileLayers'
import { coveredCells, type TileProp } from './tileProps'

interface RenderGrid {
  tileWidth: number
  tileHeight: number
  columns: number
  rows: number
}

export interface TileRenderInput {
  atlas?: CanvasImageSource & { width: number; height: number }
  grid: RenderGrid
  shape: TileMapShape
  layers: readonly TileLayer[]
  variations: TileVariations
  variationWeights?: TileVariationWeights
  /** Props of the placed stamps: a prop's background tile is drawn under its cells, showing through transparent pixels. */
  props?: readonly TileProp[]
}

/** Draw every visible layer bottom-up. Isometric cells are drawn back to front (by x + y). */
export function drawTileLayers(ctx: CanvasRenderingContext2D, input: TileRenderInput): void {
  const { atlas, grid, shape, layers, variations, variationWeights } = input
  const size = mapPixelSize(grid, shape)
  ctx.clearRect(0, 0, size.width, size.height)
  if (!atlas) return
  const atlasColumns = Math.floor(atlas.width / grid.tileWidth)
  const atlasTiles = atlasColumns * Math.floor(atlas.height / grid.tileHeight)
  if (atlasColumns < 1) return
  ctx.imageSmoothingEnabled = false
  const order = drawOrder(grid, shape)
  const draw = (tile: number, index: number) => {
    if (tile < 0 || tile >= atlasTiles) return
    const origin = cellOrigin(index % grid.columns, Math.floor(index / grid.columns), grid, shape)
    ctx.drawImage(atlas, (tile % atlasColumns) * grid.tileWidth, Math.floor(tile / atlasColumns) * grid.tileHeight,
      grid.tileWidth, grid.tileHeight, origin.x, origin.y, grid.tileWidth, grid.tileHeight)
  }
  for (const layer of layers) {
    if (!layer.visible) continue
    const cells = resolvedCells(layer, grid.columns, variations, variationWeights)
    const under = input.props?.length ? coveredCells(layer.placements, input.props, grid) : undefined
    for (const index of order) {
      const background = under?.get(index)
      if (background !== undefined && background !== cells[index]) draw(background, index)
      draw(cells[index], index)
    }
  }
}

function drawOrder(grid: RenderGrid, shape: TileMapShape) {
  const order = Array.from({ length: grid.columns * grid.rows }, (_, index) => index)
  if (shape === 'orthogonal') return order
  const depth = (index: number) => index % grid.columns + Math.floor(index / grid.columns)
  return order.sort((a, b) => depth(a) - depth(b) || a - b)
}
