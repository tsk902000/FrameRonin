import JSZip from 'jszip'
import type { PixelPoint } from './mapRegionPolygons'
import { canvasToBlob, type Feather, type Tile, type TileKey } from './mapStitchCore'
import { pointInPolygon, regionBounds, type StitchRegion, type StitchRegionKind } from './mapStitchRegions'
import { runtimeRegionsScript, tileStreamerScript } from './mapStitchGodotRuntime'
import { playerScript, projectGodot, readmeText } from './mapStitchGodotScripts'
import {
  TILE_INDEX_FILE, TILE_STREAMER_PATH, previewBlob, previewPath, streamEntry, streamerNodeProperties, streamingManifest, tileIndexJson,
} from './mapStitchGodotStreaming'
import { derivedLayers, type DerivedLayer } from './mapTileLayers'
import type { MapView } from './mapView'

export const GODOT_MANIFEST_NAME = 'map_stitch_godot.json'
export const GODOT_MANIFEST_FORMAT = 'frameronin-map-stitch-godot'
const CHARACTER_FRAME = 32

export interface GodotPixelRect { x: number; y: number; width: number; height: number }

export interface GodotTileInput {
  key: TileKey
  name: string
  tile: Tile
  feather: Feather
  order: number
  pixel: GodotPixelRect
  /** Overall layer as drawn in the stitch (feathered and cut). */
  render: Blob
  /** Overall layer without feathering or cutouts, when it differs from render. */
  raw?: Blob
  /** True when render differs from the overall layer but no raw copy was exported (lean export). */
  baked?: boolean
  layers: Partial<Record<DerivedLayer, Blob>>
  /** Regions in tile-local export pixels. */
  regions: readonly StitchRegion[]
}

export interface GodotCharacter { id: string; name: string; idle: Blob; walk: Blob; frames: number }

export interface GodotExportInput {
  name: string
  view: MapView
  scale: number
  pixelCrisp: boolean
  /** Unscaled source tile size, kept so the editor can restore its zoom. */
  source: { file: string; width: number; height: number }
  overlap: { horizontal_percent: number; vertical_percent: number }
  expandSplit: number
  spawnTile: GodotPixelRect
  tiles: readonly GodotTileInput[]
  characters: readonly GodotCharacter[]
  license?: string
  /** Recovery export that leaves out raw copies and the layers the scene does not use. */
  lean?: boolean
  /** Stream tile textures at runtime around the actors and camera, with low-res editor previews (default on). */
  streaming?: boolean
}

export const RUNTIME_REGIONS_PATH = 'scripts/map_runtime_regions.gd'

export interface GodotExportResult { blob: Blob; spawn: { x: number; y: number } | null }

interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

function boundsOf(rects: readonly GodotPixelRect[]): Bounds {
  return {
    minX: Math.min(...rects.map(r => r.x)), minY: Math.min(...rects.map(r => r.y)),
    maxX: Math.max(...rects.map(r => r.x + r.width)), maxY: Math.max(...rects.map(r => r.y + r.height)),
  }
}

function insideRect(rect: GodotPixelRect, x: number, y: number): boolean {
  return x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height
}

function worldPoints(tile: GodotTileInput, points: readonly PixelPoint[]): PixelPoint[] {
  return points.map(([x, y]) => [x + tile.pixel.x, y + tile.pixel.y])
}

/** Nearest walkable point to the spawn tile's centre: inside a painted tile and clear of every collision polygon. */
export function findSpawnPoint(tiles: readonly GodotTileInput[], spawnTile: GodotPixelRect, radius: number): { x: number; y: number } | null {
  if (!tiles.length) return null
  const collisions = tiles.flatMap(tile => tile.regions.filter(r => r.kind === 'collision').map(r => worldPoints(tile, r.points)))
  const rects = tiles.map(tile => tile.pixel)
  const box = boundsOf(rects)
  const step = Math.max(2, Math.round(Math.min(box.maxX - box.minX, box.maxY - box.minY) / 48))
  const cx = spawnTile.x + spawnTile.width / 2, cy = spawnTile.y + spawnTile.height / 2
  const probes = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * radius, Math.sin((i * Math.PI) / 4) * radius] as const)
  const clear = (x: number, y: number) => rects.some(r => insideRect(r, x, y)) && !collisions.some(points => pointInPolygon([x, y], points))
  const candidates: Array<[number, number]> = []
  for (let y = box.minY + radius; y <= box.maxY - radius; y += step) {
    for (let x = box.minX + radius; x <= box.maxX - radius; x += step) candidates.push([Math.round(x), Math.round(y)])
  }
  candidates.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))
  const found = candidates.find(([x, y]) => clear(x, y) && probes.every(([dx, dy]) => clear(x + dx, y + dy)))
  return found ? { x: found[0], y: found[1] } : null
}

