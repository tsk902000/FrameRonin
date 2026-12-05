import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { NodeIO } from '@gltf-transform/core'
import JSZip from 'jszip'
import { generateWorld, readWorldRecipe, scaleWorld, worldRecipeJson } from '../../src/lib/godotWorld'
import { WORLD_SLOTS } from '../../src/lib/worldMaterials'
import { footprintDistance } from '../../src/lib/worldSites'
import { MAX_VEGETATION } from '../../src/lib/worldVegetation'
import { BIOMES, HOTSPOT_TYPES, WATER_LAKE, WATER_RIVER, WATER_SEA, type GeneratedWorld } from '../../src/lib/worldTypes'

const cellXZ = (world: GeneratedWorld, i: number) => {
  const side = world.terrain.side, step = world.step, span = world.terrain.span
  return { gx: i % side, gz: Math.floor(i / side), x: (i % side) * step - span / 2, z: Math.floor(i / side) * step - span / 2 }
}

/** Water surface in metres of every carved river cell (the joining cell of a tributary belongs to the main river). */
function riverSurfaces(world: GeneratedWorld): Map<number, number> {
  const surfaces = new Map<number, number>()
  for (const river of world.rivers) {
    river.cells.forEach((c, k) => { if (!(river.outlet === 'river' && k === river.cells.length - 1)) surfaces.set(c, river.points[k].y) })
  }
  return surfaces
}

/** Largest amount (metres) by which a river's water surface stands above one of its dry 8-neighbours, and how many were checked. */
function worstBankGap(world: GeneratedWorld) {
  const { side, heights, relief } = world.terrain
  let worst = -Infinity, checked = 0
  for (const [c, surface] of riverSurfaces(world)) {
    const x = c % side, z = Math.floor(c / side)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, nz = z + dz, n = nz * side + nx
      if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= side || nz >= side || world.water[n]) continue
      checked++
      worst = Math.max(worst, surface - heights[n] * relief)
    }
  }
  return { worst, checked }
}

function decodePng(bytes: Buffer) {
  expect(bytes.readUInt32BE(0)).toBe(0x89504e47)
  let offset = 8, width = 0, height = 0, depth = 0, colorType = 0
  const data: Buffer[] = []
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8)
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; colorType = body[9] }
    if (type === 'IDAT') data.push(body)
    offset += 12 + length
  }
  const channels = colorType === 6 ? 4 : 1, rowBytes = width * channels * depth / 8
  const raw = inflateSync(Buffer.concat(data))
  const rows = Array.from({ length: height }, (_, y) => {
    expect(raw[y * (rowBytes + 1)]).toBe(0)
    return raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1))
  })
  return { width, height, depth, colorType, pixels: Buffer.concat(rows) }
}

test('generates reproducible worlds with climate regions, volcanoes and typed hotspots', () => {
  const world = generateWorld({ seed: 'Ember Isles', climate: 'volcanic' })
  const again = generateWorld({ seed: 'Ember Isles', climate: 'volcanic' })
  expect(again.terrain.heights).toEqual(world.terrain.heights)
  expect(again.hotspots).toEqual(world.hotspots)
  const regions = new Set(Array.from(world.biomes, id => BIOMES[id]))
  expect(regions.size).toBeGreaterThanOrEqual(4)
  expect(regions).toContain('volcano')
  expect(world.hotspots.some(h => h.type === 'landmark' && h.name.startsWith('Mount '))).toBe(true)
  const arid = generateWorld({ seed: 'Ember Isles', climate: 'arid' })
  expect(arid.biomes.filter(id => BIOMES[id] === 'desert').length).toBeGreaterThan(world.biomes.filter(id => BIOMES[id] === 'desert').length)
  const types = new Set(world.hotspots.map(h => h.type))
  expect(types.size).toBeGreaterThanOrEqual(4)
  for (const spot of world.hotspots) {
    expect(HOTSPOT_TYPES).toContain(spot.type)
    expect(spot.name.length).toBeGreaterThan(2)
    for (const value of [spot.score, spot.visibility, spot.access]) { expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1) }
    if (spot.type !== 'lake') expect(world.water[spot.gridZ * world.terrain.side + spot.gridX]).not.toBe(WATER_SEA)
  }
  expect(world.biomeAt(world.sites[0].x, world.sites[0].z)).not.toBe('sea')
})

