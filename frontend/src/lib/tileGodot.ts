import JSZip from 'jszip'
import { cornerBits, directionBits } from './autotiles'
import { mapPixelSize, type TileMapShape } from './tileIsometric'
import { declaredTiles, exportLayers, safeNames, terrainKeys, type TerrainKey, type TileExportInput } from './tileExport/shared'

type Direction = keyof typeof directionBits

const SQUARE_PEERING: Record<Direction, string> = {
  N: 'top_side', E: 'right_side', S: 'bottom_side', W: 'left_side',
  NE: 'top_right_corner', SE: 'bottom_right_corner', SW: 'bottom_left_corner', NW: 'top_left_corner',
}
// Diamond-down layout: map +x runs to the bottom right and +y to the bottom left, so the square
// tile's north side becomes the diamond's top-right side and its north-east corner the right corner.
// Godot only accepts these names for TILE_SHAPE_ISOMETRIC.
const ISO_PEERING: Record<Direction, string> = {
  N: 'top_right_side', E: 'bottom_right_side', S: 'bottom_left_side', W: 'top_left_side',
  NE: 'right_corner', SE: 'bottom_corner', SW: 'left_corner', NW: 'top_corner',
}

function peeringNames(shape: TileMapShape): Record<Direction, string> {
  return shape === 'isometric' ? ISO_PEERING : SQUARE_PEERING
}
const TERRAIN_COLORS = ['Color(0.35, 0.8, 0.45, 1)', 'Color(0.72, 0.55, 0.35, 1)']

// Godot 4 TileSet enums: TILE_SHAPE_ISOMETRIC = 1, TILE_LAYOUT_DIAMOND_DOWN = 5.
// Terrain set modes: 0 match corners and sides, 1 match corners, 2 match sides.
function terrainMode(input: TileExportInput) {
  if (input.rule === 'terrain47') return 0
  return input.rule === 'wang16' ? 1 : 2
}

function terrainNames(input: TileExportInput): string[] {
  if (input.relation) return [input.relation.base, input.relation.border]
  return [input.rule === 'wall16' ? 'Wall' : 'Terrain']
}

/** Quote a user-provided name for a Godot text resource; quotes, backslashes and control characters become "_". */
function quoted(text: string) {
  // eslint-disable-next-line no-control-regex
  return '"' + text.replace(/[\\"\u0000-\u001f\u007f]/g, '_') + '"'
}

function terrainLines(tile: string, key: TerrainKey, input: TileExportInput): string[] {
  const twoTerrain = !!input.relation
  const wang = input.rule === 'wang16'
  const bits: Record<string, number> = wang ? cornerBits : directionBits
  const mask = key === 'fill' ? 0 : key
  if (!twoTerrain && mask === 0 && wang) return []
  const count = Object.values(cornerBits).filter(bit => mask & bit).length
  const center = key === 'fill' || (twoTerrain && wang && count < 2) ? 1 : 0
  const lines = [`${tile}/terrain_set = 0`, `${tile}/terrain = ${center}`]
  const names = peeringNames(input.shape)
  for (const [name, bit] of Object.entries(bits)) {
    const peering = `${tile}/terrains_peering_bit/${names[name as Direction]}`
    if (mask & bit) lines.push(`${peering} = 0`)
    else if (twoTerrain) lines.push(`${peering} = 1`)
  }
  return lines
}

function tilesetText(input: TileExportInput): string {
  const { grid, layout } = input
  const size = `Vector2i(${grid.tileWidth}, ${grid.tileHeight})`
  const keys = terrainKeys(input)
  const source = [
    '[gd_resource type="TileSet" load_steps=3 format=3]', '',
    '[ext_resource type="Texture2D" path="res://tiles/atlas.png" id="1"]', '',
    '[sub_resource type="TileSetAtlasSource" id="Atlas"]',
    'texture = ExtResource("1")', `texture_region_size = ${size}`,
  ]
  for (const index of declaredTiles(input)) {
    const tile = `${index % layout.columns}:${Math.floor(index / layout.columns)}/0`
    source.push(`${tile} = 0`)
    const key = keys.get(index)
    if (key !== undefined) source.push(...terrainLines(tile, key, input))
  }
  source.push('', '[resource]')
  if (input.shape === 'isometric') source.push('tile_shape = 1', 'tile_layout = 5')
  source.push(`tile_size = ${size}`)
  if (input.rule) {
    source.push(`terrain_set_0/mode = ${terrainMode(input)}`)
    terrainNames(input).forEach((name, index) => source.push(
      `terrain_set_0/terrain_${index}/name = ${quoted(name)}`, `terrain_set_0/terrain_${index}/color = ${TERRAIN_COLORS[index]}`))
  }
  source.push('sources/0 = SubResource("Atlas")', '')
  return source.join('\n')
}

/** Godot stores a 16-bit format version, then six little-endian 16-bit fields per occupied cell. */
function tileMapData(cells: readonly number[], columns: number, atlasColumns: number) {
  const bytes = [0, 0]
  cells.forEach((tile, index) => {
    if (tile < 0) return
    for (const value of [index % columns, Math.floor(index / columns), 0,
      tile % atlasColumns, Math.floor(tile / atlasColumns), 0]) bytes.push(value & 255, value >> 8)
  })
  return bytes.join(',')
}

function sceneText(input: TileExportInput): string {
  const layers = exportLayers(input)
  const names = safeNames(layers.map(layer => layer.name), 'Layer')
  const offset = input.shape === 'isometric' ? `position = Vector2(${input.grid.rows * input.grid.tileWidth / 2}, 0)` : ''
  const lines = [
    '[gd_scene load_steps=2 format=3]', '',
    '[ext_resource type="TileSet" path="res://tiles/tileset.tres" id="1"]', '',
    '[node name="Map" type="Node2D"]', ...(offset ? [offset] : []), '',
  ]
  layers.forEach((layer, index) => lines.push(
    `[node name=${quoted(names[index])} type="TileMapLayer" parent="."]`,
    ...(layer.visible ? [] : ['visible = false']),
    'texture_filter = 1', 'tile_set = ExtResource("1")',
    `tile_map_data = PackedByteArray(${tileMapData(layer.cells, input.grid.columns, input.layout.columns)})`, '',
  ))
  return lines.join('\n')
}

export async function tileGodotProject(input: TileExportInput): Promise<Blob> {
  const zip = new JSZip()
  zip.file('tiles/tileset.tres', tilesetText(input))
  zip.file('tiles/atlas.png', await input.atlas.arrayBuffer())
  zip.file('tiles/map.tscn', sceneText(input))
  const size = mapPixelSize(input.grid, input.shape)
  zip.file('project.godot', [
    'config_version=5', '', '[application]', 'config/name="FrameRonin Tile Map"',
    'run/main_scene="res://tiles/map.tscn"', 'config/features=PackedStringArray("4.5")',
    '', '[display]', `window/size/viewport_width=${size.width}`,
    `window/size/viewport_height=${size.height}`,
    '', '[rendering]', 'renderer/rendering_method="gl_compatibility"', '',
  ].join('\n'))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