/** Character scale so a 32 px sprite stays readable on large tiles. */
export function characterScale(spawnTile: GodotPixelRect): number {
  return Math.max(1, Math.min(8, Math.round((Math.min(spawnTile.width, spawnTile.height) * 0.08) / CHARACTER_FRAME)))
}

/** Godot-safe, collision-free name: tile names only contain digits, '.', '-' and '_' after their prefix. */
export function nodeName(value: string): string {
  return value.replace(/\./g, 'p').replace(/-/g, 'm').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'node'
}

function newCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable')
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

async function drawBlob(ctx: CanvasRenderingContext2D, blob: Blob, x: number, y: number): Promise<void> {
  const bitmap = await createImageBitmap(blob)
  try { ctx.drawImage(bitmap, x, y) } finally { bitmap.close() }
}

async function applyCoverage(ctx: CanvasRenderingContext2D, source: Blob, luminance: boolean, left: number, top: number): Promise<void> {
  const { width, height } = ctx.canvas
  const scratch = newCanvas(width, height)
  await drawBlob(scratch.ctx, source, -left, -top)
  const coverage = scratch.ctx.getImageData(0, 0, width, height).data
  const image = ctx.getImageData(0, 0, width, height)
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i + 3] = Math.round((image.data[i + 3] * (luminance ? coverage[i] : coverage[i + 3])) / 255)
  }
  ctx.putImageData(image, 0, 0)
}

/** Cut a region's pixels out of the overall render, keeping only object pixels when a mask or object layer exists. */
export async function cutRegionSprite(tile: GodotTileInput, region: StitchRegion): Promise<{ blob: Blob; left: number; top: number; bottom: number }> {
  const box = regionBounds(region.points)
  const { canvas, ctx } = newCanvas(Math.max(1, box.right - box.left), Math.max(1, box.bottom - box.top))
  ctx.beginPath()
  region.points.forEach(([x, y], i) => (i ? ctx.lineTo(x - box.left, y - box.top) : ctx.moveTo(x - box.left, y - box.top)))
  ctx.closePath()
  ctx.clip()
  await drawBlob(ctx, tile.render, -box.left, -box.top)
  const alphaSource = tile.layers.mask ?? tile.layers.object
  if (alphaSource) await applyCoverage(ctx, alphaSource, Boolean(tile.layers.mask), box.left, box.top)
  return { blob: await canvasToBlob(canvas), left: box.left, top: box.top, bottom: box.bottom }
}

class SceneWriter {
  private readonly ext: string[] = []
  private readonly sub: string[] = []
  private readonly body: string[] = []
  private resources = 0

  private add(list: string[], line: string, prefix: string): string {
    const id = `${prefix}_${++this.resources}`
    list.push(line.replace('$ID', id))
    return id
  }

  texture(path: string): string { return this.add(this.ext, `[ext_resource type="Texture2D" path="res://${path}" id="$ID"]`, 'tex') }

  script(path: string): string { return this.add(this.ext, `[ext_resource type="Script" path="res://${path}" id="$ID"]`, 'script') }

  rect(width: number, height: number): string {
    const id = this.add(this.sub, '[sub_resource type="RectangleShape2D" id="$ID"]', 'shape')
    this.sub.push(`size = Vector2(${width}, ${height})`, '')
    return id
  }

  node(name: string, type: string, parent: string | null, properties: readonly string[] = []): void {
    const parentText = parent === null ? '' : ` parent="${parent}"`
    this.body.push(`[node name="${name}" type="${type}"${parentText}]`, ...properties, '')
  }

  toString(): string {
    return [`[gd_scene load_steps=${this.resources + 1} format=3]`, '', ...this.ext, '', ...this.sub, ...this.body].join('\n')
  }
}

function polygonText(points: readonly PixelPoint[]): string {
  return `PackedVector2Array(${points.flat().join(', ')})`
}

interface TilePaths { image: string; raw: string; layers: Partial<Record<DerivedLayer, string>> }

function writeTileImages(zip: JSZip, tile: GodotTileInput): TilePaths {
  const base = `images/${nodeName(tile.name)}`
  zip.file(`${base}_overall.png`, tile.render)
  if (tile.raw) zip.file(`${base}_overall_raw.png`, tile.raw)
  const layers: Partial<Record<DerivedLayer, string>> = {}
  for (const layer of derivedLayers) {
    const blob = tile.layers[layer]
    if (!blob) continue
    layers[layer] = `${base}_${layer}.png`
    zip.file(layers[layer]!, blob)
  }
  return { image: `${base}_overall.png`, raw: tile.raw ? `${base}_overall_raw.png` : `${base}_overall.png`, layers }
}

