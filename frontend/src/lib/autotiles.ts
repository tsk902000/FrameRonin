import { decodeBoundedRaster } from './rasterDimensions'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'

export type AutoRule = 'terrain16' | 'terrain47' | 'wall16' | 'wang16'

export function isAutoRule(value: unknown): value is AutoRule {
  return value === 'terrain16' || value === 'terrain47' || value === 'wall16' || value === 'wang16'
}

export const directionBits = { N: 1, E: 2, S: 4, W: 8, NE: 16, SE: 32, SW: 64, NW: 128 } as const
/** Corner bits of the Wang 16 rule. A set bit means that corner belongs to the painted (base) terrain. */
export const cornerBits = { NE: 1, SE: 2, SW: 4, NW: 8 } as const
const corners = [[1, 2, 16], [2, 4, 32], [4, 8, 64], [8, 1, 128]] as const

function gated(mask: number) {
  let result = mask & 15
  for (const [a, b, corner] of corners) if ((mask & a) && (mask & b)) result |= mask & corner
  return result
}

const cardinalMasks = Array.from({ length: 16 }, (_, mask) => mask)
const blobMasks = Array.from({ length: 256 }, (_, mask) => mask).filter(mask => gated(mask) === mask)

export interface RuleLayout {
  columns: number
  rows: number
  masks: number[]
}

export function ruleLayout(rule: AutoRule): RuleLayout {
  return rule === 'terrain47' ? { columns: 8, rows: 6, masks: blobMasks } : { columns: 4, rows: 4, masks: cardinalMasks }
}

function wangMask(vertices: readonly number[], columns: number, x: number, y: number) {
  const stride = columns + 1
  const at = (vx: number, vy: number) => vertices[vy * stride + vx] ? 1 : 0
  return at(x + 1, y) * cornerBits.NE | at(x + 1, y + 1) * cornerBits.SE | at(x, y + 1) * cornerBits.SW | at(x, y) * cornerBits.NW
}

/** Derive the vertex terrain grid ((columns + 1) × (rows + 1)) from painted Wang 16 cells. */
export function wangVertices(cells: readonly number[], columns: number): number[] {
  const rows = Math.ceil(cells.length / columns)
  const stride = columns + 1
  const vertices = Array<number>(stride * (rows + 1)).fill(0)
  cells.forEach((tile, index) => {
    if (tile <= 0) return
    const x = index % columns, y = Math.floor(index / columns)
    if (tile & cornerBits.NE) vertices[y * stride + x + 1] = 1
    if (tile & cornerBits.SE) vertices[(y + 1) * stride + x + 1] = 1
    if (tile & cornerBits.SW) vertices[(y + 1) * stride + x] = 1
    if (tile & cornerBits.NW) vertices[y * stride + x] = 1
  })
  return vertices
}

/** Wang 16 tile without base corners; in a two-terrain relation it is the pure border tile. */
const WANG_EMPTY_MASK = 0

/**
 * Rebuild Wang 16 cells from vertex terrain. A cell without base corners keeps an explicit
 * border tile (0) when it had one, unless `override` says what that cell becomes. With a
 * two-terrain relation (`fill` defined) every painted cell that loses its last base corner
 * falls back to the border tile instead of becoming empty.
 */
export function wangCells(previous: readonly number[], vertices: readonly number[], columns: number,
  override?: ReadonlyMap<number, number>, fill?: number): number[] {
  return previous.map((tile, index) => {
    const mask = wangMask(vertices, columns, index % columns, Math.floor(index / columns))
    if (mask > 0) return mask
    const forced = override?.get(index)
    if (forced !== undefined) return forced
    if (tile === WANG_EMPTY_MASK) return WANG_EMPTY_MASK
    return fill !== undefined && tile >= 0 ? WANG_EMPTY_MASK : -1
  })
}

/** Proxy tile → the rule tile it stands for (it keeps its own pixels but autotiles as the target). */
export type TileAlias = Readonly<Record<number, number>>

/**
 * Recompute autotile indices from occupancy. `fill` marks an explicit second-terrain tile
 * (for example the pure border tile of a generated blob set); it counts as empty for neighbours.
 * A proxy cell (`alias`) counts as its target and stays in place while the target still fits.
 */
