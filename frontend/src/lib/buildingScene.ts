import type { Part, Street, Town, TownItem } from './buildingTypes'
import { apply, compose, eulerYXZ, footprintCorners, itemTransform, partTransform, rotationY, transformPoint, type Affine } from './buildingMath'
import { arrayMeshBody } from './buildingArrayMesh'
import { partsFor } from './buildingEaves'
import { doorLampPoint, isLamp, townLightsBlocks } from './buildingLights'
import { buildingScriptResource, editableBuildingNode, type EditableBuildingOptions } from './buildingNodeScene'
import { STONE } from './buildingParts'

/** Writes a Godot 4 .tscn (text scene) for a generated town, optionally placed on terrain. */

export type SceneOptions = {
  /** World position of the Settlement root node. */
  origin?: { x: number; y: number; z: number }
  /** Ground height at a world position (origin + local x/z); buildings, props and streets follow it. */
  heightAt?: (x: number, z: number) => number
  useWallTexture?: boolean
  rootName?: string
  /** Emissive windows and lamps plus OmniLight3D nodes; defaults to town.night. With dayNight it is the starting state. */
  night?: boolean
  /**
   * Always writes the lamps and window glow, plus a TownLights node that switches them with the time_of_day of a
   * FrameRonin world environment (group "frameronin_environment"), or with its own `night` flag when there is none.
   */
  dayNight?: boolean
  /** Upturned eaves as curved ArrayMesh surfaces instead of primitive skirts and corner pieces. */
  curvedEaves?: boolean
  maxLights?: number
  /**
   * A WorldEnvironment and a sun for a town opened on its own, lit for the starting time of day; `ambient` (0.1-1)
   * is the night ambient brightness chosen in the preview. Leave it out when the town goes into a lit level.
   */
  environment?: { ambient: number }
  /**
   * Buildings as FrameRoninBuilding nodes of the FrameRonin Building add-on (addons/frameronin_building must be in the
   * project): their recipe parameters become Inspector properties and the add-on builds meshes, collision and lamps.
   */
  editableBuildings?: boolean
}

/** Window glow: whether glow parts get emission, and its starting strength (the TownLights node changes it at runtime). */
type Glow = { emit: boolean; energy: number }
const GLOW_ENERGY = 2.5

const fmt = (n: number) => {
  const v = Number(n.toFixed(4))
  return Object.is(v, -0) ? '0' : String(v)
}
const vec = (x: number, y: number, z: number) => `Vector3(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`
const colour = (hex: string) => `Color(${[1, 3, 5].map(i => fmt(parseInt(hex.slice(i, i + 2), 16) / 255)).join(', ')}, 1)`
const nodeName = (raw: string) => raw.replace(/[^A-Za-z0-9_]/g, '_')
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const

/** Godot's text format lists the basis row by row (Basis(xx, xy, xz, yx, ...)), then the origin. */
export function transform3D(t: Affine): string {
  return `Transform3D(${[...t.basis, ...t.origin].map(fmt).join(', ')})`
}

type Resources = { blocks: string[]; mesh: (p: Part) => string; shape: (p: Part) => string }

