import {
  buildingStyles, doorStyles, enclosures, landmarks, layouts, roofs,
  type BuildingClass, type BuildingOverride, type BuildingOverrides, type BuildingParamPatch, type BuildingStyle, type BuildParams,
  type DoorStyle, type Enclosure, type Landmark, type Roof, type RoofKind, type TownLayout,
} from './buildingTypes'
import { CATALOGUE_WAVE, classBaseParams, getClass, LEGACY_CATALOGUE_WAVE } from './buildingCatalog'

export type BuildingRecipe = {
  version: 2
  style: BuildingStyle
  classId: string
  layout: TownLayout
  roof: Roof
  seed: number; count: number
  width: number; depth: number; floors: number; floorHeight: number; plinth: number
  roofPitch: number; overhang: number; eaveCurve: number; doubleEave: boolean
  windows: number; windowSize: number; door: DoorStyle
  balcony: boolean; columns: boolean; sign: boolean; chimney: boolean; lanterns: boolean
  wall: string; tile: string; trim: string; accent: string
  mixClasses: boolean; streetWidth: number; center: Landmark; enclosure: Enclosure
  night: boolean
  /** Catalogue wave the town mixes its plots from (see CATALOGUE_WAVE); a saved town keeps it so it rebuilds unchanged. */
  catalogue: number
}

export const paramGroups = ['body', 'roof', 'openings', 'decor', 'colors', 'town', 'lighting'] as const
export type ParamGroup = typeof paramGroups[number]
export type ParamKey = Exclude<keyof BuildingRecipe, 'version' | 'style' | 'classId' | 'catalogue'>
export type ParamDef =
  | { key: ParamKey; group: ParamGroup; kind: 'int' | 'number'; min: number; max: number; step: number }
  | { key: ParamKey; group: ParamGroup; kind: 'bool' }
  | { key: ParamKey; group: ParamGroup; kind: 'enum'; options: readonly string[] }
  | { key: ParamKey; group: ParamGroup; kind: 'color' }

const num = (key: ParamKey, group: ParamGroup, min: number, max: number, step: number): ParamDef => ({ key, group, kind: 'number', min, max, step })
const int = (key: ParamKey, group: ParamGroup, min: number, max: number): ParamDef => ({ key, group, kind: 'int', min, max, step: 1 })
const bool = (key: ParamKey, group: ParamGroup): ParamDef => ({ key, group, kind: 'bool' })
const pick = (key: ParamKey, group: ParamGroup, options: readonly string[]): ParamDef => ({ key, group, kind: 'enum', options })
const color = (key: ParamKey): ParamDef => ({ key, group: 'colors', kind: 'color' })

/** Parameter schema: drives validation, the grouped parameter panel and its search. */
export const PARAMS: readonly ParamDef[] = [
  num('width', 'body', 2, 24, 0.5), num('depth', 'body', 1.5, 24, 0.5), int('floors', 'body', 1, 9),
  num('floorHeight', 'body', 2.4, 5, 0.1), num('plinth', 'body', 0, 1.6, 0.05),
  pick('roof', 'roof', roofs), num('roofPitch', 'roof', 0.2, 1.4, 0.05), num('overhang', 'roof', 0, 2, 0.05),
  num('eaveCurve', 'roof', 0, 1, 0.05), bool('doubleEave', 'roof'),
  int('windows', 'openings', 0, 6), num('windowSize', 'openings', 0.5, 1.6, 0.05), pick('door', 'openings', doorStyles), bool('balcony', 'openings'),
  bool('columns', 'decor'), bool('sign', 'decor'), bool('chimney', 'decor'), bool('lanterns', 'decor'),
  color('wall'), color('tile'), color('trim'), color('accent'),
  pick('layout', 'town', layouts), int('count', 'town', 1, 40), int('seed', 'town', 0, 999999), bool('mixClasses', 'town'),
  num('streetWidth', 'town', 2, 10, 0.5), pick('center', 'town', landmarks), pick('enclosure', 'town', enclosures),
  bool('night', 'lighting'),
]

