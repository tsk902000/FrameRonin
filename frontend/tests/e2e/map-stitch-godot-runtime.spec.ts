import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'

/**
 * Map Stitch Godot export: runtime tile streaming with editor previews, and the reusable runtime-regions script
 * (occlusion fade, adjust ghost, air-wall hint, player/NPC groups, Inspector toggles). The Godot checks run headless
 * when SPRITEBOOK_GODOT points at a Godot 4 console binary.
 */

const GODOT = process.env.SPRITEBOOK_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

/** Five 1000×600 tiles in a row; tile 0,0 carries a collision square, an adjust region and an occlusion region. */
async function buildExport(page: Page, streaming: boolean): Promise<Buffer> {
  const data = await page.evaluate(async (streamed: boolean) => {
    const path = '/src/lib/mapStitchGodot.ts'
    const lib: typeof import('../../src/lib/mapStitchGodot') = await import(path)
    const png = async (color: string, alpha = 1) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1000
      canvas.height = 600
      const ctx = canvas.getContext('2d')!
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1000, 600)
      return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    }
    const square = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    const colours = ['#3c8d3c', '#4a7ab0', '#b08a4a', '#8a4ab0', '#4ab09a']
    const tiles = []
    for (let i = 0; i < 5; i++) {
      tiles.push({
        key: i === 0 ? '0,0' : `${i},0`, name: i === 0 ? 'source' : `tile_${i}_0`, tile: { x: i, y: 0, w: 1, h: 1 },
        feather: { top: 0, right: 0, bottom: 0, left: 0 }, order: 0, pixel: { x: i * 1000, y: 0, width: 1000, height: 600 },
        render: await png(colours[i]), layers: i === 1 ? { object: await png('#ffffff', 0.5) } : {},
        regions: i === 0 ? [
          { kind: 'collision' as const, points: square(100, 100, 200, 200) },
          { kind: 'adjust' as const, points: square(400, 100, 600, 300) },
          { kind: 'occlusion' as const, points: square(700, 100, 900, 300) },
        ] : [],
      })
    }
    const asset = async (name: string) => (await fetch(`/characters/${name}`)).blob()
    const characters = [{ id: 'ember-fox', name: 'Ember Fox', frames: 6, idle: await asset('ember-fox-idle.png'), walk: await asset('ember-fox-walk.png') }]
    const result = await lib.buildGodotProject({
      name: 'stream_smoke', view: 'topdown', scale: 1, pixelCrisp: true, source: { file: 'seed.png', width: 1000, height: 600 },
      overlap: { horizontal_percent: 0, vertical_percent: 0 }, expandSplit: 4, spawnTile: tiles[0].pixel, tiles, characters, streaming: streamed,
    })
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
  }, streaming)
  return Buffer.from(data, 'base64')
}

async function imageSize(page: Page, zip: JSZip, path: string): Promise<[number, number]> {
  const data = await zip.file(path)!.async('base64')
  return page.evaluate(async base64 => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    return [image.width, image.height] as [number, number]
  }, data)
}

