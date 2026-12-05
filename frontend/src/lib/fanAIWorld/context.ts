// World context around a point: area name, weather, time of day, safety,
// landmarks, resources and threats. Used by the inspector, dialogue persona and LLM prompt.
import { fill, type FanArea, type FanDirection, type FanGameText, type FanSafety, type FanTimeOfDay } from './copy'
import type { FanPoint, FanWorldEnv } from './types'

/** One in-game hour passes every 15 real seconds; the day starts at 08:00. */
export const FAN_MINUTES_PER_SECOND = 4
export const FAN_START_MINUTES = 8 * 60
const WORLD_UNITS_PER_METRE = 8
const SHORE_PROBE = 48
const HUT_NEAR = 140
const CAMP_NEAR = 80
const OUTSKIRTS = 420
const TOWN_PAD = 24

export interface FanThreatInfo { x: number; z: number; boss: boolean }

export interface FanContext {
  area: FanArea
  areaLabel: string
  weather: string
  timeOfDay: FanTimeOfDay
  timeLabel: string
  clock: string
  safety: FanSafety
  safetyLabel: string
  landmarks: string[]
  resources: string[]
  threats: string[]
}

export interface FanContextInput {
  pos: FanPoint
  camp: FanPoint
  clockMinutes: number
  threats: readonly FanThreatInfo[]
  treeCount: number
  herbCount: number
  outsideZone: boolean
}

export function clockLabel(minutes: number): string {
  const m = ((Math.floor(minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function timeOfDay(minutes: number): FanTimeOfDay {
  const hour = (((minutes / 60) % 24) + 24) % 24
  if (hour >= 5 && hour < 7) return 'dawn'
  if (hour >= 7 && hour < 17) return 'day'
  if (hour >= 17 && hour < 19) return 'dusk'
  return 'night'
}

/** -Z is north and +X is west in the map scene (the camera looks down -Z). */
export function directionTo(from: FanPoint, to: FanPoint): FanDirection {
  const dx = to.x - from.x
  const dz = to.z - from.z
  if (Math.abs(dz) >= Math.abs(dx)) return dz < 0 ? 'north' : 'south'
  return dx > 0 ? 'west' : 'east'
}

export const metres = (distance: number): number => Math.round(distance / WORLD_UNITS_PER_METRE)
const dist = (a: FanPoint, b: FanPoint): number => Math.hypot(a.x - b.x, a.z - b.z)

export function insideTown(env: Pick<FanWorldEnv, 'town'>, p: FanPoint, pad = TOWN_PAD): boolean {
  const t = env.town
  return Math.abs(p.x - t.x) <= t.halfX + pad && Math.abs(p.z - t.z) <= t.halfZ + pad
}

function nearTerrain(env: FanWorldEnv, p: FanPoint, kind: 'water' | 'mountain'): FanPoint | null {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const probe = { x: p.x + Math.cos(a) * SHORE_PROBE, z: p.z + Math.sin(a) * SHORE_PROBE }
    if (env.terrainAt(probe.x, probe.z) === kind) return probe
  }
  return null
}

export function areaAt(env: FanWorldEnv, p: FanPoint, camp: FanPoint): FanArea {
  if (insideTown(env, p)) return 'town'
  if (dist(p, camp) < CAMP_NEAR) return 'camp'
  if (env.huts.some(hut => dist(p, hut) < HUT_NEAR)) return 'monsterCamp'
  if (nearTerrain(env, p, 'water')) return 'shore'
  if (nearTerrain(env, p, 'mountain')) return 'foothills'
  return dist(p, env.town) < OUTSKIRTS ? 'outskirts' : 'wilderness'
}

export function safetyFor(threats: readonly FanThreatInfo[], pos: FanPoint, outsideZone: boolean): FanSafety {
  const weight = threats.filter(t => dist(t, pos) < 120).reduce((sum, t) => sum + (t.boss ? 3 : 1), 0)
  if (outsideZone || weight >= 3) return 'danger'
  return weight > 0 ? 'caution' : 'safe'
}

function landmarksFor(env: FanWorldEnv, input: FanContextInput, text: FanGameText): string[] {
  const { pos, camp } = input
  const label = (template: string, target: FanPoint) =>
    fill(template, { d: metres(dist(pos, target)), dir: text.directions[directionTo(pos, target)] })
  const out = [label(text.landmarks.town, env.town)]
  const hut = [...env.huts].sort((a, b) => dist(pos, a) - dist(pos, b))[0]
  if (hut && dist(pos, hut) < 900) out.push(label(text.landmarks.hut, hut))
  if (dist(pos, camp) < 600) out.push(fill(text.landmarks.camp, { d: metres(dist(pos, camp)) }))
  const water = nearTerrain(env, pos, 'water')
  if (water) out.push(label(text.landmarks.water, water))
  return out
}

export function describeContext(env: FanWorldEnv, input: FanContextInput, text: FanGameText): FanContext {
  const area = areaAt(env, input.pos, input.camp)
  const period = timeOfDay(input.clockMinutes)
  const safety = safetyFor(input.threats, input.pos, input.outsideZone)
  const near = [...input.threats].sort((a, b) => dist(a, input.pos) - dist(b, input.pos)).slice(0, 4)
  return {
    area,
    areaLabel: text.areas[area],
    weather: text.weather[env.weather],
    timeOfDay: period,
    timeLabel: text.time[period],
    clock: clockLabel(input.clockMinutes),
    safety,
    safetyLabel: text.safety[safety],
    landmarks: landmarksFor(env, input, text),
    resources: [
      ...(input.treeCount > 0 ? [`${text.targets.tree} ×${input.treeCount}`] : []),
      ...(input.herbCount > 0 ? [`${text.targets.herbs} ×${input.herbCount}`] : []),
    ],
    threats: near.map(t => `${t.boss ? text.targets.boss : text.targets.monster} (${metres(dist(t, input.pos))} m ${text.directions[directionTo(input.pos, t)]})`),
  }
}