const TOWN_KEYS = ['layout', 'seed', 'count', 'mixClasses', 'streetWidth', 'center', 'enclosure', 'night'] as const
const BUILD_KEYS = ['width', 'depth', 'floors', 'floorHeight', 'plinth', 'roofPitch', 'overhang', 'eaveCurve', 'doubleEave',
  'windows', 'windowSize', 'door', 'balcony', 'columns', 'sign', 'chimney', 'lanterns', 'wall', 'tile', 'trim', 'accent'] as const satisfies readonly (keyof BuildParams)[]

/** Parameters one building can override in a town (floors has its own override field). */
export const PATCH_KEYS = ['roof', ...BUILD_KEYS.filter(k => k !== 'floors')] as const satisfies readonly (keyof BuildingParamPatch)[]
export type PatchKey = typeof PATCH_KEYS[number]
export const isPatchKey = (key: string): key is PatchKey => (PATCH_KEYS as readonly string[]).includes(key)

/** The roof a class actually builds for a requested roof: the class default for 'auto' or for single-roof classes. */
export function roofFor(cls: BuildingClass, roof: Roof): RoofKind {
  return roof === 'auto' || cls.roofs.length < 2 ? cls.roofs[0] : roof
}

/** Recipe for a class: its style palette, class defaults and mid-range footprint, keeping the town settings of `base`. */
export function recipeForClass(base: BuildingRecipe, classId: string): BuildingRecipe {
  const cls = getClass(classId)
  if (!cls) throw Error('Unknown building class')
  const params = classBaseParams(cls)
  const town = Object.fromEntries(TOWN_KEYS.map(k => [k, base[k]]))
  return { ...base, ...params, ...town, version: 2, style: base.style === 'mixed' ? 'mixed' : cls.style, classId, roof: 'auto' }
}

const seedRecipe: BuildingRecipe = {
  version: 2, style: 'wuxia', classId: 'wx-inn', layout: 'single', roof: 'auto', seed: 42, count: 10,
  width: 11, depth: 9, floors: 2, floorHeight: 3.2, plinth: 0.45, roofPitch: 0.75, overhang: 0.7, eaveCurve: 0.6, doubleEave: false,
  windows: 3, windowSize: 1, door: 'double', balcony: true, columns: true, sign: true, chimney: false, lanterns: true,
  wall: '#e8dcc3', tile: '#4b5560', trim: '#8f2e24', accent: '#3d6c6a',
  mixClasses: true, streetWidth: 5, center: 'none', enclosure: 'none', night: false, catalogue: CATALOGUE_WAVE,
}
export const defaultBuildingRecipe: BuildingRecipe = recipeForClass(seedRecipe, 'wx-inn')

/** A re-rolled town (its per-building edits dropped) is a new town, so it mixes from the whole current catalogue. */
export function withCurrentCatalogue(recipe: BuildingRecipe): BuildingRecipe {
  return recipe.catalogue === CATALOGUE_WAVE ? recipe : { ...recipe, catalogue: CATALOGUE_WAVE }
}

/** Effective parameters for one building of class `cls` in the town described by `recipe`. */
export function resolveParams(recipe: BuildingRecipe, cls: BuildingClass, primary: boolean, rand: () => number): BuildParams {
  if (primary) return { ...(Object.fromEntries(BUILD_KEYS.map(k => [k, recipe[k]])) as Omit<BuildParams, 'roof'>), roof: roofFor(cls, recipe.roof) }
  const base = classBaseParams(cls)
  const span = (range: readonly [number, number]) => Math.round((range[0] + rand() * (range[1] - range[0])) * 2) / 2
  const floors = cls.floors[0] + Math.floor(rand() * (cls.floors[1] - cls.floors[0] + 1))
  const shared = cls.style === recipe.style
    ? { wall: recipe.wall, tile: recipe.tile, trim: recipe.trim, accent: recipe.accent, roofPitch: recipe.roofPitch, overhang: recipe.overhang, eaveCurve: cls.style === 'wuxia' ? recipe.eaveCurve : base.eaveCurve, windowSize: recipe.windowSize }
    : {}
  return { ...base, ...shared, width: span(cls.footprint.w), depth: span(cls.footprint.d), floors, roof: cls.roofs[Math.floor(rand() * cls.roofs.length)] }
}

