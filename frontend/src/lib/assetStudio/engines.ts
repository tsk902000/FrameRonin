/**
 * Engine exports of a studio result: a Godot 4 SpriteFrames pack, a Unity package of sliced sprites, and RPG Maker
 * MZ sheets (32 px icons for weapons and items, 48 px tilesets for map objects, 192 px animation cells for effects).
 * Map objects carry their collision into each engine: a body and polygon per object scene in Godot, a custom physics
 * shape per sprite in Unity, and passage flags per tile in RPG Maker.
 */
import JSZip from 'jszip'
import { unitySpritePackage, type UnitySprite } from '../customActions/unityExport'
import { downsampleModeCrisp } from '../pixelScale'
import { canvasFile, context2d, newCanvas } from '../spriteCanvas'
import { LAYER_ORDER, type Collision, type Layer, type Point } from './collision'
import { exportName } from './exports'
import { godotEffectScene, godotObjectScene, godotShowcase, godotWeaponScene, nodeNames } from './godotScenes'
import { DESIGN_FPS, frameRect, type Rect, type ResultRow, type StudioResult } from './results'
import { ANCHOR } from './settings'
import { effectHits, mapShapes, weaponGrips } from './shapes'

const ICON = 32
const ICON_COLUMNS = 16
const TILE = 48
/** Tiles per side of an RPG Maker MZ tileset sheet (768 px). */
const TILESET_SIDE = 16
const TILESET_LETTERS = 'BCDE'
const ANIMATION_CELL = 192
const ANIMATION_COLUMNS = 5
/** RPG Maker MZ tile ids where tilesets B, C, D and E begin. */
const TILESET_BASE = [0, 256, 512, 768]


interface Frame { row: ResultRow; frame: number; rect: Rect }

const round4 = (value: number) => Math.round(value * 10000) / 10000

function framesOf(result: StudioResult, rows: readonly ResultRow[] = result.rows): Frame[] {
  return rows.flatMap(row => Array.from({ length: row.frames }, (_, frame) => ({ row, frame, rect: frameRect(result, row, frame) })))
}

function pixelsOf(sheet: HTMLCanvasElement): ImageData {
  return context2d(sheet).getImageData(0, 0, sheet.width, sheet.height)
}

/** Draws one sheet rectangle at a new size: crisp block sampling when it shrinks, nearest neighbour when it grows. */
function drawSized(ctx: CanvasRenderingContext2D, sheet: HTMLCanvasElement, pixels: ImageData, rect: Rect, left: number, top: number, width: number, height: number) {
  if (width < rect.w || height < rect.h) ctx.putImageData(downsampleModeCrisp(pixels.data, pixels.width, rect.x, rect.y, rect.w, rect.h, width, height), left, top)
  else {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(sheet, rect.x, rect.y, rect.w, rect.h, left, top, width, height)
  }
}

/** Pixels of one map tile (objects) or of one cell (weapons, effects): one Unity unit. */
function unitSize(result: StudioResult): number {
  if (result.kind !== 'object') return result.cell
  const mapped = result.rows.find(row => row.tiles)
  return mapped ? mapped.box[0] / mapped.tiles![0] : result.rows[0]!.box[0]
}

/**
 * Godot 4: the sheet, a SpriteFrames resource with one animation per entry, and a scene that previews it. Map objects
 * also get one scene each with their collision, and the preview shows them all on a Y-sorted floor. Each effect gets
 * a scene whose hit area follows the frame, and each weapon design a scene held at its grip (`<name>.tscn`, or
 * `<name>_<n>.tscn` per design).
 */