export function retile(cells: number[], columns: number, rule: AutoRule, fill?: number, alias?: TileAlias): number[] {
  const target = (cell: number) => alias?.[cell] ?? cell
  const keep = (cell: number, tile: number) => alias?.[cell] === tile ? cell : tile
  if (rule === 'wang16') {
    const resolved = alias ? cells.map(target) : cells
    const next = wangCells(resolved, wangVertices(resolved, columns), columns, undefined, fill)
    return alias ? next.map((tile, index) => keep(cells[index], tile)) : next
  }
  const has = (x: number, y: number) => {
    if (x < 0 || x >= columns || y < 0) return false
    const cell = cells[y * columns + x]
    return cell >= 0 && target(cell) !== fill
  }
  const { masks } = ruleLayout(rule)
  return cells.map((cell, index) => {
    if (cell < 0) return -1
    if (fill !== undefined && target(cell) === fill) return cell
    const x = index % columns, y = Math.floor(index / columns)
    let mask = +has(x,y-1) | (+has(x+1,y) << 1) | (+has(x,y+1) << 2) | (+has(x-1,y) << 3)
    if (rule === 'terrain47') {
      mask |= (+has(x+1,y-1) << 4) | (+has(x+1,y+1) << 5) | (+has(x-1,y+1) << 6) | (+has(x-1,y-1) << 7)
      mask = gated(mask)
    }
    return keep(cell, masks.indexOf(mask))
  })
}

export function atlasMapping(rule: AutoRule, tileWidth: number, tileHeight: number) {
  const { columns, rows, masks } = ruleLayout(rule)
  const bits: Record<string, number> = rule === 'wang16' ? cornerBits : directionBits
  return { version: 1, rule, tileWidth, tileHeight, columns, rows, directionBits: bits, tiles: masks.map((mask, index) => ({
    index, mask, column: index % columns, row: Math.floor(index / columns),
    neighbors: Object.entries(bits).filter(([, bit]) => mask & bit).map(([name]) => name),
  })) }
}

/**
 * Bilinear corner field: a pixel belongs to the base terrain when its interpolated value is at least one half.
 * The first and last pixel of a row sample the tile edge itself, so neighbouring tiles that share two corners
 * classify their touching pixel columns identically.
 */
export function wangInside(mask: number, width: number, height: number): (px: number, py: number) => boolean {
  const ne = mask & cornerBits.NE ? 1 : 0, se = mask & cornerBits.SE ? 1 : 0
  const sw = mask & cornerBits.SW ? 1 : 0, nw = mask & cornerBits.NW ? 1 : 0
  return (px, py) => {
    const u = width > 1 ? Math.min(1, Math.max(0, px / (width - 1))) : 0.5
    const v = height > 1 ? Math.min(1, Math.max(0, py / (height - 1))) : 0.5
    return nw * (1 - u) * (1 - v) + ne * u * (1 - v) + sw * (1 - u) * v + se * u * v >= 0.5
  }
}

function clearOutside(ctx: CanvasRenderingContext2D, inside: (px: number, py: number) => boolean,
  x: number, y: number, width: number, height: number) {
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    if (!inside(px, py)) ctx.clearRect(x + px, y + py, 1, 1)
  }
}

// Construct each variant from the same texture so artwork follows the deterministic mask order.
export async function textureAtlas(file: File, rule: AutoRule, width: number, height: number) {
  const texture = await decodeBoundedRaster(file, TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS)
  try {
    const { columns, rows, masks } = ruleLayout(rule)
    const atlas = document.createElement('canvas')
    atlas.width = columns * width
    atlas.height = rows * height
    const ctx = atlas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    const edgeX = width < 3 ? 0 : Math.max(1, Math.floor(width / 6))
    const edgeY = height < 3 ? 0 : Math.max(1, Math.floor(height / 6))
    masks.forEach((mask, index) => {
      const x = index % columns * width, y = Math.floor(index / columns) * height
      if (rule === 'wang16') {
        ctx.drawImage(texture, x, y, width, height)
        clearOutside(ctx, wangInside(mask, width, height), x, y, width, height)
        return
      }
      const left = mask & 8 ? 0 : edgeX, top = mask & 1 ? 0 : edgeY
      const right = mask & 2 ? width : width-edgeX, bottom = mask & 4 ? height : height-edgeY
      ctx.save()
      ctx.beginPath()
      ctx.rect(x+left,y+top,right-left,bottom-top)
      ctx.clip()
      ctx.drawImage(texture, x, y, width, height)
      if (!(mask & 4) && rule === 'wall16') {
        ctx.fillStyle = 'rgba(0,0,0,.4)'
        ctx.fillRect(x,y+bottom-edgeY,width,edgeY)
      }
      if (rule === 'terrain47') {
        for (const [a,b,corner] of corners) {
          if ((mask & a) && (mask & b) && !(mask & corner)) {
            ctx.clearRect(x+((a|b)&2 ? width-edgeX : 0), y+((a|b)&4 ? height-edgeY : 0),edgeX,edgeY)
          }
        }
      }
      ctx.restore()
    })
    const blob = await new Promise<Blob>((resolve,reject) => atlas.toBlob(b => b ? resolve(b) : reject(Error('PNG')), 'image/png'))
    return new File([blob], rule + '.png', { type:'image/png' })
  } finally { texture.close() }
}
