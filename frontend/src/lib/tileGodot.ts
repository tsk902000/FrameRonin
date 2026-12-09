import JSZip from 'jszip'
import { cornerBits, directionBits } from './autotiles'
import { mapPixelSize, type TileMapShape } from './tileIsometric'
import type { TileRect } from './tileCollision'
import { declaredTiles, exportLayers, isoBlocks, safeNames, terrainKeys, tileCollisions, type TileExportInput, type TileTerrain } from './tileExport/shared'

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
const TERRAIN_COLORS = ['Color(0.35, 0.8, 0.45, 1)', 'Color(0.72, 0.55, 0.35, 1)', 'Color(0.3, 0.55, 0.9, 1)',
  'Color(0.85, 0.8, 0.45, 1)', 'Color(0.6, 0.6, 0.62, 1)', 'Color(0.75, 0.4, 0.6, 1)']

// Godot 4 TileSet enums: TILE_SHAPE_ISOMETRIC = 1, TILE_LAYOUT_DIAMOND_DOWN = 5.
// Terrain set modes: 0 match corners and sides, 1 match corners, 2 match sides.
const MODE_CORNERS_AND_SIDES = 0
const MODE_CORNERS = 1
const MODE_SIDES = 2

/** One Godot terrain set: blob relations share one (corners and sides), Wang relations another (corners). */
interface TerrainSetPlan {
  mode: number
  wang: boolean
  /** Two-terrain sets give every peering bit a terrain; a one-terrain rule leaves unconnected bits empty. */
  twoTerrain: boolean
  names: string[]
}

interface TerrainPlan {
  sets: TerrainSetPlan[]
  /** Terrain set of a tile's terrain info. */
  setOf: (terrain: TileTerrain) => number
}

function ruleMode(rule: TileExportInput['rule']) {
  if (rule === 'terrain47') return MODE_CORNERS_AND_SIDES
  return rule === 'wang16' ? MODE_CORNERS : MODE_SIDES
}

function terrainPlan(input: TileExportInput): TerrainPlan {
  if (input.rule) {
    const set = { mode: ruleMode(input.rule), wang: input.rule === 'wang16', twoTerrain: false, names: [input.rule === 'wall16' ? 'Wall' : 'Terrain'] }
    return { sets: [set], setOf: () => 0 }
  }
  const sets: TerrainSetPlan[] = []
  const byKind = new Map<string, number>()
  for (const relation of input.relations ?? []) {
    let index = byKind.get(relation.kind)
    if (index === undefined) {
      index = sets.length
      byKind.set(relation.kind, index)
      sets.push({ mode: relation.kind === 'blob' ? MODE_CORNERS_AND_SIDES : MODE_CORNERS, wang: relation.kind === 'wang', twoTerrain: true, names: [] })
    }
    for (const name of [relation.base, relation.border]) if (!sets[index].names.includes(name)) sets[index].names.push(name)
  }
  return { sets, setOf: terrain => byKind.get(terrain.relation?.kind ?? '') ?? 0 }
}

