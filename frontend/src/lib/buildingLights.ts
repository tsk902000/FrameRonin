// Lamp positions and the day/night light controller for exported town scenes.
import type { Part } from './buildingTypes'
import type { Vec3 } from './buildingMath'
import { godotString, TOWN_LIGHTS_GD, TOWN_LIGHTS_NODE } from './townLightsScript'

/** Front doors: plain, framed double, garage and shrine doors (not leaves, arches or glowing openings). */
const DOOR = /Door(Frame)?(_\d+)?$/
/** Metres above the door head and in front of the door face where its lamp hangs. */
const DOOR_LAMP_RISE = 0.35
const DOOR_LAMP_OUT = 0.7

/** Glowing lanterns and lamps; each gets an OmniLight3D. */
export function isLamp(part: Part): boolean {
  return part.role === 'glow' && /Lantern|Lamp/.test(part.name)
}

/** Building-space point just above and in front of the front-most door, or null when the building has no door. */
export function doorLampPoint(parts: readonly Part[]): Vec3 | null {
  const doors = parts.filter(p => DOOR.test(p.name) && p.role !== 'glow')
  if (!doors.length) return null
  const door = doors.reduce((best, p) => p.z > best.z ? p : best)
  const out = door.z >= 0 ? 1 : -1
  return [door.x, door.y + door.h / 2 + DOOR_LAMP_RISE, door.z + out * DOOR_LAMP_OUT]
}

/** Sub-resource id of the embedded controller script. */
const SCRIPT_ID = 'TownLightsScript'

/** Built-in GDScript resource plus the controller node that switches lamps and glow with the time of day. */
export function townLightsBlocks(night: boolean): { resource: string; node: string } {
  return {
    resource: `[sub_resource type="GDScript" id="${SCRIPT_ID}"]\nscript/source = ${godotString(TOWN_LIGHTS_GD)}`,
    node: `[node name="${TOWN_LIGHTS_NODE}" type="Node" parent="."]\nscript = SubResource("${SCRIPT_ID}")\nnight = ${night}`,
  }
}
