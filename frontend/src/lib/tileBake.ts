import { sourceGrid, type TileSetModel, type TileSize, type TileSourceLayer } from './tileDefinitions'

export type TileSourceImage = ImageBitmap | OffscreenCanvas
export type TileSourceImages = ReadonlyMap<string, TileSourceImage>

type Context2D = OffscreenCanvasRenderingContext2D

function context(canvas: OffscreenCanvas): Context2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.imageSmoothingEnabled = false
  return ctx
}

/** Draw one source layer into the scratch tile: flips first, then the quarter turn, then the edge cutoffs. */
function drawLayer(scratch: Context2D, layer: TileSourceLayer, image: TileSourceImage, size: TileSize) {
  const { tileWidth: w, tileHeight: h } = size
  const { columns, rows } = sourceGrid(image, size)
  if (layer.cell < 0 || layer.cell >= columns * rows) return
  const sx = (layer.cell % columns) * w, sy = Math.floor(layer.cell / columns) * h
  scratch.clearRect(0, 0, w, h)
  scratch.save()
  scratch.translate(w / 2, h / 2)
  scratch.rotate(layer.rotation * Math.PI / 180)
  scratch.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1)
  scratch.drawImage(image, sx, sy, w, h, -w / 2, -h / 2, w, h)
  scratch.restore()
  const { up, right, down, left } = layer.cutoff
  if (up) scratch.clearRect(0, 0, w, up)
  if (down) scratch.clearRect(0, h - down, w, down)
  if (left) scratch.clearRect(0, 0, left, h)
  if (right) scratch.clearRect(w - right, 0, right, h)
}

export interface BakedTileSet {
  canvas: OffscreenCanvas
  columns: number
  rows: number
}

/**
 * Draw every definition into an atlas canvas (row-major, `model.columns` per row). A proxy tile is drawn
 * from its target's definition, so it always shows exactly the target's current pixels.
 */
export function bakeTileSetCanvas(model: TileSetModel, images: TileSourceImages, size: TileSize): BakedTileSet {
  const { tileWidth: w, tileHeight: h } = size
  const rows = Math.max(1, Math.ceil(model.tiles.length / model.columns))
  const canvas = new OffscreenCanvas(model.columns * w, rows * h)
  const ctx = context(canvas)
  const scratchCanvas = new OffscreenCanvas(w, h)
  const scratch = context(scratchCanvas)
  model.tiles.forEach((_, tile) => {
    const definition = model.tiles[model.proxies[tile] ?? tile]
    const x = (tile % model.columns) * w, y = Math.floor(tile / model.columns) * h
    for (const layer of definition?.layers ?? []) {
      const image = images.get(layer.source)
      if (!image) continue
      drawLayer(scratch, layer, image, size)
      ctx.drawImage(scratchCanvas, x, y)
    }
  })
  return { canvas, columns: model.columns, rows }
}

export async function bakeTileSet(model: TileSetModel, images: TileSourceImages, size: TileSize, name = 'tileset.png'): Promise<File> {
  const { canvas } = bakeTileSetCanvas(model, images, size)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return new File([blob], name.replace(/\.[^.]*$/, '') + '.png', { type: 'image/png' })
}

/** Synchronous pixel copy of an already decoded image, owned by the caller. */
export function copyImage(image: TileSourceImage): OffscreenCanvas {
  const canvas = new OffscreenCanvas(image.width, image.height)
  context(canvas).drawImage(image, 0, 0)
  return canvas
}

/** RGBA pixels of an image (or bitmap) for tile comparison. */
export function imagePixels(image: CanvasImageSource & { width: number; height: number }): ImageData {
  const canvas = new OffscreenCanvas(image.width, image.height)
  const ctx = context(canvas)
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, image.width, image.height)
}