interface RegionSprite { tile: GodotTileInput; kind: StitchRegionKind; name: string; path: string; left: number; top: number; bottom: number; points: PixelPoint[] }

async function writeRegionSprites(zip: JSZip, tiles: readonly GodotTileInput[]): Promise<RegionSprite[]> {
  const sprites: RegionSprite[] = []
  for (const tile of tiles) {
    for (const [index, region] of tile.regions.entries()) {
      if (region.kind === 'collision') continue
      const cut = await cutRegionSprite(tile, region)
      const name = `${region.kind}_${nodeName(tile.name)}_${index}`
      const path = `regions/${name}.png`
      zip.file(path, cut.blob)
      sprites.push({ tile, kind: region.kind, name, path, left: cut.left, top: cut.top, bottom: cut.bottom, points: region.points })
    }
  }
  return sprites
}

/** Low-res copies of every ground and object texture, shown in the editor and while the full tile loads. */
async function writePreviews(zip: JSZip, tiles: readonly GodotTileInput[], paths: ReadonlyMap<TileKey, TilePaths>): Promise<Set<string>> {
  const written = new Set<string>()
  for (const tile of tiles) {
    const tilePaths = paths.get(tile.key)!
    const sources: Array<[string, Blob | undefined]> = [[tilePaths.image, tile.render], [tilePaths.layers.object ?? '', tile.layers.object]]
    for (const [path, blob] of sources) {
      if (!path || !blob) continue
      zip.file(previewPath(path), await previewBlob(blob))
      written.add(previewPath(path))
    }
  }
  return written
}

/** Streaming mode: one streamer node instead of a Sprite2D (and preloaded texture) per tile. */
async function writeStreamingNodes(zip: JSZip, scene: SceneWriter, input: GodotExportInput, paths: ReadonlyMap<TileKey, TilePaths>): Promise<void> {
  const previews = await writePreviews(zip, input.tiles, paths)
  const entries = input.tiles.map(tile => streamEntry({ key: tile.key, pixel: tile.pixel, image: paths.get(tile.key)!.image, object: paths.get(tile.key)!.layers.object }, previews))
  zip.file(TILE_INDEX_FILE, tileIndexJson(entries, { width: input.spawnTile.width, height: input.spawnTile.height }))
  zip.file(TILE_STREAMER_PATH, tileStreamerScript())
  scene.node('Tiles', 'Node2D', '.', streamerNodeProperties(scene.script(TILE_STREAMER_PATH)))
}

function writeLayerNodes(scene: SceneWriter, tiles: readonly GodotTileInput[], paths: ReadonlyMap<TileKey, TilePaths>): void {
  scene.node('Ground', 'Node2D', '.', ['z_index = -10'])
  for (const tile of tiles) {
    const texture = scene.texture(paths.get(tile.key)!.image)
    scene.node(nodeName(tile.name), 'Sprite2D', 'Ground', [`position = Vector2(${tile.pixel.x}, ${tile.pixel.y})`, 'centered = false', `texture = ExtResource("${texture}")`])
  }
  scene.node('Objects', 'Node2D', '.', ['z_index = -1'])
  for (const tile of tiles) {
    const object = paths.get(tile.key)!.layers.object
    if (!object) continue
    const texture = scene.texture(object)
    scene.node(`${nodeName(tile.name)}_object`, 'Sprite2D', 'Objects', [`position = Vector2(${tile.pixel.x}, ${tile.pixel.y})`, 'centered = false', `texture = ExtResource("${texture}")`])
  }
}

function writeCollisionNodes(scene: SceneWriter, tiles: readonly GodotTileInput[], box: Bounds): void {
  scene.node('Collision', 'Node2D', '.')
  for (const tile of tiles) {
    tile.regions.forEach((region, index) => {
      if (region.kind !== 'collision') return
      const name = `collision_${nodeName(tile.name)}_${index}`
      scene.node(name, 'StaticBody2D', 'Collision', [`position = Vector2(${tile.pixel.x}, ${tile.pixel.y})`])
      scene.node('Shape', 'CollisionPolygon2D', `Collision/${name}`, [`polygon = ${polygonText(region.points)}`])
    })
  }
  const thickness = 64
  const width = box.maxX - box.minX, height = box.maxY - box.minY
  const walls: Array<[string, number, number, number, number]> = [
    ['Left', box.minX - thickness / 2, box.minY + height / 2, thickness, height + thickness * 2],
    ['Right', box.maxX + thickness / 2, box.minY + height / 2, thickness, height + thickness * 2],
    ['Top', box.minX + width / 2, box.minY - thickness / 2, width + thickness * 2, thickness],
    ['Bottom', box.minX + width / 2, box.maxY + thickness / 2, width + thickness * 2, thickness],
  ]
  scene.node('Bounds', 'StaticBody2D', '.')
  for (const [name, x, y, w, h] of walls) {
    const shape = scene.rect(w, h)
    scene.node(name, 'CollisionShape2D', 'Bounds', [`position = Vector2(${x}, ${y})`, `shape = SubResource("${shape}")`])
  }
}