export async function godotSpriteFrames(result: StudioResult, sheet: HTMLCanvasElement): Promise<Blob> {
  const name = exportName(result)
  const textures: string[] = []
  const animations = result.rows.map(row => {
    const frames = Array.from({ length: row.frames }, (_, frame) => {
      const rect = frameRect(result, row, frame)
      const id = `frame_${textures.length}`
      textures.push(`[sub_resource type="AtlasTexture" id="${id}"]\natlas = ExtResource("sheet")\nregion = Rect2(${rect.x}, ${rect.y}, ${rect.w}, ${rect.h})`)
      return `{\n"duration": 1.0,\n"texture": SubResource("${id}")\n}`
    })
    const speed = row.designs ? DESIGN_FPS : result.fps
    return `{\n"frames": [${frames.join(', ')}],\n"loop": ${row.loop || row.designs},\n"name": &"${row.slug}",\n"speed": ${speed.toFixed(1)}\n}`
  })
  const resource = [
    `[gd_resource type="SpriteFrames" load_steps=${textures.length + 2} format=3]`,
    `[ext_resource type="Texture2D" path="${name}.png" id="sheet"]`,
    ...textures,
    `[resource]\nanimations = [${animations.join(', ')}]`,
  ].join('\n\n') + '\n'
  const first = result.rows[0]!.slug
  const shapes = mapShapes(result, sheet)
  const names = nodeNames(result.rows)
  const scene = shapes.length ? godotShowcase(shapes, names, unitSize(result)) : [
    '[gd_scene load_steps=2 format=3]',
    `[ext_resource type="SpriteFrames" path="${name}.tres" id="frames"]`,
    `[node name="Preview" type="AnimatedSprite2D"]\ntexture_filter = 1\nsprite_frames = ExtResource("frames")\nanimation = &"${first}"\nautoplay = "${first}"`,
  ].join('\n\n') + '\n'
  const zip = new JSZip()
  zip.file(`${name}.png`, await canvasFile(sheet, `${name}.png`))
  zip.file(`${name}.tres`, resource)
  zip.file(`${name}_preview.tscn`, scene)
  for (const shape of shapes) zip.file(`${shape.row.slug}.tscn`, godotObjectScene(`${name}.tres`, shape, names.get(shape.row)!))
  if (result.kind === 'effect') {
    const hits = new Map(effectHits(result, sheet).map(hit => [hit.row, hit]))
    for (const row of result.rows) zip.file(`${row.slug}.tscn`, godotEffectScene(`${name}.tres`, row, hits.get(row), names.get(row)!))
  }
  // A design's scene is <name>_<n>, numbered from 1 like the ZIP's design files; <name>_design<n> for all of a weapon's
  // designs when another weapon is called <name>_<n>.
  const slugs = new Set(result.rows.map(row => row.slug))
  for (const { row, frames } of weaponGrips(result, sheet)) {
    const clash = frames.some((_, frame) => slugs.has(`${row.slug}_${frame + 1}`))
    frames.forEach((points, frame) => {
      if (!points) return
      const file = row.frames === 1 ? row.slug : `${row.slug}_${clash ? 'design' : ''}${frame + 1}`
      zip.file(`${file}.tscn`, godotWeaponScene(`${name}.tres`, row, frame, points, row.frames > 1 ? `${names.get(row)}${frame + 1}` : names.get(row)!))
    })
  }
  return zip.generateAsync({ type: 'blob' })
}

/**
 * Unity: the sheet sliced into one sprite per frame (`<name>_<frame>`), one unit per cell or map tile. Effects also
 * carry their clip list, so the editor script builds the animation clips and an Animator Controller on import. A map
 * object's sprites carry its footprint as their custom physics shape, which a PolygonCollider2D or a Tilemap
 * Collider 2D picks up; `<name>.collision.json` says which are triggers and how each sorts among characters. An
 * effect's sprites carry the hit area of their own frame, and `<name>.hits.json` lists the frames that hit. A
 * weapon's sprites pivot on its grip and carry its outline; `<name>.grips.json` gives each grip and tip.
 */
