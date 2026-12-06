// Writes the region-tiled terrain of a world export into world/: per region a GLB (LOD0 and LOD1) and a scene with
// its HeightMapShape3D collision chunk, one far.glb holding every region's quarter-resolution level, the manifest the
// loader reads, the loader script and, on the detail grid, the heights TerrainData uses for lookups and edits.
import type JSZip from 'jszip'
import { paintColors } from './terrainPaint'
import { surfaceColors } from './worldClimate'
import { SceneText } from './worldGodotScene'
import { patchesGLB, regionPatch, skirtDepth, type PatchPart, type RegionGrid } from './worldRegionMesh'
import { REGION_LOD_STEPS, regionDistances, type RegionPlan } from './worldRegionPlan'
import {
  REGION_FAR_FILE, REGION_HEIGHTS_FILE, REGION_LOADER_SCRIPT, REGION_MANIFEST_FILE, REGION_MANIFEST_FORMAT, REGIONS_DIR, TERRAIN_REGIONS_GD,
} from './worldRegionScript'
import { worldField } from './worldSample'
import type { GeneratedWorld } from './worldTypes'

/** Godot import settings for region GLBs: the levels are made here, so no automatic LODs or shadow meshes. */
export const REGION_GLB_IMPORT = [
  '[remap]', '', 'importer="scene"', 'type="PackedScene"', '', '[params]', '',
  'meshes/generate_lods=false', 'meshes/create_shadow_meshes=false', 'meshes/light_baking=1', '',
].join('\n')

/** One region in regions.json: grid coordinates, its scene file, centre (metres), whether holes cut it, skirt depth. */
export interface RegionEntry { x: number; z: number; scene: string; center: [number, number, number]; holes: boolean; skirt: number }

const round3 = (n: number): number => Math.round(n * 1000) / 1000
const num = (n: number): string => {
  const v = round3(n)
  return Object.is(v, -0) ? '0' : String(v)
}
const vec3 = (x: number, y: number, z: number) => `Vector3(${num(x)}, ${num(y)}, ${num(z)})`
export const regionName = (x: number, z: number): string => `r_${x}_${z}`

/** The mesh grid of a plan (the detail grid or the generator grid) with its colours and, for painted worlds, holes. */
export function regionGrid(world: GeneratedWorld, plan: RegionPlan): RegionGrid {
  const { terrain } = world
  const heights = plan.detail && world.detail ? world.detail.heights : terrain.heights
  if (heights.length !== plan.side * plan.side) throw new Error('The region plan does not match the terrain grid')
  const colors = terrain.paint ? paintColors(terrain.paint) : surfaceColors(worldField(world), world.biomes)
  return {
    side: plan.side, span: terrain.span, relief: terrain.relief, heights, colors, colorSide: terrain.side,
    // A refined world on the detail grid: its holes are cut where TerrainData (terrain_layers.gd) will find them.
    ...(terrain.paint ? { holes: resampleNearest(terrain.paint.holes, terrain.side, plan.side) } : {}),
  }
}

/**
 * A from × from byte layer on a to × to grid, sampled like Godot's Image.resize with INTERPOLATE_NEAREST (source
 * index floor(i · from / to)), which terrain_layers.gd uses to put the paint layers on the detail grid at load.
 */
export function resampleNearest(layer: Uint8Array, from: number, to: number): Uint8Array {
  if (from === to) return layer
  const out = new Uint8Array(to * to)
  for (let z = 0; z < to; z++) {
    const row = Math.floor(z * from / to) * from
    for (let x = 0; x < to; x++) out[z * to + x] = layer[row + Math.floor(x * from / to)]
  }
  return out
}

/** HeightMapShape3D map_data of one region: heights in grid steps (the shape is scaled by the step). */
function collisionData(grid: RegionGrid, cells: number, rx: number, rz: number): string {
  const scale = grid.relief / (grid.span / (grid.side - 1)), values: string[] = []
  for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) {
    values.push((grid.heights[(rz * cells + j) * grid.side + rx * cells + i] * scale).toFixed(5))
  }
  return values.join(',')
}

function hasHoles(grid: RegionGrid, cells: number, rx: number, rz: number): boolean {
  if (!grid.holes) return false
  for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) if (grid.holes[(rz * cells + j) * grid.side + rx * cells + i]) return true
  return false
}

/** Centre of region (rx, rz) in metres, at the height of its middle sample. */
function regionCentre(grid: RegionGrid, cells: number, rx: number, rz: number): [number, number, number] {
  const step = grid.span / (grid.side - 1), size = cells * step, half = cells / 2
  const middle = grid.heights[(rz * cells + half) * grid.side + rx * cells + half] * grid.relief
  return [round3((rx + 0.5) * size - grid.span / 2), round3(middle), round3((rz + 0.5) * size - grid.span / 2)]
}