test('flattens town-sized pads to the configured circle or oriented rectangle', () => {
  for (const pad of [{ padShape: 'circle', padRadius: 16 }, { padShape: 'rect', padRadius: 20, padAspect: 0.6 }] as const) {
    const world = generateWorld({ seed: 'Pad test', siteCount: 4, ...pad })
    expect(world.sites.length).toBeGreaterThanOrEqual(2)
    for (const site of world.sites) {
      expect(site.footprint.width).toBe(pad.padRadius * 2)
      expect(site.footprint.depth).toBeCloseTo(pad.padShape === 'rect' ? pad.padRadius * 2 * pad.padAspect : pad.padRadius * 2, 6)
      expect(site.y).toBeGreaterThan(world.seaLevel)
      let inside = 0
      world.terrain.heights.forEach((h, i) => {
        const { x, z } = cellXZ(world, i)
        if (footprintDistance(site.footprint, x - site.x, z - site.z) > 0) return
        inside++
        expect(h * world.terrain.relief).toBeCloseTo(site.y, 4)
        expect(world.water[i]).toBe(0)
      })
      expect(inside).toBeGreaterThan(Math.PI * (site.footprint.radius / world.step) ** 2 * 0.8)
      expect(world.heightAt(site.x, site.z)).toBeCloseTo(site.y, 4)
    }
  }
})

test('rivers drain downhill over carved beds into an outlet and lakes are level', () => {
  const world = generateWorld({ seed: 'Delta', shape: 'mainland', rivers: 80 })
  expect(world.rivers.length).toBeGreaterThan(2)
  expect(world.lakes.length).toBeGreaterThan(0)
  for (const river of world.rivers) {
    expect(['sea', 'lake', 'edge', 'river']).toContain(river.outlet)
    river.points.forEach((p, k) => { if (k) expect(p.y).toBeLessThanOrEqual(river.points[k - 1].y + 1e-6) })
    river.cells.slice(0, river.outlet === 'river' ? -1 : undefined).forEach((c, k) => {
      expect(world.water[c]).toBe(WATER_RIVER)
      expect(world.terrain.heights[c] * world.terrain.relief).toBeLessThanOrEqual(river.points[k].y + 1e-6)
    })
    const { gx, gz } = cellXZ(world, river.cells[river.cells.length - 1])
    if (river.outlet === 'edge') expect([gx, gz].some(v => v === 0 || v === world.terrain.side - 1)).toBe(true)
  }
  const banks = worstBankGap(world)
  expect(banks.checked).toBeGreaterThan(100)
  expect(banks.worst, 'water surface above a dry bank (m)').toBeLessThanOrEqual(1e-3)
  for (const lake of world.lakes) {
    for (const c of lake.cells) {
      expect(world.water[c]).toBe(WATER_LAKE)
      expect(world.terrain.heights[c] * world.terrain.relief).toBeLessThanOrEqual(lake.level + 1e-4)
    }
  }
})

test('roads join the towns along gentle 8-connected paths that avoid the sea and lakes', () => {
  const world = generateWorld({ seed: 'Jade Coast', siteCount: 5 })
  const side = world.terrain.side
  const parent = new Map(world.sites.map(s => [s.id, s.id]))
  const root = (id: string): string => parent.get(id) === id ? id : root(parent.get(id)!)
  for (const road of world.roads) {
    road.cells.forEach((c, k) => {
      expect([WATER_SEA, WATER_LAKE]).not.toContain(world.water[c])
      if (k) expect(Math.max(Math.abs(c % side - road.cells[k - 1] % side), Math.abs(Math.floor(c / side) - Math.floor(road.cells[k - 1] / side)))).toBe(1)
    })
    const grades = road.points.slice(1).map((p, k) => Math.abs(p.y - road.points[k].y) / Math.hypot(p.x - road.points[k].x, p.z - road.points[k].z))
    expect(grades.reduce((a, b) => a + b, 0) / grades.length).toBeLessThan(0.25)
    if (road.kind === 'main') parent.set(root(road.from), root(road.to))
  }
  expect(world.roads.filter(r => r.kind === 'main').length).toBeGreaterThanOrEqual(world.sites.length - 1)
  expect(new Set(world.sites.map(s => root(s.id))).size).toBe(1)
  expect(world.roads.some(r => r.kind === 'trail')).toBe(true)
  for (const site of world.sites) {
    expect(site.entrances.length).toBeGreaterThan(0)
    for (const e of site.entrances) expect(footprintDistance(site.footprint, e.x - site.x, e.z - site.z)).toBeGreaterThan(0)
  }
})