export async function unityStudioPackage(result: StudioResult, sheet: HTMLCanvasElement): Promise<Blob> {
  const shapes = new Map(mapShapes(result, sheet).map(shape => [shape.row, shape]))
  const hits = new Map(effectHits(result, sheet).map(hit => [hit.row, hit]))
  const grips = new Map(weaponGrips(result, sheet).map(grip => [grip.row, grip]))
  const sprites = framesOf(result).map(({ row, frame, rect }): UnitySprite => {
    const hit = hits.get(row)?.frames[frame]
    const points = grips.get(row)?.frames[frame]
    const shape = shapes.get(row)?.shape ?? (hit?.active ? hit.shape : null) ?? points?.outline
    // Unity measures a physics shape from the middle of the sprite, with y up, and a pivot from its bottom left.
    const physicsShape = shape?.map(([x, y]): Point => [x - rect.w / 2, rect.h / 2 - y])
    const pivot = points ? [round4(points.grip[0] / rect.w), round4(1 - points.grip[1] / rect.h)] as const : undefined
    return {
      name: `${row.slug}_${frame}`, x: rect.x, y: sheet.height - rect.y - rect.h, w: rect.w, h: rect.h,
      ...(physicsShape ? { physicsShape } : {}), ...(pivot ? { pivot } : {}),
    }
  })
  const collision = shapes.size ? [{
    suffix: '.collision.json',
    text: JSON.stringify({
      pixelsPerUnit: unitSize(result),
      objects: [...shapes.values()].map(({ row, blocking }) => ({
        name: row.slug, sprites: Array.from({ length: row.frames }, (_, frame) => `${row.slug}_${frame}`), collision: blocking.collision,
        isTrigger: blocking.collision === 'trigger', layer: blocking.layer, sortingOrder: LAYER_ORDER[blocking.layer],
      })),
    }, null, 2),
  }] : []
  const hitList = hits.size ? [{
    suffix: '.hits.json',
    text: JSON.stringify({
      pixelsPerUnit: unitSize(result),
      effects: [...hits.values()].map(({ row, frames }) => ({
        name: row.slug, activeFrames: frames.flatMap((frame, index) => frame.active && frame.shape ? [index] : []),
      })),
    }, null, 2),
  }] : []
  const gripList = grips.size ? [{
    suffix: '.grips.json',
    text: JSON.stringify({
      pixelsPerUnit: unitSize(result),
      weapons: [...grips.values()].flatMap(({ row, frames }) => frames.flatMap((points, frame) => points ? [{
        sprite: `${row.slug}_${frame}`, grip: points.grip, placed: points.placed,
        // From the grip (the pivot) to the tip, in pixels with y up.
        tip: points.tip ? [points.tip[0] - points.grip[0], points.grip[1] - points.tip[1]] : null,
      }] : [])),
    }, null, 2),
  }] : []
  const { blob } = await unitySpritePackage({
    name: exportName(result), texture: sheet, pixelsPerUnit: unitSize(result), pivot: ANCHOR[result.kind], sprites,
    files: [...collision, ...hitList, ...gripList],
    animation: result.kind === 'effect'
      ? { fps: result.fps, clips: result.rows.map(row => ({ name: row.slug, frames: row.frames, loop: row.loop })) } : undefined,
  })
  return blob
}

/** Entries that are icons: every weapon, and the objects that have no size on the map. */
export function iconRows(result: StudioResult): ResultRow[] {
  return result.kind === 'effect' ? [] : result.rows.filter(row => !row.tiles)
}

/** Objects placed on a map, which go to a tileset. */
export function mapRows(result: StudioResult): ResultRow[] {
  return result.kind === 'object' ? result.rows.filter(row => row.tiles) : []
}

/**
 * RPG Maker MZ icons: 32 px cells, 16 per row, in the order of the result, ready to add to img/system/IconSet.png.
 * One scale serves the whole sheet, so relative sizes survive: the largest sprite shrinks to fit a cell, or all grow
 * by a whole factor when even the largest is small.
 */
export function rpgMakerIcons(result: StudioResult, sheet: HTMLCanvasElement): HTMLCanvasElement {
  const frames = framesOf(result, iconRows(result))
  const canvas = newCanvas(ICON_COLUMNS * ICON, Math.max(1, Math.ceil(frames.length / ICON_COLUMNS)) * ICON)
  const ctx = context2d(canvas)
  const pixels = pixelsOf(sheet)
  const fit = ICON / Math.max(1, ...frames.map(({ rect }) => Math.max(rect.w, rect.h)))
  const scale = fit >= 1 ? Math.floor(fit) : fit
  frames.forEach(({ rect }, index) => {
    const width = Math.max(1, Math.round(rect.w * scale)), height = Math.max(1, Math.round(rect.h * scale))
    drawSized(ctx, sheet, pixels, rect, (index % ICON_COLUMNS) * ICON + Math.round((ICON - width) / 2),
      Math.floor(index / ICON_COLUMNS) * ICON + Math.round((ICON - height) / 2), width, height)
  })
  return canvas
}