/** Quote a user-provided name for a Godot text resource; quotes, backslashes and control characters become "_". */
function quoted(text: string) {
  // eslint-disable-next-line no-control-regex
  return '"' + text.replace(/[\\"\u0000-\u001f\u007f]/g, '_') + '"'
}

function terrainLines(tile: string, terrain: TileTerrain, plan: TerrainPlan, shape: TileMapShape): string[] {
  const setIndex = plan.setOf(terrain)
  const set = plan.sets[setIndex]
  const bits: Record<string, number> = set.wang ? cornerBits : directionBits
  const { key, relation } = terrain
  const mask = key === 'fill' ? 0 : key
  if (!set.twoTerrain && mask === 0 && set.wang) return []
  const base = relation ? set.names.indexOf(relation.base) : 0
  const border = relation ? set.names.indexOf(relation.border) : 1
  const count = Object.values(cornerBits).filter(bit => mask & bit).length
  const center = key === 'fill' || (set.twoTerrain && set.wang && count < 2) ? border : base
  const lines = [`${tile}/terrain_set = ${setIndex}`, `${tile}/terrain = ${center}`]
  const names = peeringNames(shape)
  for (const [name, bit] of Object.entries(bits)) {
    const peering = `${tile}/terrains_peering_bit/${names[name as Direction]}`
    if (mask & bit) lines.push(`${peering} = ${base}`)
    else if (set.twoTerrain) lines.push(`${peering} = ${border}`)
  }
  return lines
}

function terrainSetLines(plan: TerrainPlan): string[] {
  return plan.sets.flatMap((set, setIndex) => [
    `terrain_set_${setIndex}/mode = ${set.mode}`,
    ...set.names.flatMap((name, index) => [
      `terrain_set_${setIndex}/terrain_${index}/name = ${quoted(name)}`,
      `terrain_set_${setIndex}/terrain_${index}/color = ${TERRAIN_COLORS[index % TERRAIN_COLORS.length]}`,
    ]),
  ])
}

/**
 * Collision polygons of one tile on physics layer 0, measured from the tile's centre as Godot does: one rectangle per
 * solid part, or the whole diamond of an isometric tile that is at least half solid.
 */
function physicsLines(tile: string, rects: readonly TileRect[], input: TileExportInput): string[] {
  const { tileWidth: w, tileHeight: h } = input.grid
  const polygons = input.shape === 'isometric'
    ? isoBlocks(rects, input.grid) ? [[0, -h / 2, w / 2, 0, 0, h / 2, -w / 2, 0]] : []
    : rects.map(([x, y, rw, rh]) => {
      const [x0, y0, x1, y1] = [x - w / 2, y - h / 2, x + rw - w / 2, y + rh - h / 2]
      return [x0, y0, x1, y0, x1, y1, x0, y1]
    })
  return polygons.map((points, index) => `${tile}/physics_layer_0/polygon_${index}/points = PackedVector2Array(${points.join(', ')})`)
}

function tilesetText(input: TileExportInput): string {
  const { grid, layout } = input
  const size = `Vector2i(${grid.tileWidth}, ${grid.tileHeight})`
  const keys = terrainKeys(input)
  const plan = terrainPlan(input)
  const solids = tileCollisions(input)
  const source = [
    '[gd_resource type="TileSet" load_steps=3 format=3]', '',
    '[ext_resource type="Texture2D" path="res://tiles/atlas.png" id="1"]', '',
    '[sub_resource type="TileSetAtlasSource" id="Atlas"]',
    'texture = ExtResource("1")', `texture_region_size = ${size}`,
  ]
  for (const index of declaredTiles(input)) {
    const tile = `${index % layout.columns}:${Math.floor(index / layout.columns)}/0`
    source.push(`${tile} = 0`)
    const terrain = keys.get(index)
    if (terrain !== undefined) source.push(...terrainLines(tile, terrain, plan, input.shape))
    const rects = solids.get(index)
    if (rects) source.push(...physicsLines(tile, rects, input))
  }
  source.push('', '[resource]')
  if (input.shape === 'isometric') source.push('tile_shape = 1', 'tile_layout = 5')
  source.push(`tile_size = ${size}`, ...terrainSetLines(plan))
  // One physics layer whenever a tile blocks: a TileMapLayer then collides with bodies on layer 1.
  if (solids.size) source.push('physics_layer_0/collision_layer = 1', 'physics_layer_0/collision_mask = 1')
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
    'config_version=5', '', '[application]', 'config/name="SpriteBook Tile Map"',
    'run/main_scene="res://tiles/map.tscn"', 'config/features=PackedStringArray("4.5")',
    '', '[display]', `window/size/viewport_width=${size.width}`,
    `window/size/viewport_height=${size.height}`,
    '', '[rendering]', 'renderer/rendering_method="gl_compatibility"', '',
  ].join('\n'))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
