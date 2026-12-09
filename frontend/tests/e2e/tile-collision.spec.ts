/**
 * Tile map collision: which tiles block characters, by the terrain they show (a transition tile only along its band
 * of a solid terrain) or by being marked solid; how the Godot, Unity and Tiled exports carry it; and the editor's
 * Collision panel, map overlay, undo and project files.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

type Rect = [number, number, number, number]
const LIB = '/src/lib/'

/** A two-terrain relation at atlas offset 0, as the border builder places it. */
const relation = (kind: 'blob' | 'wang', base = 'grass', border = 'water', edge = 25) => ({
  id: `rel-${kind}-${base}-${border}`, kind, base, border, offset: 0, edge, style: 'straight', outline: false,
  fill: kind === 'blob' ? 47 : 0, full: kind === 'blob' ? 46 : 15,
})

/** Solid rectangles of one tile of a square tile set (16 px unless given). */
function solids(page: Page, tile: number, terrain: unknown, settings: { solidTerrains: string[]; solidTiles?: number[] }, rule?: string, size = 16): Promise<Rect[]> {
  return page.evaluate(async ({ tile, terrain, settings, rule, size, lib }) => {
    const { tileSolids } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
    return tileSolids(tile, terrain, { solidTiles: [], ...settings }, { tileWidth: size, tileHeight: size }, rule)
  }, { tile, terrain, settings, rule, size, lib: LIB })
}

const N = 1, E = 2, S = 4, NE = 16