test('bridges carry one flat deck above the river with gentle ramps, and banks stay above the water', () => {
  const world = generateWorld({ seed: 'Mist ford' })
  const surfaces = riverSurfaces(world)
  const bridges = world.roads.flatMap(road => road.bridges.map(range => ({ road, range })))
  expect(bridges.length).toBeGreaterThan(0)
  for (const { road, range: [a, b] } of bridges) {
    const deck = road.points[a].y
    for (let k = a; k <= b; k++) {
      expect(road.points[k].y).toBeCloseTo(deck, 6)
      expect(deck).toBeGreaterThanOrEqual(world.terrain.heights[road.cells[k]] * world.terrain.relief - 1e-6)
      const surface = surfaces.get(road.cells[k])
      if (surface !== undefined) expect(deck).toBeGreaterThanOrEqual(surface + 1.2 - 1e-6)
    }
    for (let k = Math.max(1, a - 2); k <= Math.min(road.points.length - 1, b + 2); k++) {
      const p = road.points[k], o = road.points[k - 1]
      expect(Math.abs(p.y - o.y) / Math.hypot(p.x - o.x, p.z - o.z), `grade at ${road.id} point ${k}`).toBeLessThan(0.25)
    }
  }
  // Town pads and road corridors are flattened after the rivers; they must not cut a bank below the water.
  expect(worstBankGap(world).worst).toBeLessThanOrEqual(1e-3)
})

test('dense large worlds thin vegetation across the whole map instead of cutting off at the cap', () => {
  const world = generateWorld({ seed: 'Jade Coast', shape: 'mainland', side: 257, span: 1024, density: 100 })
  const { span } = world.terrain
  expect(world.vegetation.length).toBeLessThanOrEqual(MAX_VEGETATION)
  expect(world.vegetation.length).toBeGreaterThan(MAX_VEGETATION * 0.9)
  for (const axis of ['x', 'z'] as const) {
    const values = world.vegetation.map(v => v[axis])
    const reach = (Math.max(...values) - Math.min(...values)) / span
    expect(reach, `vegetation extent along ${axis}`).toBeGreaterThanOrEqual(0.9)
    const farHalf = values.filter(v => v > 0).length / values.length
    expect(farHalf, `share of vegetation in the +${axis} half`).toBeGreaterThan(0.25)
  }
})

test('heightAt interpolates the grid and scaleWorld scales every metric value once', () => {
  const world = generateWorld({ seed: 'Scale', side: 65, span: 256 })
  const { side, heights, relief } = world.terrain
  for (const i of [0, 1234, side * side - 1]) {
    const { x, z } = cellXZ(world, i)
    expect(world.heightAt(x, z)).toBeCloseTo(heights[i] * relief, 4)
  }
  const a = cellXZ(world, 1000), b = cellXZ(world, 1001)
  expect(world.heightAt((a.x + b.x) / 2, a.z)).toBeCloseTo((heights[1000] + heights[1001]) / 2 * relief, 4)
  const normal = world.normalAt(10, -20)
  expect(Math.hypot(...normal)).toBeCloseTo(1, 6)
  const big = scaleWorld(world, 2)
  expect(big.terrain.span).toBe(512)
  expect(big.sites[0].x).toBeCloseTo(world.sites[0].x * 2, 6)
  expect(big.sites[0].footprint.width).toBe(world.sites[0].footprint.width * 2)
  expect(big.roads[0].points[3].y).toBeCloseTo(world.roads[0].points[3].y * 2, 6)
  expect(big.heightAt(40, 60)).toBeCloseTo(world.heightAt(20, 30) * 2, 4)
})

test('world recipes round-trip and invalid parameters are rejected', () => {
  const options = { ...generateWorld({ seed: 'Recipe', climate: 'cold', padShape: 'rect' }).options }
  expect(readWorldRecipe(worldRecipeJson(options))).toEqual(options)
  for (const bad of [{ span: 5000 }, { side: 100 }, { shape: 'moon' }, { padRadius: 70, span: 128 }, { siteCount: 2.5 }, { seed: 7 }]) {
    expect(() => generateWorld(bad as never)).toThrow(/Invalid world/)
    expect(() => readWorldRecipe(worldRecipeJson({ ...options, ...bad } as never))).toThrow()
  }
  expect(() => readWorldRecipe('{"format":"other"}')).toThrow()
})

async function openWorld(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  // Entry 17 opens the terrain plugin view; the World Generator DLC is one switch away.
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'town sites' })).toBeVisible()
}

const snapshot = (page: Page) => page.getByLabel('World overview').evaluate((c: HTMLCanvasElement) => c.toDataURL())