/** regions/r_X_Z.tscn: the region's GLB (when any of it is left after holes) and its collision chunk. */
export function regionScene(grid: RegionGrid, cells: number, rx: number, rz: number, mesh: boolean): string {
  const step = grid.span / (grid.side - 1), [cx, , cz] = regionCentre(grid, cells, rx, rz)
  const scene = new SceneText()
  const glb = mesh ? scene.ext('PackedScene', `res://world/${REGIONS_DIR}/${regionName(rx, rz)}.glb`) : ''
  const shape = scene.sub('HeightMapShape3D', 'GroundShape', ['map_width = ' + (cells + 1), 'map_depth = ' + (cells + 1),
    'map_data = PackedFloat32Array(' + collisionData(grid, cells, rx, rz) + ')'])
  scene.node(`Region_${rx}_${rz}`, { type: 'Node3D' }, null, [`metadata/region = Vector2i(${rx}, ${rz})`])
  if (glb) scene.node('Mesh', { instance: glb }, '.')
  scene.node('Ground', { type: 'StaticBody3D' }, '.')
  scene.node('Shape', { type: 'CollisionShape3D' }, 'Ground', ['position = ' + vec3(cx, 0, cz), 'scale = ' + vec3(step, step, step), 'shape = ' + shape])
  return scene.toString()
}

/** regions/regions.json: the layout, level and streaming distances, and every region. */
export function regionManifest(plan: RegionPlan, grid: RegionGrid, entries: readonly RegionEntry[]): string {
  const d = regionDistances(grid.span, plan.count)
  return JSON.stringify({
    format: REGION_MANIFEST_FORMAT, count: plan.count, cells: plan.cells, side: plan.side, detail: plan.detail,
    span: grid.span, relief: grid.relief, step: grid.span / (grid.side - 1), lodSteps: REGION_LOD_STEPS,
    regionSize: round3(d.regionSize), lod0End: round3(d.lod0End), lod1End: round3(d.lod1End), margin: round3(d.margin),
    loadRadius: round3(d.loadRadius), unloadRadius: round3(d.unloadRadius), regions: entries,
  })
}

/** Writes one region's GLB and scene; returns its manifest entry and its far level (null when holes cut it all). */
async function writeRegion(zip: JSZip, grid: RegionGrid, plan: RegionPlan, rx: number, rz: number): Promise<{ entry: RegionEntry; far: PatchPart | null }> {
  const { cells } = plan, name = regionName(rx, rz), dir = `world/${REGIONS_DIR}`
  const skirt = round3(skirtDepth(grid, cells, rx, rz, REGION_LOD_STEPS))
  const glb = await patchesGLB(REGION_LOD_STEPS.slice(0, 2).map((step, level) => ({ name: 'LOD' + level, mesh: regionPatch(grid, cells, rx, rz, step, skirt) })))
  if (glb) {
    zip.file(`${dir}/${name}.glb`, glb)
    zip.file(`${dir}/${name}.glb.import`, REGION_GLB_IMPORT)
  }
  zip.file(`${dir}/${name}.tscn`, regionScene(grid, cells, rx, rz, Boolean(glb)))
  const farMesh = regionPatch(grid, cells, rx, rz, REGION_LOD_STEPS[2], skirt)
  return {
    entry: { x: rx, z: rz, scene: `${name}.tscn`, center: regionCentre(grid, cells, rx, rz), holes: hasHoles(grid, cells, rx, rz), skirt },
    far: farMesh.indices.length ? { name: `Far_${rx}_${rz}`, mesh: farMesh } : null,
  }
}

/** Little-endian float32 heights of the mesh grid (TerrainData's height_path). */
function heightsFile(heights: Float32Array): Uint8Array {
  const bytes = new Uint8Array(heights.length * 4), view = new DataView(bytes.buffer)
  heights.forEach((h, i) => view.setFloat32(i * 4, h, true))
  return bytes
}

/**
 * Writes every region (one at a time, so only one region's full-resolution arrays are alive), far.glb, the manifest,
 * terrain_regions.gd and, on the detail grid, regions/heights.f32. `world` must already be scaled for export.
 */
export async function writeRegions(zip: JSZip, world: GeneratedWorld, plan: RegionPlan): Promise<RegionEntry[]> {
  const grid = regionGrid(world, plan)
  const entries: RegionEntry[] = [], far: PatchPart[] = []
  for (let rz = 0; rz < plan.count; rz++) for (let rx = 0; rx < plan.count; rx++) {
    const region = await writeRegion(zip, grid, plan, rx, rz)
    entries.push(region.entry)
    if (region.far) far.push(region.far)
  }
  const farGlb = await patchesGLB(far)
  if (!farGlb) throw new Error('Holes cut away every terrain region')
  zip.file(`world/${REGION_FAR_FILE}`, farGlb)
  zip.file(`world/${REGION_FAR_FILE}.import`, REGION_GLB_IMPORT)
  zip.file(`world/${REGION_MANIFEST_FILE}`, regionManifest(plan, grid, entries))
  if (plan.detail) zip.file(`world/${REGION_HEIGHTS_FILE}`, heightsFile(grid.heights))
  zip.file(`world/${REGION_LOADER_SCRIPT}`, TERRAIN_REGIONS_GD)
  return entries
}