interface PlayerSetup { spawn: { x: number; y: number }; scale: number; firstSheet: string; script: string; box: Bounds }

function writeSortedNodes(scene: SceneWriter, sprites: readonly RegionSprite[], player: PlayerSetup): void {
  scene.node('Sorted', 'Node2D', '.', ['y_sort_enabled = true'])
  for (const sprite of sprites.filter(s => s.kind === 'adjust')) {
    const texture = scene.texture(sprite.path)
    scene.node(sprite.name, 'Sprite2D', 'Sorted', [
      `position = Vector2(${sprite.tile.pixel.x + sprite.left}, ${sprite.tile.pixel.y + sprite.bottom})`,
      'centered = false', `offset = Vector2(0, ${sprite.top - sprite.bottom})`, `texture = ExtResource("${texture}")`,
      // The runtime regions script draws an actor's ghost while it stands inside this polygon above the baseline.
      'metadata/region_kind = "adjust"', `metadata/region_polygon = ${polygonText(worldPoints(sprite.tile, sprite.points))}`,
    ])
  }
  const s = player.scale
  scene.node('Player', 'CharacterBody2D', 'Sorted', [`position = Vector2(${player.spawn.x}, ${player.spawn.y})`, `script = ExtResource("${player.script}")`])
  scene.node('Sprite', 'Sprite2D', 'Sorted/Player', [`texture = ExtResource("${player.firstSheet}")`, 'hframes = 6', `offset = Vector2(0, ${-CHARACTER_FRAME / 2})`, `scale = Vector2(${s}, ${s})`])
  const shape = scene.rect(12 * s, 6 * s)
  scene.node('Shape', 'CollisionShape2D', 'Sorted/Player', [`position = Vector2(0, ${-3 * s})`, `shape = SubResource("${shape}")`])
  const { box } = player
  scene.node('Camera', 'Camera2D', 'Sorted/Player', [`limit_left = ${box.minX}`, `limit_top = ${box.minY}`, `limit_right = ${box.maxX}`, `limit_bottom = ${box.maxY}`])
}

function writeOverlayNodes(scene: SceneWriter, sprites: readonly RegionSprite[]): void {
  scene.node('Top', 'Node2D', '.', ['z_index = 10'])
  const overlays = sprites.filter(s => s.kind === 'top' || s.kind === 'occlusion')
  for (const sprite of overlays) {
    const texture = scene.texture(sprite.path)
    scene.node(sprite.name, 'Sprite2D', 'Top', [`position = Vector2(${sprite.tile.pixel.x + sprite.left}, ${sprite.tile.pixel.y + sprite.top})`, 'centered = false', `texture = ExtResource("${texture}")`])
  }
  const occlusions = overlays.filter(s => s.kind === 'occlusion')
  if (!occlusions.length) return
  // Plain polygons read by the runtime regions script: any actor group (player or NPC) fades the linked overlay.
  scene.node('OcclusionAreas', 'Node2D', '.')
  for (const sprite of occlusions) {
    const area = `${sprite.name}_area`
    scene.node(area, 'Area2D', 'OcclusionAreas', [`position = Vector2(${sprite.tile.pixel.x}, ${sprite.tile.pixel.y})`, 'monitoring = false', 'monitorable = false',
      `metadata/target = NodePath("../../Top/${sprite.name}")`])
    scene.node('Shape', 'CollisionPolygon2D', `OcclusionAreas/${area}`, [`polygon = ${polygonText(sprite.points)}`])
  }
}

function writeHud(scene: SceneWriter, spawnFound: boolean): void {
  scene.node('Hud', 'CanvasLayer', '.')
  scene.node('Help', 'Label', 'Hud', ['offset_left = 12.0', 'offset_top = 8.0', `text = ${JSON.stringify('WASD / Arrows: move   Q / E: switch character   Wheel: zoom')}`])
  if (spawnFound) return
  scene.node('SpawnWarning', 'Label', 'Hud', ['offset_left = 12.0', 'offset_top = 36.0', 'modulate = Color(1, 0.55, 0.4, 1)',
    `text = ${JSON.stringify('No walkable spawn point was found. Leave open ground or adjust collision regions, then export again.')}`])
}