test.describe('solid parts of a tile', () => {
  test('nothing blocks by default; a wall rule’s walls do', async ({ page }) => {
    await page.goto('/')
    const defaults = await page.evaluate(async lib => {
      const { collisionOf, defaultCollision } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
      return [defaultCollision(), defaultCollision('terrain47'), defaultCollision('wall16'), collisionOf({ solidTerrains: ['x'], solidTiles: [] }, 'wall16')]
    }, LIB)
    expect(defaults).toEqual([
      { solidTerrains: [], solidTiles: [] }, { solidTerrains: [], solidTiles: [] }, { solidTerrains: ['Wall'], solidTiles: [] },
      { solidTerrains: ['x'], solidTiles: [] },
    ])
  })

  test('stored settings keep only names and tiles that make sense', async ({ page }) => {
    await page.goto('/')
    const read = await page.evaluate(async lib => {
      const { readCollision } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
      return [
        readCollision({ solidTerrains: ['water', 'water', '', 5, 'x'.repeat(65), 'lava'], solidTiles: [7, 3, 3, -1, 2.5, 99, 100] }, 100),
        readCollision(null, 100), readCollision('water', 100), readCollision({}, 100),
        readCollision({ solidTerrains: Array.from({ length: 80 }, (_, index) => `t${index}`), solidTiles: [] }, 10)!.solidTerrains.length,
      ]
    }, LIB)
    expect(read).toEqual([{ solidTerrains: ['water', 'lava'], solidTiles: [3, 7, 99] }, undefined, undefined, { solidTerrains: [], solidTiles: [] }, 64])
  })

  test('a map can mark its rule’s terrain or each terrain of its sets', async ({ page }) => {
    await page.goto('/')
    const names = await page.evaluate(async ({ lib, sets }) => {
      const { terrainNames } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
      return [terrainNames('wall16', []), terrainNames('terrain47', []), terrainNames(undefined, sets), terrainNames(undefined, [])]
    }, { lib: LIB, sets: [relation('blob'), relation('wang', 'sand', 'water'), relation('blob', 'grass', 'dirt')] })
    expect(names).toEqual([['Wall'], ['Terrain'], ['grass', 'water', 'sand', 'dirt'], []])
  })

  test('a tile marked solid blocks as a whole, whatever it shows', async ({ page }) => {
    await page.goto('/')
    expect(await solids(page, 5, undefined, { solidTerrains: [], solidTiles: [5] })).toEqual([[0, 0, 16, 16]])
    expect(await solids(page, 5, { key: 255, relation: relation('blob') }, { solidTerrains: [], solidTiles: [5] })).toEqual([[0, 0, 16, 16]])
    expect(await solids(page, 6, undefined, { solidTerrains: ['water'], solidTiles: [5] })).toEqual([])
  })

  test('grass running north into water: with water solid, everything but the grass strip blocks', async ({ page }) => {
    await page.goto('/')
    // A 25% band on 16 px tiles is 4 px: grass fills the middle and the north side, water the rest.
    expect(await solids(page, 1, { key: N, relation: relation('blob') }, { solidTerrains: ['water'] })).toEqual([[0, 0, 4, 12], [12, 0, 4, 12], [0, 12, 16, 4]])
  })

  test('the same tile with grass solid blocks only along the grass strip', async ({ page }) => {
    await page.goto('/')
    expect(await solids(page, 1, { key: N, relation: relation('blob') }, { solidTerrains: ['grass'] })).toEqual([[4, 0, 8, 12]])
  })

  test('pure tiles, and tiles of two solid or two walkable terrains, block whole or not at all', async ({ page }) => {
    await page.goto('/')
    const blob = relation('blob')
    expect(await solids(page, 47, { key: 'fill', relation: blob }, { solidTerrains: ['water'] })).toEqual([[0, 0, 16, 16]])
    expect(await solids(page, 47, { key: 'fill', relation: blob }, { solidTerrains: ['grass'] })).toEqual([])
    expect(await solids(page, 46, { key: 255, relation: blob }, { solidTerrains: ['water'] })).toEqual([])
    expect(await solids(page, 1, { key: N, relation: blob }, { solidTerrains: ['water', 'grass'] })).toEqual([[0, 0, 16, 16]])
    expect(await solids(page, 1, { key: N, relation: blob }, { solidTerrains: ['dirt'] })).toEqual([])
  })

  test('an inside corner stays water until its diagonal neighbour is grass too', async ({ page }) => {
    await page.goto('/')
    const blob = relation('blob')
    // Grass to the north and east: without the north-east diagonal, that corner is a notch of water.
    expect(await solids(page, 2, { key: N | E, relation: blob }, { solidTerrains: ['grass'] })).toEqual([[4, 0, 8, 4], [4, 4, 12, 8]])
    expect(await solids(page, 3, { key: N | E | NE, relation: blob }, { solidTerrains: ['grass'] })).toEqual([[4, 0, 12, 12]])
  })

  test('a wider band leaves less of the tile to the joined terrain', async ({ page }) => {
    await page.goto('/')
    // A 40% band on 20 px tiles is 8 px.
    expect(await solids(page, 1, { key: N, relation: relation('blob', 'grass', 'water', 40) }, { solidTerrains: ['grass'] }, undefined, 20)).toEqual([[8, 0, 4, 12]])
  })

  test('a Wang tile blocks by corner quadrants', async ({ page }) => {
    await page.goto('/')
    // Corner bits: NE 1, SE 2, SW 4, NW 8. Only the north-east corner is grass.
    expect(await solids(page, 1, { key: 1, relation: relation('wang') }, { solidTerrains: ['water'] })).toEqual([[0, 0, 8, 8], [0, 8, 16, 8]])
    expect(await solids(page, 1, { key: 1, relation: relation('wang') }, { solidTerrains: ['grass'] })).toEqual([[8, 0, 8, 8]])
    expect(await solids(page, 5, { key: 1 | 4, relation: relation('wang') }, { solidTerrains: ['grass'] })).toEqual([[8, 0, 8, 8], [0, 8, 8, 8]])
  })

  test('a wall rule’s straight piece blocks its wall, not the floor beside it', async ({ page }) => {
    await page.goto('/')
    // The rule atlas leaves a band of a sixth of the tile (2 px of 16) on each side the wall does not continue to.
    expect(await solids(page, N | S, { key: N | S }, { solidTerrains: ['Wall'] }, 'wall16')).toEqual([[2, 0, 12, 16]])
    expect(await solids(page, N | S, { key: N | S }, { solidTerrains: [] }, 'wall16')).toEqual([])
    // A four-way rule fills a corner when both its sides continue; the blob rule also needs the diagonal.
    expect(await solids(page, N | E, { key: N | E }, { solidTerrains: ['Terrain'] }, 'terrain16')).toEqual([[2, 0, 14, 14]])
    expect(await solids(page, N | E, { key: N | E }, { solidTerrains: ['Terrain'] }, 'terrain47')).toEqual([[2, 0, 12, 2], [2, 2, 14, 12]])
    expect(await solids(page, 9, { key: N | E | NE }, { solidTerrains: ['Terrain'] }, 'terrain47')).toEqual([[2, 0, 14, 14]])
  })

  test('a Wang rule blocks by quadrants as well', async ({ page }) => {
    await page.goto('/')
    expect(await solids(page, 3, { key: 1 | 2 }, { solidTerrains: ['Terrain'] }, 'wang16')).toEqual([[8, 0, 8, 16]])
  })

  test('tiny tiles never produce empty rectangles', async ({ page }) => {
    await page.goto('/')
    for (const size of [1, 2, 3]) {
      const rects = await solids(page, N, { key: N }, { solidTerrains: ['Wall'] }, 'wall16', size)
      for (const rect of rects) expect(rect[2] * rect[3], `size ${size}`).toBeGreaterThan(0)
    }
    // Two pixels leave no band: the wall fills the tile.
    expect(await solids(page, N, { key: N }, { solidTerrains: ['Wall'] }, 'wall16', 2)).toEqual([[0, 0, 2, 2]])
  })

  test('for every blob mask the rectangles lie inside the tile and never overlap', async ({ page }) => {
    await page.goto('/')
    const problems = await page.evaluate(async lib => {
      const { tileSolids } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
      const blob = { id: 'r', kind: 'blob', base: 'grass', border: 'water', offset: 0, edge: 30, style: 'straight', outline: false, fill: 47, full: 46 }
      const found: string[] = []
      for (let mask = 0; mask < 256; mask++) for (const solid of [['grass'], ['water']]) {
        const rects: number[][] = tileSolids(1, { key: mask, relation: blob }, { solidTerrains: solid, solidTiles: [] }, { tileWidth: 20, tileHeight: 12 })
        const covered = new Set<number>()
        for (const [x, y, w, h] of rects) {
          if (x! < 0 || y! < 0 || x! + w! > 20 || y! + h! > 12 || w! <= 0 || h! <= 0) found.push(`mask ${mask} ${solid}: ${[x, y, w, h]}`)
          for (let py = y!; py < y! + h!; py++) for (let px = x!; px < x! + w!; px++) {
            if (covered.has(py * 20 + px)) found.push(`overlap mask ${mask} ${solid}`)
            covered.add(py * 20 + px)
          }
        }
      }
      return [...new Set(found)].slice(0, 5)
    }, LIB)
    expect(problems).toEqual([])
  })

  test('the grass and water parts of a transition tile add up to the whole tile', async ({ page }) => {
    await page.goto('/')
    const areas = await page.evaluate(async lib => {
      const { tileSolids } = await import(/* @vite-ignore */ lib + 'tileCollision.ts')
      const blob = { id: 'r', kind: 'blob', base: 'grass', border: 'water', offset: 0, edge: 25, style: 'straight', outline: false, fill: 47, full: 46 }
      const area = (rects: number[][]) => rects.reduce((sum, [, , w, h]) => sum + w! * h!, 0)
      const size = { tileWidth: 16, tileHeight: 16 }
      return [1, 3, 7, 19, 31, 255].map(mask => area(tileSolids(1, { key: mask, relation: blob }, { solidTerrains: ['grass'], solidTiles: [] }, size))
        + area(tileSolids(1, { key: mask, relation: blob }, { solidTerrains: ['water'], solidTiles: [] }, size)))
    }, LIB)
    expect(areas).toEqual(Array(6).fill(256))
  })

  test('on an isometric map a tile blocks whole once half of it is solid', async ({ page }) => {
    await page.goto('/')
    const blocks = await page.evaluate(async lib => {
      const { isoBlocks } = await import(/* @vite-ignore */ lib + 'tileExport/shared.ts')
      const grid = { tileWidth: 32, tileHeight: 16 }
      return [isoBlocks([[0, 0, 16, 16]], grid), isoBlocks([[0, 0, 15, 16]], grid), isoBlocks([[0, 0, 32, 16]], grid), isoBlocks([], grid)]
    }, LIB)
    expect(blocks).toEqual([true, false, true, false])
  })
})

