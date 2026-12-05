import JSZip from 'jszip'
import { directionBits, ruleLayout, type AutoRule } from './autotiles'
import type { TileMapGrid } from './tileMapProject'

const peeringNames = {
  N: 'top_side', E: 'right_side', S: 'bottom_side', W: 'left_side',
  NE: 'top_right_corner', SE: 'bottom_right_corner', SW: 'bottom_left_corner', NW: 'top_left_corner',
} as const

export async function tileGodotProject(atlas: Blob, layout: { columns: number; rows: number },
  grid: TileMapGrid, cells: readonly number[], rule?: AutoRule) {
  const zip = new JSZip()
  const size = `Vector2i(${grid.tileWidth}, ${grid.tileHeight})`
  const masks = rule && ruleLayout(rule).masks
  const source = [
    '[gd_resource type="TileSet" load_steps=3 format=3]', '',
    '[ext_resource type="Texture2D" path="res://tiles/atlas.png" id="1"]', '',
    '[sub_resource type="TileSetAtlasSource" id="Atlas"]',
    'texture = ExtResource("1")', `texture_region_size = ${size}`,
  ]
  for (let index = 0; index < (masks?.length ?? layout.columns * layout.rows); index++) {
    const tile = `${index % layout.columns}:${Math.floor(index / layout.columns)}/0`
    source.push(`${tile} = 0`)
    if (masks) {
      source.push(`${tile}/terrain_set = 0`, `${tile}/terrain = 0`)
      for (const key of Object.keys(directionBits) as (keyof typeof directionBits)[]) {
        if (masks[index] & directionBits[key]) source.push(`${tile}/terrains_peering_bit/${peeringNames[key]} = 0`)
      }
    }
  }
  source.push('', '[resource]', `tile_size = ${size}`)
  if (rule) source.push(`terrain_set_0/mode = ${rule === 'terrain47' ? 0 : 2}`,
    `terrain_set_0/terrain_0/name = "${rule === 'wall16' ? 'Wall' : 'Terrain'}"`,
    'terrain_set_0/terrain_0/color = Color(0.35, 0.8, 0.45, 1)')
  source.push('sources/0 = SubResource("Atlas")', '')
  zip.file('tiles/tileset.tres', source.join('\n'))
  zip.file('tiles/atlas.png', await atlas.arrayBuffer())

  // Godot stores a 16-bit format version, then six little-endian 16-bit fields per occupied cell.
  const bytes = [0, 0]
  cells.forEach((tile, index) => {
    if (tile < 0) return
    for (const value of [index % grid.columns, Math.floor(index / grid.columns), 0,
      tile % layout.columns, Math.floor(tile / layout.columns), 0]) bytes.push(value & 255, value >> 8)
  })
  zip.file('tiles/map.tscn', [
    '[gd_scene load_steps=2 format=3]', '',
    '[ext_resource type="TileSet" path="res://tiles/tileset.tres" id="1"]', '',
    '[node name="Map" type="TileMapLayer"]', 'texture_filter = 1', 'tile_set = ExtResource("1")',
    `tile_map_data = PackedByteArray(${bytes.join(',')})`, '',
  ].join('\n'))
  zip.file('project.godot', [
    'config_version=5', '', '[application]', 'config/name="FrameRonin Tile Map"',
    'run/main_scene="res://tiles/map.tscn"', 'config/features=PackedStringArray("4.5")',
    '', '[display]', `window/size/viewport_width=${grid.columns * grid.tileWidth}`,
    `window/size/viewport_height=${grid.rows * grid.tileHeight}`,
    '', '[rendering]', 'renderer/rendering_method="gl_compatibility"', '',
  ].join('\n'))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
