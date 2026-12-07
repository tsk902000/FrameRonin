import JSZip from 'jszip'
import { mapPixelSize } from '../tileIsometric'
import { exportLayers, safeNames, type TileExportInput } from './shared'

const LAYER_Z_STEP = 0.05

function tilesource(input: TileExportInput) {
  return [
    'image: "/tiles/atlas.png"',
    `tile_width: ${input.grid.tileWidth}`,
    `tile_height: ${input.grid.tileHeight}`,
    'tile_margin: 0',
    'tile_spacing: 0',
    'collision: ""',
    'material_tag: "tile"',
    'collision_groups: "default"',
    'extrude_borders: 2',
    'inner_padding: 0',
    'sprite_trim_mode: SPRITE_TRIM_MODE_OFF',
    '',
  ].join('\n')
}

/** Defold tile maps are y-up and tile indices in the file are zero-based. */
function tilemap(input: TileExportInput) {
  const { columns, rows } = input.grid
  const layers = exportLayers(input)
  const ids = safeNames(layers.map(layer => layer.name), 'layer', { ascii: true }).map(name => name.replace(/\s+/g, '_'))
  const lines = ['tile_set: "/tiles/tileset.tilesource"']
  layers.forEach((layer, index) => {
    lines.push('layers {', `  id: "${ids[index]}"`, `  z: ${(index * LAYER_Z_STEP).toFixed(2)}`, `  is_visible: ${layer.visible ? 1 : 0}`)
    layer.cells.forEach((tile, cell) => {
      if (tile < 0) return
      const x = cell % columns, y = rows - 1 - Math.floor(cell / columns)
      lines.push('  cell {', `    x: ${x}`, `    y: ${y}`, `    tile: ${tile}`, '    h_flip: 0', '    v_flip: 0', '    rotate90: 0', '  }')
    })
    lines.push('}')
  })
  lines.push('material: "/builtins/materials/tile_map.material"', 'blend_mode: BLEND_MODE_ALPHA', '')
  return lines.join('\n')
}

function collection() {
  const component = 'components {\\n  id: \\"tilemap\\"\\n  component: \\"/tiles/map.tilemap\\"\\n}\\n'
  return [
    'name: "main"',
    'scale_along_z: 0',
    'embedded_instances {',
    '  id: "map"',
    `  data: "${component}"`,
    '  position {', '    x: 0.0', '    y: 0.0', '    z: 0.0', '  }',
    '  rotation {', '    x: 0.0', '    y: 0.0', '    z: 0.0', '    w: 1.0', '  }',
    '  scale3 {', '    x: 1.0', '    y: 1.0', '    z: 1.0', '  }',
    '}',
    '',
  ].join('\n')
}

/** Defold project with a tile source, a tile map (one layer per map layer) and a bootstrap collection. Orthographic only. */
export async function defoldProject(input: TileExportInput): Promise<Blob> {
  if (input.shape !== 'orthogonal') throw new Error('DEFOLD_ORTHOGONAL_ONLY')
  const size = mapPixelSize(input.grid, input.shape)
  const zip = new JSZip()
  zip.file('tiles/atlas.png', await input.atlas.arrayBuffer())
  zip.file('tiles/tileset.tilesource', tilesource(input))
  zip.file('tiles/map.tilemap', tilemap(input))
  zip.file('main/main.collection', collection())
  zip.file('game.project', [
    '[project]', 'title = SpriteBook Tile Map', '',
    '[bootstrap]', 'main_collection = /main/main.collectionc', '',
    '[display]', `width = ${size.width}`, `height = ${size.height}`, '',
  ].join('\n'))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
