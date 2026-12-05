import JSZip from 'jszip'
import { generateTerrain, terrainGLB, type Surface, type Terrain } from './terrain'

export interface WorldOptions {
  seed: string
  shape: 'island' | 'mainland'
  surface: Surface
  side: 65 | 129
  span: number
  water: number
  siteCount: number
}

export interface WorldSite {
  x: number
  y: number
  z: number
  gridX: number
  gridZ: number
  radius: number
}

export interface GeneratedWorld {
  terrain: Terrain
  seaLevel: number
  sites: WorldSite[]
  options: WorldOptions
}

export const defaultWorld: WorldOptions = {
  seed: 'Jade Coast', shape: 'island', surface: 'highlands', side: 65, span: 192, water: 28, siteCount: 4,
}

export function generateWorld(overrides: Partial<WorldOptions> = {}): GeneratedWorld {
  const options = { ...defaultWorld, ...overrides }
  const { seed, side, shape, span, surface, water, siteCount } = options
  if (![65, 129].includes(side) || !Number.isFinite(span) || span < 64 || span > 512 ||
      !Number.isFinite(water) || water < 0 || water > 65 || !Number.isInteger(siteCount) ||
      siteCount < 1 || siteCount > 8 || typeof seed !== 'string' || seed.length > 128 ||
      !['mainland', 'island'].includes(shape) || !['highlands', 'alpine', 'desert'].includes(surface)) {
    throw new Error('Invalid world parameters')
  }
  const terrain = { ...generateTerrain(seed, side), surface, span, relief: span * 0.18 }
  const { heights, relief } = terrain
  const step = span / (side - 1)
  for (let i = 0; i < heights.length; i++) {
    const x = i % side / (side - 1) * 2 - 1
    const z = Math.floor(i / side) / (side - 1) * 2 - 1
    const coast = shape === 'island' ? Math.max(0, Math.hypot(x, z) - 0.46) * 1.15 : 0
    heights[i] = Math.max(0, Math.min(1, heights[i] * 1.15 + 0.08 - coast))
  }
  // Rank build sites by gentle slopes and clearance above the shoreline.
  const radius = Math.ceil((side - 1) / 24)
  const margin = radius * 2
  const candidates = []
  for (let z = margin; z < side - margin; z += 2) {
    for (let x = margin; x < side - margin; x += 2) {
      const i = z * side + x, h = heights[i]
      const slope = Math.abs(heights[i - radius] - heights[i + radius]) +
        Math.abs(heights[i - radius * side] - heights[i + radius * side])
      candidates.push({ x, z, score: Math.abs(h - (water / 100 + 0.14)) + slope + Math.max(0, water / 100 - h) * 6 })
    }
  }
  candidates.sort((a, b) => a.score - b.score)
  const sites: WorldSite[] = []
  for (const { x, z } of candidates) {
    if (sites.some(site => Math.hypot(site.gridX - x, site.gridZ - z) < margin * 2)) continue
    const height = Math.max(water / 100 + 0.045, heights[z * side + x])
    for (let dz = -margin; dz <= margin; dz++) for (let dx = -margin; dx <= margin; dx++) {
      const blend = Math.max(0, Math.min(1, 2 - Math.hypot(dx, dz) / radius))
      const index = (z + dz) * side + x + dx
      heights[index] += (height - heights[index]) * blend
    }
    sites.push({ x: x * step - span / 2, z: z * step - span / 2, y: height * relief,
      gridX: x, gridZ: z, radius: (radius - 1) * step })
    if (sites.length === siteCount) break
  }
  return { terrain, options, sites, seaLevel: water / 100 * relief }
}

export function worldTerrainJson({ terrain }: GeneratedWorld) {
  return JSON.stringify({ ...terrain, format: 'frameronin-terrain-1', heights: Array.from(terrain.heights) })
}

export async function writeGodotWorld(zip: JSZip, world: GeneratedWorld) {
  const { terrain, seaLevel, sites } = world
  const { side, span, heights, relief } = terrain
  const step = span / (side - 1)
  zip.file('world/terrain.glb', await terrainGLB(terrain))
  zip.file('world/terrain.project.json', worldTerrainJson(world))
  zip.file('world/settings.json', JSON.stringify({ version: 1, ...world.options, sites }, null, 2))
  const scene = [
    '[gd_scene load_steps=5 format=3]', '',
    '[ext_resource type="PackedScene" path="res://world/terrain.glb" id="1"]', '',
    '[sub_resource type="HeightMapShape3D" id="GroundShape"]', 'map_width = ' + side, 'map_depth = ' + side,
    'map_data = PackedFloat32Array(' + Array.from(heights, h => (h * relief / step).toFixed(6)).join(',') + ')', '',
    '[sub_resource type="StandardMaterial3D" id="WaterMaterial"]',
    'albedo_color = Color(0.07, 0.33, 0.46, 1)', 'roughness = 0.35', '',
    '[sub_resource type="PlaneMesh" id="WaterMesh"]', 'material = SubResource("WaterMaterial")',
    'size = Vector2(' + span + ',' + span + ')', '',
    '[node name="World" type="Node3D"]', '', '[node name="Terrain" parent="." instance=ExtResource("1")]', '',
    '[node name="Ground" type="StaticBody3D" parent="."]', '',
    '[node name="Shape" type="CollisionShape3D" parent="Ground"]',
    'scale = Vector3(' + step + ',' + step + ',' + step + ')', 'shape = SubResource("GroundShape")', '',
    '[node name="Sea" type="MeshInstance3D" parent="."]',
    'position = Vector3(0,' + seaLevel + ',0)', 'mesh = SubResource("WaterMesh")', '',
    '[node name="Sites" type="Node3D" parent="."]', '',
  ]
  sites.forEach((s, i) => scene.push('[node name="Site' + (i + 1) + '" type="Marker3D" parent="Sites"]',
    'position = Vector3(' + [s.x, s.y, s.z].join(',') + ')', 'metadata/build_radius = ' + s.radius, ''))
  zip.file('world/world.tscn', scene.join('\n'))
}

export async function worldProject(world: GeneratedWorld) {
  const zip = new JSZip()
  await writeGodotWorld(zip, world)
  const span = world.terrain.span
  zip.file('project.godot', 'config_version=5\n[application]\nconfig/name="FrameRonin World"\nrun/main_scene="res://overview.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
  zip.file('overview.tscn', [
    '[gd_scene load_steps=2 format=3]', '[ext_resource type="PackedScene" path="res://world/world.tscn" id="1"]',
    '[node name="Overview" type="Node3D"]', '[node name="World" parent="." instance=ExtResource("1")]',
    '[node name="Sun" type="DirectionalLight3D" parent="."]', 'rotation_degrees = Vector3(-55,-25,0)',
    '[node name="Camera" type="Camera3D" parent="."]', 'projection = 1', 'size = ' + span * 1.25,
    'position = Vector3(0,' + span * 0.95 + ',' + span + ')', 'rotation_degrees = Vector3(-42,0,0)', 'current = true', '',
  ].join('\n'))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