/** Share of pixels whose colour differs by more than a small tolerance between two PNG data URLs. */
const pixelDifference = (page: Page, a: string, b: string) => page.evaluate(async ([first, second]) => {
  const read = async (url: string) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, image.width, image.height).data
  }
  const [x, y] = await Promise.all([read(first), read(second)])
  let different = 0
  for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) different++
  return different / (x.length / 4)
}, [a, b] as const)

test('combines preview layers and shows the same world in 3D', async ({ page }) => {
  await openWorld(page)
  const status = page.getByRole('status').filter({ hasText: 'town sites' })
  await expect(status).toContainText(/\d of 4 town sites · \d+ rivers/)
  const full = await snapshot(page)
  const roads = page.getByLabel('Roads', { exact: true })
  await roads.uncheck()
  await expect.poll(async () => pixelDifference(page, full, await snapshot(page))).toBeGreaterThan(0.004)
  await roads.check()
  await expect.poll(async () => pixelDifference(page, full, await snapshot(page))).toBeLessThan(0.002)
  await page.getByLabel('Water', { exact: true }).uncheck()
  await expect.poll(async () => pixelDifference(page, full, await snapshot(page))).toBeGreaterThan(0.05)
  await page.getByLabel('Water', { exact: true }).check()
  await page.getByLabel('Base map').selectOption('biomes')
  await expect.poll(async () => pixelDifference(page, full, await snapshot(page))).toBeGreaterThan(0.2)
  await expect(page.getByRole('group', { name: 'Legend' })).toContainText('Forest')
  await page.getByLabel('Climate').selectOption('volcanic')
  await expect(page.getByRole('group', { name: 'Legend' })).toContainText('Volcano')
  await page.getByRole('button', { name: 'Surprise me' }).click()
  await expect(page.getByLabel('Seed', { exact: true })).not.toHaveValue('Jade Coast')
  await page.getByRole('tab', { name: '3D preview' }).click()
  const view = page.getByRole('img', { name: 'World 3D preview' })
  await expect(view).toHaveAttribute('data-objects', /^([5-9]|\d{2,})$/)
  const colours = await view.locator('canvas').evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const copy = document.createElement('canvas')
    copy.width = 96; copy.height = 96
    const ctx = copy.getContext('2d')!
    ctx.drawImage(canvas, 0, 0, 96, 96)
    const data = ctx.getImageData(0, 0, 96, 96).data, seen = new Set<number>()
    for (let i = 0; i < data.length; i += 4) seen.add(data[i] >> 3 << 10 | data[i + 1] >> 3 << 5 | data[i + 2] >> 3)
    return seen.size
  })
  expect(colours).toBeGreaterThan(40)
})