/** A map around an atlas of `columns` × `rows` coloured 16 px tiles. */
interface MapSpec {
  columns: number
  rows: number
  rule?: string
  relations?: ReturnType<typeof relation>[]
  layers: { name: string; cells: number[]; visible?: boolean }[]
  mapColumns: number
  collision?: { solidTerrains: string[]; solidTiles: number[] }
  variations?: Record<number, number[]>
  shape?: 'orthogonal' | 'isometric'
  tileHeight?: number
}

function exportMap(page: Page, spec: MapSpec, kind: 'godot' | 'unity' | 'tiled'): Promise<Buffer> {
  return page.evaluate(async ({ spec, kind, lib }) => {
    const [{ tileGodotProject }, { unityTilePackage }, { tiledJsonProject }] = await Promise.all(
      ['tileGodot.ts', 'tileExport/unity.ts', 'tileExport/tiled.ts'].map(name => import(/* @vite-ignore */ lib + name)))
    const tileWidth = 16, tileHeight = spec.tileHeight ?? 16
    const canvas = document.createElement('canvas')
    canvas.width = spec.columns * tileWidth
    canvas.height = spec.rows * tileHeight
    const ctx = canvas.getContext('2d')!
    for (let index = 0; index < spec.columns * spec.rows; index++) {
      ctx.fillStyle = `hsl(${index * 37 % 360}, 60%, 50%)`
      ctx.fillRect(index % spec.columns * tileWidth, Math.floor(index / spec.columns) * tileHeight, tileWidth, tileHeight)
    }
    const atlas = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    const rows = Math.ceil(spec.layers[0]!.cells.length / spec.mapColumns)
    const input = {
      atlas, layout: { columns: spec.columns, rows: spec.rows }, shape: spec.shape ?? 'orthogonal',
      grid: { columns: spec.mapColumns, rows, tileWidth, tileHeight },
      layers: spec.layers.map((layer, index) => ({ id: `l${index}`, name: layer.name, visible: layer.visible ?? true, cells: layer.cells })),
      variations: spec.variations ?? {}, variationWeights: {}, rule: spec.rule, relations: spec.relations ?? [], proxies: {}, props: [], collision: spec.collision,
    }
    const blob: Blob = await { godot: tileGodotProject, unity: unityTilePackage, tiled: tiledJsonProject }[kind](input)
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { spec, kind, lib: LIB }).then(bytes => Buffer.from(bytes))
}

/** Assets of a Unity package by their short path (Sprites/…, Tiles/…, TileMap.prefab), with their .meta. */
function untar(buffer: Buffer) {
  const data = gunzipSync(buffer)
  const files = new Map<string, Buffer>()
  for (let offset = 0; offset + 512 <= data.length;) {
    const name = data.subarray(offset, offset + 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(data.subarray(offset + 124, offset + 136).toString('utf8').replace(/\0.*$/s, '').trim(), 8)
    files.set(name, data.subarray(offset + 512, offset + 512 + size))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  const byPath = new Map<string, { asset: string; meta: string }>()
  for (const [name, value] of files) {
    if (!name.endsWith('/pathname')) continue
    const folder = name.slice(0, -'pathname'.length)
    const path = value.toString().replace(/^.*\/(Sprites|Tiles)\//, '$1/').replace(/^.*\/TileMap\.prefab$/, 'TileMap.prefab')
    byPath.set(path, { asset: files.get(folder + 'asset')!.toString('latin1'), meta: files.get(folder + 'asset.meta')!.toString() })
  }
  return byPath
}

/** A plain 4-tile atlas: tile 1 (the second) marked solid; Ground uses tiles 0 and 1, Decor only tile 3. */
const PLAIN: MapSpec = {
  columns: 4, rows: 1, mapColumns: 4, collision: { solidTerrains: [], solidTiles: [1] },
  layers: [{ name: 'Ground', cells: [0, 1, -1, -1, 0, 0, 1, -1] }, { name: 'Decor', cells: [-1, -1, -1, 3, -1, -1, -1, -1] }],
}
/** A grass-over-water blob set (48 tiles) with water solid. */
const LAKE: MapSpec = {
  columns: 8, rows: 6, mapColumns: 3, relations: [relation('blob')], collision: { solidTerrains: ['water'], solidTiles: [] },
  layers: [{ name: 'Ground', cells: [46, 47, 1, 46, 46, 46] }],
}

test.describe('tile map exports', () => {
  test('Godot: blocking tiles get collision polygons on physics layer 0, measured from the tile centre', async ({ page }, testInfo) => {
    await page.goto('/')
    const bytes = await exportMap(page, LAKE, 'godot')
    await writeFile(testInfo.outputPath('lake-godot.zip'), bytes)
    const tileset = await (await JSZip.loadAsync(bytes)).file('tiles/tileset.tres')!.async('string')
    expect(tileset).toContain('physics_layer_0/collision_layer = 1')
    // The pure water tile (47: column 7, row 5) blocks whole; pure grass (46) not at all.
    expect(tileset).toContain('7:5/0/physics_layer_0/polygon_0/points = PackedVector2Array(-8, -8, 8, -8, 8, 8, -8, 8)')
    expect(tileset).not.toContain('6:5/0/physics_layer_0')
    // Tile 1 (grass running north): water on three sides, three rectangles.
    expect(tileset).toContain('1:0/0/physics_layer_0/polygon_0/points = PackedVector2Array(-8, -8, -4, -8, -4, 4, -8, 4)')
    expect(tileset).toContain('1:0/0/physics_layer_0/polygon_2/points = PackedVector2Array(-8, 4, 8, 4, 8, 8, -8, 8)')
  })

  test('Godot: a map with nothing solid declares no physics layer', async ({ page }) => {
    await page.goto('/')
    const tileset = await (await JSZip.loadAsync(await exportMap(page, { ...LAKE, collision: undefined }, 'godot'))).file('tiles/tileset.tres')!.async('string')
    expect(tileset).not.toContain('physics_layer')
  })

  test('Godot: on an isometric map a mostly solid tile blocks as its diamond', async ({ page }) => {
    await page.goto('/')
    const tileset = await (await JSZip.loadAsync(await exportMap(page, { ...PLAIN, shape: 'isometric', tileHeight: 8 }, 'godot'))).file('tiles/tileset.tres')!.async('string')
    expect(tileset).toContain('1:0/0/physics_layer_0/polygon_0/points = PackedVector2Array(0, -4, 8, 0, 0, 4, -8, 0)')
  })

  test('Unity: only blocking tiles collide, and only layers holding them get a Tilemap collider', async ({ page }) => {
    await page.goto('/')
    const files = untar(await exportMap(page, PLAIN, 'unity'))
    expect(files.get('Tiles/tile_0000.asset')!.asset).toContain('m_ColliderType: 0')
    expect(files.get('Tiles/tile_0001.asset')!.asset).toContain('m_ColliderType: 2')
    expect(files.get('Tiles/tile_0003.asset')!.asset).toContain('m_ColliderType: 0')
    const prefab = files.get('TileMap.prefab')!.asset
    expect(prefab.match(/^TilemapCollider2D:$/gm)).toHaveLength(1)
    // The collider belongs to the Ground layer's game object (id 1000), not to Decor (1010).
    expect(prefab).toMatch(/--- !u!19719996 &1004\nTilemapCollider2D:\n {2}m_ObjectHideFlags: 0\n {2}m_GameObject: \{fileID: 1000\}/)
    expect(prefab).toMatch(/--- !u!1 &1000\nGameObject:[\s\S]*?- component: \{fileID: 1004\}/)
  })

  test('Unity: a tile that blocks in part carries those parts as its sprite’s physics shape', async ({ page }) => {
    await page.goto('/')
    const files = untar(await exportMap(page, LAKE, 'unity'))
    expect(files.get('Tiles/tile_0047.asset')!.asset).toContain('m_ColliderType: 2')
    expect(files.get('Tiles/tile_0046.asset')!.asset).toContain('m_ColliderType: 0')
    expect(files.get('Tiles/tile_0001.asset')!.asset).toContain('m_ColliderType: 1')
    const meta = files.get('Sprites/tile_0001.png')!.meta
    // Three rectangles from the sprite's centre, y up: the west and east strips and the south band.
    expect(meta).toContain('    physicsShape:\n    - - {x: -8, y: 8}\n      - {x: -4, y: 8}\n      - {x: -4, y: -4}\n      - {x: -8, y: -4}')
    expect(meta.match(/^ {4}- - /gm)).toHaveLength(3)
    expect(files.get('Sprites/tile_0047.png')!.meta).not.toContain('physicsShape')
  })

  test('Unity: nothing collides on a map with nothing solid, and no layer gets a collider', async ({ page }) => {
    await page.goto('/')
    const files = untar(await exportMap(page, { ...PLAIN, collision: undefined }, 'unity'))
    for (const tile of ['0000', '0001', '0002', '0003']) expect(files.get(`Tiles/tile_${tile}.asset`)!.asset).toContain('m_ColliderType: 0')
    expect(files.get('TileMap.prefab')!.asset).not.toContain('TilemapCollider2D')
  })

  test('Unity: variations of a solid tile block too', async ({ page }) => {
    await page.goto('/')
    const files = untar(await exportMap(page, { ...PLAIN, variations: { 1: [2] } }, 'unity'))
    expect(files.get('Tiles/tile_0002.asset')!.asset).toContain('m_ColliderType: 2')
  })

  test('Unity: on an isometric map a tile blocks as its whole cell or not at all', async ({ page }) => {
    await page.goto('/')
    const files = untar(await exportMap(page, { ...LAKE, shape: 'isometric', tileHeight: 8 }, 'unity'))
    expect(files.get('Tiles/tile_0047.asset')!.asset).toContain('m_ColliderType: 2')
    expect(files.get('Tiles/tile_0001.asset')!.asset).not.toContain('m_ColliderType: 1')
  })

  test('Tiled: blocking tiles carry a collision object group of rectangles, and the settings travel in the metadata', async ({ page }) => {
    await page.goto('/')
    const tileset = JSON.parse(await (await JSZip.loadAsync(await exportMap(page, LAKE, 'tiled'))).file('tileset.tsj')!.async('string'))
    const byId = new Map<number, { objectgroup: { objects: { x: number; y: number; width: number; height: number }[] } }>(
      tileset.tiles.map((tile: { id: number }) => [tile.id, tile]))
    expect(byId.get(47)!.objectgroup.objects).toEqual([{ id: 1, name: '', type: '', rotation: 0, visible: true, x: 0, y: 0, width: 16, height: 16 }])
    expect(byId.get(1)!.objectgroup.objects.map(({ x, y, width, height }) => [x, y, width, height])).toEqual([[0, 0, 4, 12], [12, 0, 4, 12], [0, 12, 16, 4]])
    expect(byId.has(46)).toBe(false)
    expect(JSON.parse(tileset.properties[0].value).collision).toEqual({ solidTerrains: ['water'], solidTiles: [] })
  })

  test('Tiled: a map with nothing solid has no collision tiles', async ({ page }) => {
    await page.goto('/')
    const tileset = JSON.parse(await (await JSZip.loadAsync(await exportMap(page, { ...PLAIN, collision: undefined }, 'tiled'))).file('tileset.tsj')!.async('string'))
    expect(tileset.tiles).toBeUndefined()
  })
})

/** A PNG atlas of coloured 16 px tiles. */
async function atlasPng(page: Page, columns: number, rows: number): Promise<Buffer> {
  const data = await page.evaluate(({ columns, rows }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * 16
    canvas.height = rows * 16
    const ctx = canvas.getContext('2d')!
    for (let index = 0; index < columns * rows; index++) {
      ctx.fillStyle = `hsl(${index * 47 % 360}, 55%, 45%)`
      ctx.fillRect(index % columns * 16, Math.floor(index / columns) * 16, 16, 16)
    }
    return canvas.toDataURL().split(',')[1]!
  }, { columns, rows })
  return Buffer.from(data, 'base64')
}

async function openPlainMap(page: Page) {
  await page.goto('/tile')
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: await atlasPng(page, 4, 1) })
  await page.getByLabel('Map columns').fill('4')
  await page.getByLabel('Map rows').fill('3')
  const canvas = page.getByLabel('Tile map canvas')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  // Tile 1 at (0, 0), then tile 2 at (1, 0) and (2, 0).
  await canvas.press('Space')
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  for (const key of ['ArrowRight', 'Space', 'ArrowRight', 'Space']) await canvas.press(key)
  return page.getByRole('region', { name: 'Collision' })
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  const result = await pending
  return readFile(await result.path())
}

/** Pixels of the translucent red collision shading on the map's canvases. */
function overlayPixels(page: Page) {
  return page.evaluate(() => {
    let count = 0
    for (const canvas of document.querySelectorAll('canvas')) {
      if (!canvas.width || !canvas.height) continue
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data
      if (!data) continue
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 60 && data[i + 3]! < 160 && data[i]! > 180 && data[i + 1]! < 120) count++
    }
    return count
  })
}

test.describe('collision in the tile map editor', () => {
  test('marking the selected tile solid counts it, shades it on the map and can be undone', async ({ page }) => {
    const panel = await openPlainMap(page)
    await expect(panel.getByRole('status')).toHaveText('Nothing blocks yet: tick a terrain or tile.')
    await panel.getByRole('checkbox', { name: 'Tile 2 blocks as a whole' }).check()
    await expect(panel.getByRole('status')).toHaveText('1 kinds of tile block')
    expect(await overlayPixels(page)).toBe(0)
    await panel.getByRole('switch', { name: 'Show collision on the map' }).click()
    await expect.poll(() => overlayPixels(page)).toBeGreaterThan(50)
    await panel.getByRole('switch', { name: 'Show collision on the map' }).click()
    await expect.poll(() => overlayPixels(page)).toBe(0)
    await page.getByLabel('Tile map canvas').focus()
    await page.keyboard.press('Control+z')
    await expect(panel.getByRole('checkbox', { name: 'Tile 2 blocks as a whole' })).not.toBeChecked()
    await expect(panel.getByRole('status')).toHaveText('Nothing blocks yet: tick a terrain or tile.')
  })

  test('the Unity export from the editor makes only the marked tile solid', async ({ page }) => {
    const panel = await openPlainMap(page)
    await panel.getByRole('checkbox', { name: 'Tile 2 blocks as a whole' }).check()
    const files = untar(await download(page, 'Unity package'))
    expect(files.get('Tiles/tile_0000.asset')!.asset).toContain('m_ColliderType: 0')
    expect(files.get('Tiles/tile_0001.asset')!.asset).toContain('m_ColliderType: 2')
    expect(files.get('TileMap.prefab')!.asset.match(/^TilemapCollider2D:$/gm)).toHaveLength(1)
  })

  test('collision settings are saved in the project file and come back when it is opened', async ({ page }) => {
    const panel = await openPlainMap(page)
    await panel.getByRole('checkbox', { name: 'Tile 2 blocks as a whole' }).check()
    const project = await download(page, 'Save project')
    expect(JSON.parse(project.toString()).collision).toEqual({ solidTerrains: [], solidTiles: [1] })
    await page.goto('/tile')
    await page.getByLabel('Load project').setInputFiles({ name: 'tile-map.json', mimeType: 'application/json', buffer: project })
    const reopened = page.getByRole('region', { name: 'Collision' })
    await expect(reopened.getByRole('status')).toHaveText('1 kinds of tile block')
    await page.getByRole('group', { name: 'Tile palette' }).getByRole('button', { name: 'Tile 2', exact: true }).click()
    await expect(reopened.getByRole('checkbox', { name: 'Tile 2 blocks as a whole' })).toBeChecked()
  })

  test('a project with nothing marked saves no collision settings', async ({ page }) => {
    await openPlainMap(page)
    const project = await download(page, 'Save project')
    expect('collision' in JSON.parse(project.toString())).toBe(false)
  })

  test('a wall map starts with its walls solid', async ({ page }) => {
    await page.goto('/tile?rule=wall16')
    await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'walls.png', mimeType: 'image/png', buffer: await atlasPng(page, 4, 4) })
    const panel = page.getByRole('region', { name: 'Collision' })
    // The link only picks the rule; it takes effect once applied to the atlas.
    await expect(panel.getByRole('checkbox', { name: 'Wall blocks' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Apply rule to current atlas' }).click()
    await expect(panel.getByRole('checkbox', { name: 'Wall blocks' })).toBeChecked()
    // Unticking it is a choice of its own, kept although it differs from the default.
    await panel.getByRole('checkbox', { name: 'Wall blocks' }).uncheck()
    await expect(panel.getByRole('checkbox', { name: 'Wall blocks' })).not.toBeChecked()
  })

  test('the Collision panel is translated', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'zh'))
    await page.goto('/tile')
    await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: await atlasPng(page, 4, 1) })
    const panel = page.getByRole('region', { name: '碰撞' })
    await expect(panel.getByRole('switch', { name: '在地图上显示碰撞' })).toBeVisible()
    await expect(panel.getByRole('status')).toHaveText('目前没有任何阻挡：请勾选地形或图块。')
  })
})
