import JSZip from 'jszip'
import { cornerBits, type AutoRule } from '../autotiles'
import { collisionOf } from '../tileCollision'
import type { TerrainRelation } from '../tileTerrain'
import { exportLayers, terrainKeys, tileCollisions, type TerrainKey, type TileExportInput, type TileTerrain } from './shared'

const TILED_VERSION = '1.10'
const TILED_EDITOR_VERSION = '1.10.2'
const COLORS = ['#5ac85a', '#b88c59']

type WangType = 'mixed' | 'corner' | 'edge'

function wangType(rule: AutoRule | undefined): WangType {
  if (rule === 'terrain47') return 'mixed'
  return rule === 'wang16' ? 'corner' : 'edge'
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

function ruleWangSet(input: TileExportInput) {
  const type = wangType(input.rule)
  const name = input.rule === 'wall16' ? 'Wall' : 'Terrain'
  const wangtiles = [...terrainKeys(input)]
    .map(([tileid, terrain]) => ({ tileid, wangid: wangId(terrain.key, type, false) }))
    .filter(tile => tile.wangid.some(value => value > 0))
  return { name, type, tile: -1, colors: [{ name, color: COLORS[0], probability: 1, tile: -1 }], wangtiles }
}

/** One wang set per relation: the base terrain is color 1 and the border terrain color 2. */
function relationWangSet(relation: TerrainRelation, keys: Map<number, TileTerrain>) {
  const type = wangType(relation.kind === 'blob' ? 'terrain47' : 'wang16')
  const names = [relation.base, relation.border]
  const wangtiles = [...keys]
    .filter(([, terrain]) => terrain.relation === relation)
    .map(([tileid, terrain]) => ({ tileid, wangid: wangId(terrain.key, type, true) }))
  return {
    name: names.join(' / '), type, tile: relation.full,
    colors: names.map((name, index) => ({ name, color: COLORS[index], probability: 1, tile: index === 0 ? relation.full : relation.fill })),
    wangtiles,
  }
}

function wangSets(input: TileExportInput) {
  if (input.rule) return [ruleWangSet(input)]
  const keys = terrainKeys(input)
  return (input.relations ?? []).map(relation => relationWangSet(relation, keys))
}

function metadata(input: TileExportInput) {
  return JSON.stringify({
    generator: 'SpriteBook', rule: input.rule ?? null, relations: input.relations ?? [], proxies: input.proxies ?? {},
    variations: input.variations, variationWeights: input.variationWeights ?? {}, collision: collisionOf(input.collision, input.rule),
  })
}

/**
 * Tiles that block, each with a collision object group as Tiled's collision editor makes it: one rectangle per solid
 * part, in the tile's pixels. Importers that read Tiled collision (Godot, Phaser, LDtk and others) take it from here.
 */
function collisionTiles(input: TileExportInput) {
  return [...tileCollisions(input)].map(([id, rects]) => ({
    id,
    objectgroup: {
      draworder: 'index', id: 1, name: '', opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0,
      objects: rects.map(([x, y, width, height], index) => ({ id: index + 1, name: '', type: '', rotation: 0, visible: true, x, y, width, height })),
    },
  }))
}

function tilesetJson(input: TileExportInput, imageSize: { width: number; height: number }) {
  const { grid, layout } = input
  const sets = wangSets(input)
  const tiles = collisionTiles(input)
  return {
    type: 'tileset', version: TILED_VERSION, tiledversion: TILED_EDITOR_VERSION, name: 'tileset',
    image: 'atlas.png', imagewidth: imageSize.width, imageheight: imageSize.height,
    tilewidth: grid.tileWidth, tileheight: grid.tileHeight, tilecount: layout.columns * layout.rows,
    columns: layout.columns, margin: 0, spacing: 0,
    ...(sets.length ? { wangsets: sets } : {}),
    ...(tiles.length ? { tiles } : {}),
    properties: [{ name: 'spritebook', type: 'string', value: metadata(input) }],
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
    properties: [{ name: 'spritebook', type: 'string', value: metadata(input) }],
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