function createResources(glowing: Glow, textured: boolean): Resources {
  const blocks: string[] = [], keys = new Map<string, string>()
  const add = (key: string, type: string, body: string): string => {
    const known = keys.get(key)
    if (known) return known
    const id = `${type}_${keys.size + 1}`
    keys.set(key, id)
    blocks.push(`[sub_resource type="${type}" id="${id}"]\n${body}`)
    return id
  }
  const material = (p: Part): string => {
    const glow = glowing.emit && p.role === 'glow', wall = textured && p.role === 'wall'
    const lines = [`albedo_color = ${colour(p.color)}`]
    if (wall) lines.push('albedo_texture = ExtResource("WallTexture")', 'uv1_triplanar = true', 'uv1_scale = Vector3(0.35, 0.35, 0.35)')
    if (glow) lines.push('emission_enabled = true', `emission = ${colour(p.color)}`, `emission_energy_multiplier = ${fmt(glowing.energy)}`)
    return add(`m|${p.color}|${glow}|${wall}`, 'StandardMaterial3D', lines.join('\n'))
  }
  const mesh = (p: Part): string => {
    const materialId = material(p), m = `material = SubResource("${materialId}")`
    switch (p.shape) {
      case 'mesh': {
        if (!p.mesh) throw Error(`Mesh part ${p.name} has no triangles`)
        const body = arrayMeshBody(p.mesh, materialId, fmt)
        return add(`a|${body}`, 'ArrayMesh', body)
      }
      case 'prism': return add(`p|${p.w}|${p.h}|${p.d}|${p.apex ?? 0.5}|${m}`, 'PrismMesh', `${m}\nleft_to_right = ${fmt(p.apex ?? 0.5)}\nsize = ${vec(p.w, p.h, p.d)}`)
      case 'cylinder': return add(`c|${p.h}|${p.top ?? 1}|${p.segments ?? 8}|${m}`, 'CylinderMesh',
        `${m}\ntop_radius = ${fmt(p.top ?? 1)}\nbottom_radius = 1.0\nheight = ${fmt(p.h)}\nradial_segments = ${p.segments ?? 8}\nrings = 0`)
      case 'dome': return add(`d|${p.segments ?? 10}|${m}`, 'SphereMesh', `${m}\nradius = 1.0\nheight = 1.0\nradial_segments = ${p.segments ?? 10}\nrings = 6\nis_hemisphere = true`)
      default: return add(`b|${p.w}|${p.h}|${p.d}|${m}`, 'BoxMesh', `${m}\nsize = ${vec(p.w, p.h, p.d)}`)
    }
  }
  const shape = (p: Part): string => {
    if (p.shape === 'cylinder') {
      const radius = Math.min(p.w, p.d) / 2
      return add(`sc|${radius}|${p.h}`, 'CylinderShape3D', `radius = ${fmt(radius)}\nheight = ${fmt(p.h)}`)
    }
    return add(`sb|${p.w}|${p.h}|${p.d}`, 'BoxShape3D', `size = ${vec(p.w, p.h, p.d)}`)
  }
  return { blocks, mesh, shape }
}

type Light = { x: number; y: number; z: number }
type Writer = { res: Resources; nodes: string[]; lights: Light[]; options: SceneOptions }

function partNodes(w: Writer, parent: string, parts: readonly Part[], frame: Affine): void {
  for (const p of parts) {
    w.nodes.push(`[node name="${p.name}" type="MeshInstance3D" parent="${parent}"]\ntransform = ${transform3D(partTransform(p))}\nmesh = SubResource("${w.res.mesh(p)}")`)
    if (p.solid && p.shape !== 'prism' && p.shape !== 'dome') {
      const t: Affine = { basis: eulerYXZ(p.rx, p.ry, p.rz), origin: [p.x, p.y, p.z] }
      w.nodes.push(`[node name="${p.name}Collision" type="CollisionShape3D" parent="${parent}"]\ntransform = ${transform3D(t)}\nshape = SubResource("${w.res.shape(p)}")`)
    }
    if (isLamp(p)) {
      const at = compose(frame, { basis: IDENTITY, origin: [p.x, p.y, p.z] }).origin
      w.lights.push({ x: at[0], y: at[1] - 0.3, z: at[2] })
    }
  }
}

/** A lamp over the front door of a building that has no lanterns of its own. */
function doorLight(w: Writer, item: TownItem, frame: Affine): void {
  const door = item.kind === 'building' ? doorLampPoint(item.parts) : null
  if (!door) return
  const at = transformPoint(frame, door)
  w.lights.push({ x: at[0], y: at[1], z: at[2] })
}

/** Ground height under an item: the highest footprint sample, so nothing is buried; plus the lowest for a footing. */
function groundUnder(item: TownItem, o: SceneOptions): { top: number; low: number } {
  const heightAt = o.heightAt
  if (!heightAt) return { top: 0, low: 0 }
  const origin = o.origin ?? { x: 0, y: 0, z: 0 }
  const inset = -Math.min(item.footprint.w, item.footprint.d) * 0.15
  const samples = [...footprintCorners(item, inset), [item.x, item.z] as [number, number]].map(([x, z]) => heightAt(origin.x + x, origin.z + z) - origin.y)
  if (samples.some(h => !Number.isFinite(h))) throw Error('heightAt returned a non-finite height')
  return { top: Math.max(...samples), low: Math.min(...samples) }
}