test('exports a Godot world with paths, typed markers, vegetation, environment and 16-bit rasters', async ({ page }, testInfo) => {
  await openWorld(page)
  await page.getByLabel('Seed', { exact: true }).fill('Rain coast')
  await page.getByLabel('Climate').selectOption('cold')
  await page.getByLabel('Weather').selectOption('snow')
  await page.getByLabel('16-bit heightmap size').selectOption('512')
  await page.getByLabel('Town pad shape').selectOption('rect')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 4 world' }).click()
  const file = testInfo.outputPath('world.zip')
  await (await downloading).saveAs(file)
  const zip = await JSZip.loadAsync(await readFile(file))
  const text = (name: string) => zip.file(name)!.async('string')
  const bytes = (name: string) => zip.file(name)!.async('nodebuffer')
  expect(await text('project.godot')).toContain('res://overview.tscn')
  expect(await text('overview.tscn')).toContain('res://world/environment.tscn')
  const scene = await text('world/world.tscn')
  for (const part of ['HeightMapShape3D', 'type="Path3D" parent="RoadPaths"', 'type="Curve3D"', 'parent="Hotspots"', 'metadata/footprint_width',
    'metadata/entrances = PackedVector3Array(', 'type="MultiMeshInstance3D"', 'res://world/terrain_layers.gd', 'res://world/water.gdshader', '[node name="Site1"']) {
    expect(scene).toContain(part)
  }
  for (const match of scene.matchAll(/instance_count = (\d+)\nmesh = SubResource\("[^"]+"\)\nbuffer = PackedFloat32Array\(([^)]*)\)/g)) {
    expect(match[2].split(',').length).toBe(Number(match[1]) * 16)
  }
  const types = [...scene.matchAll(/metadata\/type = "(\w+)"/g)].map(m => m[1])
  expect(new Set(types).size).toBeGreaterThanOrEqual(3)
  const environment = await text('world/environment.tscn')
  for (const part of ['type="WorldEnvironment"', 'res://world/sky.gdshader', 'type="CPUParticles3D"', 'res://world/environment.gd', 'weather = "snow"']) expect(environment).toContain(part)
  expect(await text('world/terrain_data.gd')).toMatch(/func get_height\(world_position: Vector3\) -> float:[\s\S]*func get_normal\(/)
  expect(await text('world/water.gdshader')).toContain('shader_type spatial;')
  for (const glb of ['world/terrain.glb', 'world/roads.glb', 'world/water.glb'].filter(name => zip.file(name))) {
    const data = await bytes(glb)
    expect(data.toString('ascii', 0, 4)).toBe('glTF')
    // A default scene keeps Godot's glTF importer from warning that the load-time scene is undefined.
    expect(JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))).scene, glb).toBe(0)
  }
  expect(await text('world/environment.gd')).toContain('add_to_group("frameronin_environment")')
  const roads = await new NodeIO().readBinary(new Uint8Array(await bytes('world/roads.glb')))
  expect(roads.getRoot().listNodes().map(n => n.getName())).toContain('Roads')
  const project = JSON.parse(await text('world/terrain.project.json'))
  expect(project.seed).toBe('Rain coast')
  expect(project.surface).toBe('alpine')
  const r16 = await bytes('world/heightmap.r16')
  expect(r16.length).toBe(512 * 512 * 2)
  const png16 = decodePng(await bytes('world/heightmap16.png'))
  expect([png16.width, png16.height, png16.depth, png16.colorType]).toEqual([512, 512, 16, 0])
  for (const i of [0, 777, 512 * 512 - 1]) expect(png16.pixels.readUInt16BE(i * 2)).toBe(r16.readUInt16LE(i * 2))
  expect(r16.readUInt16LE(0)).toBe(Math.round(project.heights[0] * 65535))
  expect(r16.readUInt16LE((512 * 512 - 1) * 2)).toBe(Math.round(project.heights[project.heights.length - 1] * 65535))
  // The 12 biome slots spread over control.png, control2.png and control3.png; every sample's weights sum to 255.
  const controls = await Promise.all(['world/control.png', 'world/control2.png', 'world/control3.png'].map(async name => decodePng(await bytes(name))))
  expect([controls[0].width, controls[0].colorType]).toEqual([project.side, 6])
  for (let i = 0; i < controls[0].pixels.length; i += 4 * 97) {
    expect(controls.reduce((sum, c) => sum + c.pixels[i] + c.pixels[i + 1] + c.pixels[i + 2] + c.pixels[i + 3], 0)).toBe(255)
  }
  const biomes = decodePng(await bytes('world/biome_map.png'))
  expect(Math.max(...biomes.pixels)).toBeLessThan(BIOMES.length)
  const data = JSON.parse(await text('world/world.data.json'))
  expect(data.format).toBe('frameronin-world-2')
  expect(data.sites[0].footprint.shape).toBe('rect')
  expect(data.biomeNames).toEqual([...BIOMES])
  expect(data.biomes).toHaveLength(project.side ** 2)
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  // The editor opens the world's heights with paint layers seeded from its biomes and its vegetation as plants.
  const edited = JSON.parse(await readFile((await (await saving).path())!, 'utf8'))
  expect({ ...edited, paint: undefined }).toEqual({ ...project, paint: undefined })
  expect(edited.paint.slots.map((s: { name: string }) => s.name)).toEqual(WORLD_SLOTS.map(s => s.name))
  expect(edited.paint.plants.length).toBeGreaterThan(0)
})

test('saves a world recipe and restores it from the file', async ({ page }) => {
  await openWorld(page)
  await page.getByLabel('Seed', { exact: true }).fill('Saved valley')
  await page.getByLabel('World shape').selectOption('peninsula')
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save world recipe' }).click()
  const recipe = await readFile((await (await saving).path())!)
  expect(readWorldRecipe(recipe.toString()).shape).toBe('peninsula')
  await page.getByLabel('Seed', { exact: true }).fill('Something else')
  await page.getByLabel('Load world recipe').setInputFiles({ name: 'world.recipe.json', mimeType: 'application/json', buffer: recipe })
  await expect(page.getByLabel('Seed', { exact: true })).toHaveValue('Saved valley')
  await expect(page.getByLabel('World shape')).toHaveValue('peninsula')
  await page.getByLabel('Load world recipe').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"x"}') })
  await expect(page.getByText('This file is not a valid world recipe.')).toBeVisible()
})
