import { decodeBoundedRaster } from './rasterDimensions'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from './tileMapLimits'

export type AutoRule = 'terrain16' | 'terrain47' | 'wall16'

export function isAutoRule(value: unknown): value is AutoRule {
  return value === 'terrain16' || value === 'terrain47' || value === 'wall16'
}

export const directionBits = { N: 1, E: 2, S: 4, W: 8, NE: 16, SE: 32, SW: 64, NW: 128 } as const
const corners = [[1, 2, 16], [2, 4, 32], [4, 8, 64], [8, 1, 128]] as const

function gated(mask: number) {
  let result = mask & 15
  for (const [a, b, corner] of corners) if ((mask & a) && (mask & b)) result |= mask & corner
  return result
}

const cardinalMasks = Array.from({ length: 16 }, (_, mask) => mask)
const blobMasks = Array.from({ length: 256 }, (_, mask) => mask).filter(mask => gated(mask) === mask)
export function ruleLayout(rule: AutoRule) {
  return rule === 'terrain47' ? { columns: 8, rows: 6, masks: blobMasks } : { columns: 4, rows: 4, masks: cardinalMasks }
}

export function retile(cells: number[], columns: number, rule: AutoRule) {
  const has = (x: number, y: number) => x >= 0 && x < columns && y >= 0 && cells[y * columns + x] >= 0
  const { masks } = ruleLayout(rule)
  return cells.map((cell, index) => {
    if (cell < 0) return -1
    const x = index % columns, y = Math.floor(index / columns)
    let mask = +has(x,y-1) | (+has(x+1,y) << 1) | (+has(x,y+1) << 2) | (+has(x-1,y) << 3)
    if (rule === 'terrain47') {
      mask |= (+has(x+1,y-1) << 4) | (+has(x+1,y+1) << 5) | (+has(x-1,y+1) << 6) | (+has(x-1,y-1) << 7)
      mask = gated(mask)
    }
    return masks.indexOf(mask)
  })
}

export function atlasMapping(rule: AutoRule, tileWidth: number, tileHeight: number) {
  const { columns, rows, masks } = ruleLayout(rule)
  return { version: 1, rule, tileWidth, tileHeight, columns, rows, directionBits, tiles: masks.map((mask, index) => ({
    index, mask, column: index % columns, row: Math.floor(index / columns),
    neighbors: Object.entries(directionBits).filter(([, bit]) => mask & bit).map(([name]) => name),
  })) }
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