const HEX = /^#[0-9a-f]{6}$/i

function readParam(def: ParamDef, value: unknown): string | number | boolean {
  const fail = (): never => { throw Error(`Invalid recipe value: ${def.key}`) }
  switch (def.kind) {
    case 'int': return typeof value === 'number' && Number.isInteger(value) && value >= def.min && value <= def.max ? value : fail()
    case 'number': return typeof value === 'number' && Number.isFinite(value) && value >= def.min && value <= def.max ? value : fail()
    case 'bool': return typeof value === 'boolean' ? value : fail()
    case 'enum': return typeof value === 'string' && def.options.includes(value) ? value : fail()
    case 'color': return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fail()
  }
}

const V1_LAYOUTS = ['single', 'lane', 'grid', 'cluster', 'curve']
const V1_ROOFS = { gable: ['forest', 'fo-cottage', 'gable'], terrace: ['city', 'ci-townhouse', 'flat'], pavilion: ['wuxia', 'wx-pavilion', 'cuanjian'] } as const

/** Migrates the version 1 recipe (single box building) to version 2, keeping its size, colours and layout. */
export function migrateV1Recipe(r: Record<string, unknown>): BuildingRecipe {
  const within = (v: unknown, low: number, high: number) => typeof v === 'number' && Number.isInteger(v) && v >= low && v <= high
  const roof = typeof r.roof === 'string' && Object.hasOwn(V1_ROOFS, r.roof) ? V1_ROOFS[r.roof as keyof typeof V1_ROOFS] : null
  if (!roof || !V1_LAYOUTS.includes(String(r.layout)) || !within(r.seed, 0, 999999) || !within(r.count, 1, 20) ||
    !within(r.width, 4, 14) || !within(r.depth, 4, 14) || !within(r.floors, 1, 5) ||
    ![r.wall, r.tile].every(c => typeof c === 'string' && HEX.test(c))) throw Error('Invalid version 1 recipe')
  const [style, classId, roofKind] = roof
  const base = recipeForClass({ ...defaultBuildingRecipe, style }, classId)
  return {
    ...base, layout: r.layout as TownLayout, roof: roofKind, seed: r.seed as number, count: r.count as number,
    width: r.width as number, depth: r.depth as number, floors: r.floors as number,
    wall: (r.wall as string).toLowerCase(), tile: (r.tile as string).toLowerCase(), mixClasses: false, catalogue: LEGACY_CATALOGUE_WAVE,
  }
}

/** Catalogue wave of a saved recipe: recipes saved before waves were recorded were made from the legacy catalogue. */
function readCatalogue(value: unknown): number {
  if (value === undefined) return LEGACY_CATALOGUE_WAVE
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= CATALOGUE_WAVE) return value
  throw Error('Invalid recipe value: catalogue')
}

/** Validates a recipe from an untrusted file; accepts version 1 (migrated) and version 2. */
export function readBuildingRecipe(input: unknown): BuildingRecipe {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid recipe')
  const r = input as Record<string, unknown>
  if (r.version === 1) return migrateV1Recipe(r)
  if (r.version !== 2) throw Error('Unsupported recipe version')
  if (!buildingStyles.includes(r.style as BuildingStyle)) throw Error('Invalid recipe value: style')
  const cls = typeof r.classId === 'string' ? getClass(r.classId) : undefined
  if (!cls || (r.style !== 'mixed' && cls.style !== r.style)) throw Error('Invalid recipe value: classId')
  const values = Object.fromEntries(PARAMS.map(def => [def.key, readParam(def, r[def.key])]))
  return { ...values, version: 2, style: r.style as BuildingStyle, classId: cls.id, catalogue: readCatalogue(r.catalogue) } as BuildingRecipe
}