function itemNodes(w: Writer, group: string, item: TownItem, name: string): void {
  const ground = groundUnder(item, w.options)
  const frame = itemTransform(item, ground.top)
  const meta = [`metadata/frameronin_id = "${item.id}"`, `metadata/frameronin_class = "${item.classId}"`]
  w.nodes.push(`[node name="${name}" type="StaticBody3D" parent="${group}"]\ntransform = ${transform3D(frame)}\n${meta.join('\n')}`)
  // On terrain a raised building (height offset) stands on its footing instead of floating above the ground.
  const raised = w.options.heightAt ? Math.max(0, item.y) : 0
  const drop = ground.top - ground.low + raised
  const thin = item.classId === 'enclosure-fence' || item.classId === 'enclosure-palisade'
  const footing: Part[] = drop > 0.05 && !thin ? [{
    name: 'Footing', x: 0, y: -(drop + 0.3) / 2, z: 0, w: (item.params?.width ?? item.footprint.w * 0.8) + 0.6,
    h: drop + 0.3, d: (item.params?.depth ?? item.footprint.d * 0.8) + 0.6, color: STONE, solid: true,
  }] : []
  const lamps = w.lights.length
  partNodes(w, `${group}/${name}`, [...footing, ...partsFor(item.parts, !!w.options.curvedEaves)], frame)
  if (w.lights.length === lamps) doorLight(w, item, frame)
}

/** An editable building: the same placement and footing as itemNodes, but parameters instead of part nodes. */
function editableItemNode(w: Writer, item: TownItem, name: string, o: Omit<EditableBuildingOptions, 'curvedEaves' | 'wallTexture'>): void {
  const ground = groundUnder(item, w.options)
  const drop = ground.top - ground.low + (w.options.heightAt ? Math.max(0, item.y) : 0)
  w.nodes.push(editableBuildingNode(item, name, 'Buildings', transform3D(itemTransform(item, ground.top)), drop > 0.05 ? drop : 0,
    { ...o, curvedEaves: !!w.options.curvedEaves, wallTexture: !!w.options.useWallTexture }))
}

function streetNodes(w: Writer, street: Street, index: number): void {
  const origin = w.options.origin ?? { x: 0, y: 0, z: 0 }, heightAt = w.options.heightAt
  const h = (x: number, z: number) => heightAt ? heightAt(origin.x + x, origin.z + z) - origin.y : 0
  let piece = 0
  street.points.forEach((b, i) => {
    if (i === 0) return
    const a = street.points[i - 1], length = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = heightAt ? Math.max(1, Math.ceil(length / 4)) : 1
    for (let k = 0; k < steps; k++) {
      const x0 = a.x + (b.x - a.x) * k / steps, z0 = a.z + (b.z - a.z) * k / steps
      const x1 = a.x + (b.x - a.x) * (k + 1) / steps, z1 = a.z + (b.z - a.z) * (k + 1) / steps
      const y0 = h(x0, z0), y1 = h(x1, z1), run = length / steps
      const part: Part = { name: `Street${index}_${piece++}`, x: 0, y: 0, z: 0, w: street.width, h: 0.06, d: Math.hypot(run, y1 - y0) + 0.3, color: street.color }
      const t: Affine = { basis: eulerYXZ(-Math.atan2(y1 - y0, run), Math.atan2(x1 - x0, z1 - z0)), origin: [(x0 + x1) / 2, (y0 + y1) / 2 + 0.03, (z0 + z1) / 2] }
      w.nodes.push(`[node name="${part.name}" type="MeshInstance3D" parent="Streets"]\ntransform = ${transform3D(t)}\nmesh = SubResource("${w.res.mesh(part)}")`)
    }
  })
}

