import JSZip from 'jszip'
import { cornerBits } from '../autotiles'
import { exportLayers, terrainKeys, type TerrainKey, type TileExportInput } from './shared'

const TILED_VERSION = '1.10'
const TILED_EDITOR_VERSION = '1.10.2'
const COLORS = ['#5ac85a', '#b88c59']

type WangType = 'mixed' | 'corner' | 'edge'

function wangType(input: TileExportInput): WangType {
  if (input.rule === 'terrain47') return 'mixed'
  return input.rule === 'wang16' ? 'corner' : 'edge'
}

/** Tiled wangid order: top, top-right, right, bottom-right, bottom, bottom-left, left, top-left. */
function wangId(key: TerrainKey, type: WangType, twoTerrain: boolean): number[] {
  const other = twoTerrain ? 2 : 0
  if (key === 'fill') return type === 'corner' ? [0, 2, 0, 2, 0, 2, 0, 2] : type === 'edge' ? [2, 0, 2, 0, 2, 0, 2, 0] : Array(8).fill(2)
  const pick = (bit: number) => key & bit ? 1 : other
  if (type === 'corner') {
    return [0, pick(cornerBits.NE), 0, pick(cornerBits.SE), 0, pick(cornerBits.SW), 0, pick(cornerBits.NW)]
  }
  if (type === 'edge') return [pick(1), 0, pick(2), 0, pick(4), 0, pick(8), 0]
  return [pick(1), pick(16), pick(2), pick(32), pick(4), pick(64), pick(8), pick(128)]
}

function wangSet(input: TileExportInput) {
  if (!input.rule) return []
  const type = wangType(input)
  const twoTerrain = !!input.relation
  const names = input.relation ? [input.relation.base, input.relation.border] : [input.rule === 'wall16' ? 'Wall' : 'Terrain']
  const full = input.relation?.full ?? -1
  const wangtiles = [...terrainKeys(input)]
    .map(([tileid, key]) => ({ tileid, wangid: wangId(key, type, twoTerrain) }))
    .filter(tile => tile.wangid.some(value => value > 0))
  return [{
    name: names.join(' / '), type, tile: full,
    colors: names.map((name, index) => ({
      name, color: COLORS[index], probability: 1, tile: index === 0 ? full : input.relation?.fill ?? -1,
    })),
    wangtiles,
  }]
}

function metadata(input: TileExportInput) {
  return JSON.stringify({ generator: 'FrameRonin', rule: input.rule ?? null, relation: input.relation ?? null, variations: input.variations })
}

function tilesetJson(input: TileExportInput, imageSize: { width: number; height: number }) {
  const { grid, layout } = input
  return {
    type: 'tileset', version: TILED_VERSION, tiledversion: TILED_EDITOR_VERSION, name: 'tileset',
    image: 'atlas.png', imagewidth: imageSize.width, imageheight: imageSize.height,
    tilewidth: grid.tileWidth, tileheight: grid.tileHeight, tilecount: layout.columns * layout.rows,
    columns: layout.columns, margin: 0, spacing: 0,
    ...(input.rule ? { wangsets: wangSet(input) } : {}),
    properties: [{ name: 'frameronin', type: 'string', value: metadata(input) }],
  }
}

function mapJson(input: TileExportInput) {
  const { grid } = input
  const layers = exportLayers(input)
  return {
    type: 'map', version: TILED_VERSION, tiledversion: TILED_EDITOR_VERSION,
    orientation: input.shape, renderorder: 'right-down',
    width: grid.columns, height: grid.rows, tilewidth: grid.tileWidth, tileheight: grid.tileHeight,
    infinite: false, nextlayerid: layers.length + 1, nextobjectid: 1,
    layers: layers.map((layer, index) => ({
      id: index + 1, name: layer.name, type: 'tilelayer', x: 0, y: 0, width: grid.columns, height: grid.rows,
      opacity: 1, visible: layer.visible, data: layer.cells.map(cell => cell < 0 ? 0 : cell + 1),
    })),
    tilesets: [{ firstgid: 1, source: 'tileset.tsj' }],
    properties: [{ name: 'frameronin', type: 'string', value: metadata(input) }],
  }
}

/** Tiled-compatible map (.tmj) and tileset (.tsj) JSON with wang sets for the autotile rule. */
export async function tiledJsonProject(input: TileExportInput): Promise<Blob> {
  const bitmap = await createImageBitmap(input.atlas)
  const imageSize = { width: bitmap.width, height: bitmap.height }
  bitmap.close()
  const zip = new JSZip()
  zip.file('map.tmj', JSON.stringify(mapJson(input), null, 2))
  zip.file('tileset.tsj', JSON.stringify(tilesetJson(input, imageSize), null, 2))
  zip.file('atlas.png', await input.atlas.arrayBuffer())
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