function writeCharacters(zip: JSZip, characters: readonly GodotCharacter[], license?: string): string[] {
  for (const character of characters) {
    zip.file(`characters/${character.id}-idle.png`, character.idle)
    zip.file(`characters/${character.id}-walk.png`, character.walk)
  }
  if (license) zip.file('characters/LICENSE.txt', license)
  return characters.map(character => `res://characters/${character.id}`)
}

function manifestJson(input: GodotExportInput, paths: ReadonlyMap<TileKey, TilePaths>, spawn: { x: number; y: number } | null, box: Bounds): string {
  return JSON.stringify({
    version: 1,
    format: GODOT_MANIFEST_FORMAT,
    // Revision 3 added runtime tile streaming and the runtime regions script; version 1 readers ignore the new keys.
    revision: 3,
    view: input.view,
    display_mode: streams(input) ? 'runtime_stream' : 'static',
    ...(streams(input) ? { tile_streaming: streamingManifest() } : {}),
    runtime_regions: { script: RUNTIME_REGIONS_PATH, enabled_default: true },
    export_scale: input.scale,
    pixel_crisp: input.pixelCrisp,
    coordinate_system: 'top_left_origin_y_down_pixels',
    canvas: { width: box.maxX - box.minX, height: box.maxY - box.minY },
    source: { file: input.source.file, width: input.spawnTile.width, height: input.spawnTile.height, original_width: input.source.width, original_height: input.source.height },
    overlap: input.overlap,
    expand_split: input.expandSplit,
    export_mode: input.lean ? 'lean' : 'full',
    spawn,
    tiles: input.tiles.map(tile => ({
      key: tile.key, name: tile.name, order: tile.order, tile: tile.tile, feather: tile.feather, pixel: tile.pixel,
      ...paths.get(tile.key)!, ...(tile.baked ? { baked: true } : {}), regions: tile.regions,
    })),
  }, null, 2)
}

function streams(input: GodotExportInput): boolean {
  return input.streaming !== false
}

export async function buildGodotProject(input: GodotExportInput): Promise<GodotExportResult> {
  if (!input.tiles.length) throw new Error('No tiles to export')
  if (!input.characters.length) throw new Error('No characters to include')
  const zip = new JSZip()
  const scene = new SceneWriter()
  const box = boundsOf(input.tiles.map(tile => tile.pixel))
  const paths = new Map(input.tiles.map(tile => [tile.key, writeTileImages(zip, tile)] as const))
  const sprites = await writeRegionSprites(zip, input.tiles)
  const scale = characterScale(input.spawnTile)
  const spawn = findSpawnPoint(input.tiles, input.spawnTile, 8 * scale)
  const characterPaths = writeCharacters(zip, input.characters, input.license)
  zip.file('scripts/player.gd', playerScript({ characterPaths, frameCount: input.characters[0].frames, speed: 90 * scale, sideView: input.view === 'sideScroll' }))
  zip.file(RUNTIME_REGIONS_PATH, runtimeRegionsScript())
  const playerScriptId = scene.script('scripts/player.gd')
  const runtimeScript = scene.script(RUNTIME_REGIONS_PATH)
  const firstSheet = scene.texture(`characters/${input.characters[0].id}-idle.png`)
  scene.node('Map', 'Node2D', null, [`texture_filter = ${input.pixelCrisp ? 1 : 2}`, `script = ExtResource("${runtimeScript}")`])
  if (streams(input)) await writeStreamingNodes(zip, scene, input, paths)
  else writeLayerNodes(scene, input.tiles, paths)
  writeCollisionNodes(scene, input.tiles, box)
  const fallback = { x: Math.round(input.spawnTile.x + input.spawnTile.width / 2), y: Math.round(input.spawnTile.y + input.spawnTile.height / 2) }
  writeSortedNodes(scene, sprites, { spawn: spawn ?? fallback, scale, firstSheet, script: playerScriptId, box })
  writeOverlayNodes(scene, sprites)
  writeHud(scene, Boolean(spawn))
  zip.file('Map.tscn', scene.toString())
  zip.file('project.godot', projectGodot(input.name, input.pixelCrisp))
  zip.file('README.txt', readmeText(input.characters.map(c => c.name), Boolean(spawn), streams(input)))
  zip.file(GODOT_MANIFEST_NAME, manifestJson(input, paths, spawn, box))
  return { blob: await zip.generateAsync({ type: 'blob' }), spawn }
}