/** Godot 4 scene for a town. Root "Settlement" sits at `origin`; heightAt receives world x/z. */
export function renderTownScene(town: Town, options: SceneOptions = {}): string {
  const night = options.night ?? town.night, cycle = !!options.dayNight
  const glow: Glow = { emit: night || cycle, energy: night ? GLOW_ENERGY : 0 }
  const w: Writer = { res: createResources(glow, !!options.useWallTexture), nodes: [], lights: [], options }
  const origin = options.origin ?? { x: 0, y: 0, z: 0 }
  w.nodes.push(`[node name="${nodeName(options.rootName ?? 'Settlement')}" type="Node3D"]\ntransform = ${transform3D({ basis: IDENTITY, origin: [origin.x, origin.y, origin.z] })}`)
  if (town.streets.length) {
    w.nodes.push('[node name="Streets" type="Node3D" parent="."]')
    town.streets.forEach((s, i) => streetNodes(w, s, i + 1))
  }
  w.nodes.push('[node name="Buildings" type="Node3D" parent="."]')
  town.buildings.forEach((b, i) => options.editableBuildings
    ? editableItemNode(w, b, nodeName(`B${i + 1}_${b.classId}`), { night, glow: night || cycle })
    : itemNodes(w, 'Buildings', b, nodeName(`B${i + 1}_${b.classId}`)))
  if (town.props.length) {
    w.nodes.push('[node name="Props" type="Node3D" parent="."]')
    town.props.forEach(p => itemNodes(w, 'Props', p, nodeName(p.id.charAt(0).toUpperCase() + p.id.slice(1))))
  }
  if ((night || cycle) && w.lights.length) {
    w.nodes.push('[node name="Lights" type="Node3D" parent="."]')
    const hidden = night ? '' : '\nvisible = false'
    w.lights.slice(0, options.maxLights ?? 48).forEach((l, i) => w.nodes.push(
      `[node name="Light${i + 1}" type="OmniLight3D" parent="Lights"]\ntransform = ${transform3D({ basis: IDENTITY, origin: [l.x, l.y, l.z] })}${hidden}\nlight_color = Color(1, 0.72, 0.45, 1)\nlight_energy = 1.4\nomni_range = 6.0`))
  }
  if (cycle) {
    const controller = townLightsBlocks(night)
    w.res.blocks.push(controller.resource)
    w.nodes.push(controller.node)
  }
  if (options.environment) {
    const lighting = environmentBlocks(night, options.environment.ambient)
    w.res.blocks.push(lighting.resource)
    w.nodes.push(...lighting.nodes)
  }
  const external = [
    ...(options.useWallTexture ? ['[ext_resource type="Texture2D" path="wall.png" id="WallTexture"]'] : []),
    ...(options.editableBuildings ? [buildingScriptResource()] : []),
  ]
  return [`[gd_scene load_steps=${w.res.blocks.length + external.length + 1} format=3]`, ...external, ...w.res.blocks, ...w.nodes, ''].join('\n\n')
}

/** Preview lighting for a standalone town: sky colour, ambient light and a sun (or moonlight at night). */
function environmentBlocks(night: boolean, ambient: number): { resource: string; nodes: string[] } {
  const level = Math.min(1, Math.max(0.1, ambient))
  const resource = ['[sub_resource type="Environment" id="TownEnvironment"]', 'background_mode = 1',
    night ? 'background_color = Color(0.04, 0.06, 0.12, 1)' : 'background_color = Color(0.62, 0.72, 0.82, 1)', 'ambient_light_source = 2',
    night ? 'ambient_light_color = Color(0.45, 0.5, 0.75, 1)' : 'ambient_light_color = Color(0.8, 0.82, 0.86, 1)',
    `ambient_light_energy = ${fmt(night ? level * 1.5 : 0.7)}`, 'tonemap_mode = 2'].join('\n')
  const note = 'metadata/frameronin_note = "Preview lighting for the town on its own; remove it when the town goes into a level with its own WorldEnvironment."'
  return {
    resource,
    nodes: [
      `[node name="WorldEnvironment" type="WorldEnvironment" parent="."]\nenvironment = SubResource("TownEnvironment")\n${note}`,
      `[node name="Sun" type="DirectionalLight3D" parent="."]\ntransform = ${transform3D({ basis: eulerYXZ(-0.96, -0.44, 0), origin: [0, 20, 0] })}\n`
        + (night ? `light_color = Color(0.6, 0.68, 1, 1)\nlight_energy = ${fmt(0.1 + level * 0.3)}` : 'light_color = Color(1, 0.96, 0.9, 1)\nlight_energy = 1.0')
        + '\nshadow_enabled = true',
    ],
  }
}

/** Horizontal facing vector (x, z) of the local +z front after a yaw of rotYDegrees. */
export function facing(rotYDegrees: number): [number, number] {
  const v = apply(rotationY(rotYDegrees * Math.PI / 180), [0, 0, 1])
  return [v[0], v[2]]
}