function loadSteps(scene: string): void {
  expect(Number(scene.match(/load_steps=(\d+)/)![1])).toBe(scene.match(/^\[(ext|sub)_resource /gm)!.length + 1)
}

test('streamed export writes a tile index, 25% previews, the streamer node and the runtime regions script', async ({ page }) => {
  await page.goto('/')
  const zip = await JSZip.loadAsync(await buildExport(page, true))
  const scene = await zip.file('Map.tscn')!.async('text')
  loadSteps(scene)
  expect(scene).toContain('[ext_resource type="Script" path="res://scripts/map_runtime_regions.gd"')
  expect(scene).toContain('[ext_resource type="Script" path="res://scripts/map_tile_streamer.gd"')
  expect(scene).toMatch(/\[node name="Map" type="Node2D"\]\ntexture_filter = 1\nscript = ExtResource\("script_\d+"\)/)
  expect(scene).toMatch(/\[node name="Tiles" type="Node2D" parent="\."\]\nscript = ExtResource\("script_\d+"\)\nindex_path = "res:\/\/map_tiles.json"\ntile_window_radius = 1/)
  expect(scene).not.toContain('parent="Ground"')
  expect(scene).not.toContain('images/tile_4_0_overall.png')
  expect(scene).toContain('metadata/region_polygon = PackedVector2Array(400, 100, 600, 100, 600, 300, 400, 300)')
  expect(scene).toContain('metadata/target = NodePath("../../Top/occlusion_source_2")')
  expect(zip.file('scripts/occlusion_fade.gd')).toBeNull()
  const runtime = await zip.file('scripts/map_runtime_regions.gd')!.async('text')
  for (const part of ['@export var enable_runtime_regions := true', '@export var show_adjust_ghost := true', '@export var show_air_wall_hint := true', '"npc_player", "npc"']) expect(runtime).toContain(part)
  const streamer = await zip.file('scripts/map_tile_streamer.gd')!.async('text')
  for (const part of ['@tool', 'ResourceLoader.load_threaded_request(path, "Texture2D")', 'Engine.is_editor_hint()', '@export_range(0, 8) var tile_window_radius := 1']) expect(streamer).toContain(part)
  expect(await zip.file('scripts/player.gd')!.async('text')).toContain('add_to_group("player")')
  const index = JSON.parse(await zip.file('map_tiles.json')!.async('text'))
  expect(index.unit).toEqual([1000, 600])
  expect(index.tiles).toHaveLength(5)
  expect(index.tiles[1]).toEqual({
    key: '1,0', rect: [1000, 0, 1000, 600], image: 'res://images/tile_1_0_overall.png', preview: 'res://previews/tile_1_0_overall.png',
    object: 'res://images/tile_1_0_object.png', object_preview: 'res://previews/tile_1_0_object.png',
  })
  expect(await imageSize(page, zip, 'previews/source_overall.png')).toEqual([250, 150])
  const manifest = JSON.parse(await zip.file('map_stitch_godot.json')!.async('text'))
  expect(manifest).toMatchObject({ version: 1, revision: 3, display_mode: 'runtime_stream', tile_streaming: { enabled: true, tile_window_radius: 1, max_tile_window_keys: 12, max_async_loads_per_tick: 4 } })
  expect(await zip.file('README.txt')!.async('text')).toContain('Tiles stream at runtime')
})

test('a static export keeps one Sprite2D per tile and no previews', async ({ page }) => {
  await page.goto('/')
  const zip = await JSZip.loadAsync(await buildExport(page, false))
  const scene = await zip.file('Map.tscn')!.async('text')
  loadSteps(scene)
  expect(scene).toContain('[node name="tile_4_0" type="Sprite2D" parent="Ground"]')
  expect(scene).not.toContain('map_tile_streamer.gd')
  expect(zip.file('map_tiles.json')).toBeNull()
  expect(Object.keys(zip.files).some(name => name.startsWith('previews/'))).toBe(false)
  expect(JSON.parse(await zip.file('map_stitch_godot.json')!.async('text')).display_mode).toBe('static')
})

// ---------- Godot headless ----------

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function smoke(project: Buffer, dir: string, okText: string): Promise<void> {
  const zip = await JSZip.loadAsync(project)
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/map_stitch_runtime_smoke.gd', join(dir, 'map_stitch_runtime_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const run = await runGodot(['--headless', '--path', dir, '--script', 'res://map_stitch_runtime_smoke.gd'])
  expect(run.output, run.output).toContain(okText)
  expect(run.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(run.code, run.output).toBe(0)
}

test('Godot streams tiles around the player and runs the runtime regions in streamed and static exports', async ({ page }) => {
  test.skip(!GODOT || !existsSync(GODOT), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  test.setTimeout(6 * GODOT_TIMEOUT_MS)
  await page.goto('/')
  const streamed = await buildExport(page, true)
  const fixed = await buildExport(page, false)
  await smoke(streamed, test.info().outputPath('streamed'), 'Map stitch runtime smoke: OK (streamed)')
  await smoke(fixed, test.info().outputPath('static'), 'Map stitch runtime smoke: OK (static)')
})