/** RPG Maker MZ animations: one sheet of 192 px cells, five per row, for each effect (img/animations). */
export async function rpgMakerAnimations(result: StudioResult, sheet: HTMLCanvasElement): Promise<Blob> {
  const zip = new JSZip()
  for (const row of result.rows) {
    const canvas = newCanvas(ANIMATION_COLUMNS * ANIMATION_CELL, Math.ceil(row.frames / ANIMATION_COLUMNS) * ANIMATION_CELL)
    const ctx = context2d(canvas)
    // Soft glow is resampled smoothly unless the cell grows by a whole factor.
    ctx.imageSmoothingEnabled = ANIMATION_CELL % result.cell !== 0
    ctx.imageSmoothingQuality = 'high'
    framesOf(result, [row]).forEach(({ rect }, index) => ctx.drawImage(sheet, rect.x, rect.y, rect.w, rect.h,
      (index % ANIMATION_COLUMNS) * ANIMATION_CELL, Math.floor(index / ANIMATION_COLUMNS) * ANIMATION_CELL, ANIMATION_CELL, ANIMATION_CELL))
    const path = `img/animations/${row.slug}.png`
    zip.file(path, await canvasFile(canvas, path))
  }
  return zip.generateAsync({ type: 'blob' })
}

export interface TilePlacement {
  name: string; frame: number; sheet: string; x: number; y: number; width: number; height: number
  collision: Collision; layer: Layer
  /** Passage flag of each tile of the object, rows from the top: 0 passable (○), 15 blocked (×), 16 over characters (☆). */
  flags: number[][]
}

const TILESET_NOTE = [
  'Copy img/tilesets into your project and pick the sheets as tilesets B, C, D and E (in that order) of a tileset in the Database.',
  'tiles.json lists where each object lies on its sheet and the passage of each of its tiles: 0 passable (○), 15 blocked (×), 16 drawn over characters (☆).',
  '"passage" maps RPG Maker tile ids to those flags. The editor sets them per tile under Passage; to apply them all at once, close the editor',
  'and, in data/Tilesets.json, set flags[id] = value for every entry of the tileset that uses these sheets.',
  'Objects marked as triggers stay passable: put an event on them to react when a character steps there.',
].join('\n')

/** RPG Maker MZ tile id of a tile on a B to E sheet: each sheet holds two 8-tile-wide halves, left half first. */
function tileId(sheet: number, x: number, y: number): number | null {
  const start = TILESET_BASE[sheet]
  return start === undefined ? null : start + (x >= 8 ? 128 : 0) + y * 8 + (x % 8)
}

/** Tileset sheets are B to E in RPG Maker MZ; any beyond those are numbered. */
function tilesetLabel(index: number): string {
  return TILESET_LETTERS[index] ?? `extra${index + 1 - TILESET_LETTERS.length}`
}

/**
 * RPG Maker MZ tilesets: map objects at 48 px per tile on 768 px sheets (B, then C to E), placed left to right in
 * shelves. The first tile of sheet B stays empty, as the engine expects. tiles.json lists where each object went.
 */
export async function rpgMakerTilesets(result: StudioResult, sheet: HTMLCanvasElement): Promise<Blob> {
  const pixels = pixelsOf(sheet)
  const blank = () => newCanvas(TILESET_SIDE * TILE, TILESET_SIDE * TILE)
  const sheets = [blank()]
  const placements: TilePlacement[] = []
  const passage: Record<string, number> = {}
  const shapes = new Map(mapShapes(result, sheet).map(shape => [shape.row, shape]))
  let x = 1, y = 0, shelf = 0
  for (const { row, frame, rect } of framesOf(result, mapRows(result))) {
    const [width, height] = row.tiles!
    if (x + width > TILESET_SIDE) { x = 0; y += shelf; shelf = 0 }
    if (y + height > TILESET_SIDE) { sheets.push(blank()); x = 0; y = 0; shelf = 0 }
    drawSized(context2d(sheets.at(-1)!), sheet, pixels, rect, x * TILE, y * TILE, width * TILE, height * TILE)
    const { blocking, flags } = shapes.get(row)!
    placements.push({ name: row.slug, frame, sheet: tilesetLabel(sheets.length - 1), x, y, width, height, ...blocking, flags })
    flags.forEach((line, dy) => line.forEach((flag, dx) => {
      const id = tileId(sheets.length - 1, x + dx, y + dy)
      if (id !== null) passage[id] = flag
    }))
    x += width
    shelf = Math.max(shelf, height)
  }
  const zip = new JSZip()
  const name = exportName(result)
  for (const [index, canvas] of sheets.entries()) {
    const path = `img/tilesets/${name}_${tilesetLabel(index)}.png`
    zip.file(path, await canvasFile(canvas, path))
  }
  zip.file('tiles.json', JSON.stringify({ tile: TILE, placements, passage }, null, 2))
  zip.file('README.txt', TILESET_NOTE + '\n')
  return zip.generateAsync({ type: 'blob' })
}