export const LAYOUT_FORMAT = 'spritebook-building-layout'
/**
 * Version 3 adds per-building parameter patches (override.params); version 2 layouts read unchanged. Recipes record
 * their catalogue wave (recipe.catalogue); a recipe without one reads as the legacy wave, so its town does not re-roll.
 */
export const LAYOUT_VERSION = 3
export const MAX_OVERRIDES = 400
export type BuildingLayout = { recipe: BuildingRecipe; overrides: BuildingOverrides }

/** Validates a per-building parameter patch: known keys only, each within the recipe schema; roof must name a real roof. */
export function readParamPatch(value: unknown): BuildingParamPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid building override: params')
  const entries = Object.entries(value)
  if (entries.some(([key]) => !isPatchKey(key))) throw Error('Invalid building override: params')
  return Object.fromEntries(entries.map(([key, v]) => {
    const def = PARAMS.find(d => d.key === key)!
    const read = readParam(def, v)
    if (key === 'roof' && read === 'auto') throw Error('Invalid building override: roof')
    return [key, read]
  })) as BuildingParamPatch
}

function readOverride(value: unknown): BuildingOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid building override')
  const o = value as Record<string, unknown>
  const number = (key: 'x' | 'z' | 'rotY' | 'y', limit: number): number | undefined => {
    const v = o[key]
    if (v === undefined) return undefined
    if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > limit) throw Error(`Invalid building override: ${key}`)
    return v
  }
  const x = number('x', 1000), z = number('z', 1000), rotY = number('rotY', 360), y = number('y', 50)
  if (o.floors !== undefined && !(typeof o.floors === 'number' && Number.isInteger(o.floors) && o.floors >= 1 && o.floors <= 9)) throw Error('Invalid building override: floors')
  if (o.classId !== undefined && !(typeof o.classId === 'string' && getClass(o.classId))) throw Error('Invalid building override: classId')
  const params = o.params === undefined ? undefined : readParamPatch(o.params)
  return {
    ...(x !== undefined && { x }), ...(z !== undefined && { z }), ...(rotY !== undefined && { rotY }), ...(y !== undefined && { y }),
    ...(o.floors !== undefined && { floors: o.floors as number }), ...(o.classId !== undefined && { classId: o.classId as string }),
    ...(params && Object.keys(params).length > 0 && { params }),
  }
}

export function readOverrides(value: unknown): BuildingOverrides {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid building overrides')
  const entries = Object.entries(value)
  if (entries.length > MAX_OVERRIDES || entries.some(([id]) => !/^b\d{1,3}$/.test(id))) throw Error('Invalid building overrides')
  return Object.fromEntries(entries.map(([id, o]) => [id, readOverride(o)]))
}

/** Reads a saved layout (recipe + per-building overrides) or a bare version 1/2 recipe. */
export function readBuildingLayout(input: unknown): BuildingLayout & { wallTexture?: unknown } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid layout')
  const doc = input as Record<string, unknown>
  if (doc.format === LAYOUT_FORMAT) {
    if (doc.version !== 2 && doc.version !== LAYOUT_VERSION) throw Error('Unsupported layout version')
    return { recipe: readBuildingRecipe(doc.recipe), overrides: readOverrides(doc.overrides), wallTexture: doc.wallTexture }
  }
  return { recipe: readBuildingRecipe(doc), overrides: {}, wallTexture: doc.wallTexture }
}

export function layoutDocument(layout: BuildingLayout, wallTexture?: string): Record<string, unknown> {
  return { format: LAYOUT_FORMAT, version: LAYOUT_VERSION, recipe: layout.recipe, overrides: layout.overrides, ...(wallTexture ? { wallTexture } : {}) }
}
