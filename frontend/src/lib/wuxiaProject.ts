// Wuxia Dream project: one seed shared by the world, the town and the roster.
// The saved JSON ("spritebook-wuxia-dream") round-trips all three steps and is validated field by field when it is
// loaded. Version 2 adds an optional terrain refined in the Terrain Editor (written compactly on one line, with exact
// 32-bit heights); version 3 is the same with more than 16 material slots in that terrain. Version 4 adds the town
// sites pinned in a refined terrain and the plant assets of the Asset Dock (one compact line). The writer uses the
// lowest version that holds the project, and version 1, 2 and 3 files load unchanged.
import {
  readBuildingRecipe, readOverrides, recipeForClass, defaultBuildingRecipe, withCurrentCatalogue, type BuildingLayout, type BuildingOverrides, type BuildingRecipe,
} from './buildingGenerator'
import { defaultGameplay, newNpcEntry, NPC_ID_PATTERN, type NpcGameplay, type NpcRole } from './npcLibrary'
import { formatNpcIssue, validateNpcEntry } from './npcLibraryValidate'
import { assetsJson, hasAssets, readAssetsJson, type PlantAssets } from './plantAssets'
import { atSavedPrecision, readTerrainOverride, terrainOverrideJson, type Refinement } from './worldRefine'
import { defaultWorld, readWorldOptions, type TerrainOverride, type WorldOptions } from './worldTypes'
import { LEGACY_MAX_SLOTS, MAX_SLOTS } from './terrainPaint'

export const WUXIA_SLOTS = ['hero', 'companion', 'rival', 'merchant'] as const
export type WuxiaSlot = typeof WUXIA_SLOTS[number]
export const SLOT_ROLES: Readonly<Record<WuxiaSlot, NpcRole>> = { hero: 'player', companion: 'party', rival: 'enemy', merchant: 'merchant' }

export const WUXIA_DIRECTIONS = ['wanderer', 'sect', 'retreat'] as const
export type WuxiaDirection = typeof WUXIA_DIRECTIONS[number]

export const TOWN_FACINGS = ['road', 'pad'] as const
export type TownFacing = typeof TOWN_FACINGS[number]

export type ActorSource = 'placeholder' | 'library'
export type WuxiaLang = 'zh' | 'en' | 'ja'

export interface WuxiaActor {
  slot: WuxiaSlot
  source: ActorSource
  /** Library NPC id when source is 'library', otherwise ''. */
  npcId: string
  name: string
  lines: string[]
  gameplay: NpcGameplay
}

export interface WuxiaTownPlan {
  recipe: BuildingRecipe
  overrides: BuildingOverrides
  /** Chosen world site id; '' uses the best site. */
  siteId: string
  /** 'road': the main street points at a road entrance; 'pad': it follows the long side of the town pad. */
  facing: TownFacing
  /** Index into the site's distinct road entrances. */
  entrance: number
}

export interface WuxiaProject {
  version: 1 | 2
  seed: string
  direction: WuxiaDirection
  world: WorldOptions
  town: WuxiaTownPlan
  roster: WuxiaActor[]
  /** Terrain refined in the Terrain Editor; the world is generated on it (version 2; pinned sites need version 4). */
  terrain?: TerrainOverride
  /** Plant assets of the Asset Dock (GLB meshes or sprite PNGs per plant kind), bundled into the export (version 4). */
  assets?: PlantAssets
}

export const WUXIA_PROJECT_FORMAT = 'spritebook-wuxia-dream'
/** Version 1 projects are small; a refined terrain with paint layers and plants, and plant assets, need more room. */
export const MAX_WUXIA_PROJECT_BYTES = 8 * 1024 * 1024
/** Newest saved version. */
export const WUXIA_PROJECT_VERSION = 4

/** A project file would pass MAX_WUXIA_PROJECT_BYTES; `bytes` is its size. */
export class WuxiaSizeError extends Error {
  readonly bytes: number
  constructor(bytes: number) {
    super('Wuxia project file is too large')
    this.name = 'WuxiaSizeError'
    this.bytes = bytes
  }
}
export const MAX_ACTOR_LINES = 8
export const MAX_SEED_LENGTH = 64

/** Town recipe seed (0..999999) derived from the shared text seed. */
export function seedNumber(seed: string): number {
  let hash = 0x811c9dc5
  for (const char of seed) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0
  return hash % 1_000_000
}

interface DirectionPreset { world: Partial<WorldOptions>; classId: string; town: Partial<BuildingRecipe> }

const DIRECTION_PRESETS: Readonly<Record<WuxiaDirection, DirectionPreset>> = {
  wanderer: { world: { shape: 'mainland', climate: 'temperate', ridges: 45, terraces: 25, rivers: 55, water: 22 }, classId: 'wx-inn',
    town: { layout: 'lane', count: 8, center: 'well', enclosure: 'none', night: false } },
  sect: { world: { shape: 'mainland', climate: 'cold', ridges: 75, terraces: 45, rivers: 35, water: 18 }, classId: 'wx-temple',
    town: { layout: 'cluster', count: 8, center: 'pagoda', enclosure: 'wall', night: false } },
  retreat: { world: { shape: 'peninsula', climate: 'temperate', ridges: 25, terraces: 20, rivers: 75, water: 30 }, classId: 'wx-teahouse',
    town: { layout: 'curve', count: 7, center: 'pond', enclosure: 'fence', night: true } },
}

/** World options for a Wuxia project: a large rectangular town pad and an export scale of 1 (the town and roster are placed in metres). */
const WUXIA_WORLD: WorldOptions = {
  ...defaultWorld, side: 129, span: 512, siteCount: 3, density: 50, padRadius: 48, padShape: 'rect', padAspect: 0.5,
  weather: 'clear', exportScale: 1, heightmapSize: 0, regionTiles: 'off',
}

export function directionRecipe(direction: WuxiaDirection, seed: string, base: BuildingRecipe = defaultBuildingRecipe): BuildingRecipe {
  const preset = DIRECTION_PRESETS[direction]
  const recipe = recipeForClass({ ...base, style: 'wuxia' }, preset.classId)
  return withCurrentCatalogue({ ...recipe, ...preset.town, mixClasses: true, seed: seedNumber(seed) })
}

/** Applies a creative direction to the world and town, keeping the seed and the roster. */
export function withDirection(project: WuxiaProject, direction: WuxiaDirection): WuxiaProject {
  const world = readWorldOptions({ ...project.world, ...DIRECTION_PRESETS[direction].world })
  return { ...project, direction, world, town: { ...project.town, recipe: directionRecipe(direction, project.seed, project.town.recipe), overrides: {} } }
}

/**
 * Uses one seed for the world and the town (per-building edits belong to the old town, so they are dropped). A
 * different seed means a new world, so a refined terrain is dropped too.
 */
export function withSeed(project: WuxiaProject, seed: string): WuxiaProject {
  const clean = seed.slice(0, MAX_SEED_LENGTH)
  const base = clean === project.seed ? project : withoutTerrain(project)
  const recipe = { ...project.town.recipe, seed: seedNumber(clean) }
  return { ...base, seed: clean, world: { ...project.world, seed: clean },
    town: { ...project.town, recipe: recipe.seed === project.town.recipe.seed ? recipe : withCurrentCatalogue(recipe), overrides: {} } }
}

/**
 * Generates the world on a terrain refined in the Terrain Editor (Wuxia worlds keep scale 1 and the native heightmap).
 * The terrain is kept at the precision of the saved form, so saving or reloading the draft regenerates this world.
 */
export function withRefinedTerrain(project: WuxiaProject, refinement: Refinement): WuxiaProject {
  const world = readWorldOptions({ ...refinement.options, seed: project.seed, exportScale: 1, heightmapSize: 0, regionTiles: 'off' })
  // The editor showed the project's assets and hands back what it kept.
  return replacePlantAssets({ ...project, version: 2, world, terrain: atSavedPrecision(refinement.terrain) }, refinement.assets)
}

/** Why a refinement was not taken whole: the editor's assets, or the terrain itself, would pass 8 MB (`bytes` is the size). */
export interface RefinementRefusal { part: 'assets' | 'terrain'; bytes: number }

/**
 * A refined terrain applied within the 8 MB file: with the editor's assets when they fit; otherwise with the project's
 * own assets (refusal 'assets'); `project` is null when even that does not fit (refusal 'terrain', the old project stays).
 */
export function refinedProject(project: WuxiaProject, refinement: Refinement): { project: WuxiaProject | null; refusal?: RefinementRefusal } {
  const next = withRefinedTerrain(project, refinement)
  const bytes = wuxiaProjectBytes(next)
  if (bytes <= MAX_WUXIA_PROJECT_BYTES) return { project: next }
  const kept = withRefinedTerrain(project, { ...refinement, assets: project.assets })
  const keptBytes = wuxiaProjectBytes(kept)
  if (keptBytes <= MAX_WUXIA_PROJECT_BYTES) return { project: kept, refusal: { part: 'assets', bytes } }
  return { project: null, refusal: { part: 'terrain', bytes: keptBytes } }
}

/** The project with `assets` (none removes the member). No size check: see wuxiaProjectBytes and withPlantAssets. */
export function replacePlantAssets(project: WuxiaProject, assets: PlantAssets | undefined): WuxiaProject {
  if (hasAssets(assets)) return { ...project, assets }
  const rest: WuxiaProject = { ...project }
  delete rest.assets
  return rest
}

/** The member wuxiaProjectJson adds for the assets (its length is all that differs from the file without them). */
const ASSETS_MEMBER = ',\n  "assets": '

/**
 * Size of the project file with `assets` in place of the project's own, worked out once: the file without assets plus
 * the assets member (the version number keeps its one digit).
 */
export function wuxiaProjectBytes(project: WuxiaProject, assets: PlantAssets | undefined = project.assets): number {
  const base = wuxiaProjectJson(project, false).length
  return hasAssets(assets) ? base + ASSETS_MEMBER.length + JSON.stringify(assetsJson(assets)).length : base
}

/** True when the project's file stays within MAX_WUXIA_PROJECT_BYTES. */
export function fitsWuxiaProject(project: WuxiaProject): boolean {
  return wuxiaProjectBytes(project) <= MAX_WUXIA_PROJECT_BYTES
}

/** The project with the Asset Dock's plant assets (none removes them); throws WuxiaSizeError when the file would pass 8 MB. */
export function withPlantAssets(project: WuxiaProject, assets: PlantAssets): WuxiaProject {
  const bytes = wuxiaProjectBytes(project, assets)
  if (hasAssets(assets) && bytes > MAX_WUXIA_PROJECT_BYTES) throw new WuxiaSizeError(bytes)
  return replacePlantAssets(project, assets)
}

/** Goes back to the generated landform. */
export function withoutTerrain(project: WuxiaProject): WuxiaProject {
  if (!project.terrain) return project
  const rest: WuxiaProject = { ...project, version: 1 }
  delete rest.terrain
  return rest
}

/**
 * Uses the options of a World Generator recipe (at scale 1 and the native heightmap). A refined terrain is kept only
 * when the recipe has its seed and grid size: a recipe of another size describes another landform, and keeping the
 * terrain would leave the world and the terrain on different grids.
 */
export function withWorldRecipe(project: WuxiaProject, options: WorldOptions): WuxiaProject {
  const base = project.terrain && project.terrain.side !== options.side ? withoutTerrain(project) : project
  return withSeed({ ...base, world: { ...options, exportScale: 1, heightmapSize: 0, regionTiles: 'off' } }, options.seed)
}

const ACTOR_DEFAULTS: Readonly<Record<WuxiaLang, Record<WuxiaSlot, { name: string; lines: string[] }>>> = {
  zh: {
    hero: { name: '少侠', lines: ['初到此地，先在镇上走走。'] },
    companion: { name: '同伴', lines: ['路上不太平，我与你同行。'] },
    rival: { name: '劲敌', lines: ['镇外那条路，今天归我管。'] },
    merchant: { name: '掌柜', lines: ['热茶刚沏好，客官歇歇脚？'] },
  },
  en: {
    hero: { name: 'Young Hero', lines: ['New in town. Time to look around.'] },
    companion: { name: 'Companion', lines: ['The road is unsafe. I will travel with you.'] },
    rival: { name: 'Rival', lines: ['The road out of town is mine today.'] },
    merchant: { name: 'Innkeeper', lines: ['The tea is fresh. Rest a while?'] },
  },
  ja: {
    hero: { name: '若き剣客', lines: ['この町は初めてだ。少し歩いてみよう。'] },
    companion: { name: '仲間', lines: ['道中は物騒だ。一緒に行こう。'] },
    rival: { name: '宿敵', lines: ['町外れの道は、今日は俺が仕切る。'] },
    merchant: { name: '店主', lines: ['お茶が入りました。ひと休みしていきませんか。'] },
  },
}

const SHOP_DEFAULTS: Readonly<Record<WuxiaLang, { name: string; price: number; heal: number }[]>> = {
  zh: [{ name: '热茶', price: 2, heal: 3 }, { name: '包子', price: 4, heal: 6 }, { name: '金创药', price: 10, heal: 12 }],
  en: [{ name: 'Hot tea', price: 2, heal: 3 }, { name: 'Steamed bun', price: 4, heal: 6 }, { name: 'Wound salve', price: 10, heal: 12 }],
  ja: [{ name: '熱いお茶', price: 2, heal: 3 }, { name: '肉まん', price: 4, heal: 6 }, { name: '傷薬', price: 10, heal: 12 }],
}

export function defaultActor(slot: WuxiaSlot, lang: WuxiaLang): WuxiaActor {
  const base = defaultGameplay(SLOT_ROLES[slot])
  const gameplay: NpcGameplay = base.role === 'merchant' ? { ...base, items: SHOP_DEFAULTS[lang].map(item => ({ ...item })) }
    : base.role === 'enemy' ? { ...base, hp: 8, aggroRadius: 7, defeat: 'drop', dropCoins: 10 }
      : base.role === 'player' ? { ...base, startCoins: 12 } : base
  return { slot, source: 'placeholder', npcId: '', ...ACTOR_DEFAULTS[lang][slot], gameplay }
}

export function defaultWuxiaProject(lang: WuxiaLang, seed = '青石镇'): WuxiaProject {
  const project: WuxiaProject = {
    version: 1, seed, direction: 'wanderer', world: { ...WUXIA_WORLD, seed },
    town: { recipe: directionRecipe('wanderer', seed), overrides: {}, siteId: '', facing: 'road', entrance: 0 },
    roster: WUXIA_SLOTS.map(slot => defaultActor(slot, lang)),
  }
  return withDirection(project, 'wanderer')
}

/**
 * The project file (and this browser's draft). The settings are indented; a refined terrain (base64 heights, paint
 * layers, plants and pinned sites) and the plant assets are each written on one line after them, so they add no
 * indentation. `withAssets: false` leaves the assets out (the browser draft keeps them in IndexedDB instead).
 */
export function wuxiaProjectJson(project: WuxiaProject, withAssets = true): string {
  const { terrain, assets: kept, ...rest } = project
  const assets = withAssets && hasAssets(kept) ? kept : undefined
  const settings = JSON.stringify({ format: WUXIA_PROJECT_FORMAT, ...rest, version: savedVersion(terrain, assets) }, null, 2)
  const members = [
    ...(terrain ? [`"terrain": ${JSON.stringify(terrainOverrideJson(terrain))}`] : []),
    ...(assets ? [`"assets": ${JSON.stringify(assetsJson(assets))}`] : []),
  ]
  // An indented object ends with "\n}": the compact members come last.
  return members.length ? `${settings.slice(0, -2)},\n${members.map(m => '  ' + m).join(',\n')}\n}` : settings
}

/**
 * Saved version: 1 without a terrain, 2 with one, 3 when that terrain has more than 16 material slots, 4 with pinned
 * sites or plant assets.
 */
const savedVersion = (terrain: TerrainOverride | undefined, assets: PlantAssets | undefined): number =>
  terrain?.sites?.length || assets ? WUXIA_PROJECT_VERSION : !terrain ? 1 : (terrain.paint?.slots.length ?? 0) > LEGACY_MAX_SLOTS ? 3 : 2

function fail(field: string): never {
  throw new Error('Invalid Wuxia project: ' + field)
}

function objectAt(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(field)
  return value as Record<string, unknown>
}

/** Checks an actor's name, lines and role parameters with the NPC library validator; returns readable issues. */
export function checkActor(actor: WuxiaActor): string[] {
  const clip = actor.gameplay?.role === 'enemy' ? actor.gameplay.attackClip : 'idle'
  const frame = { fps: 8, loop: true, frames: [{ x: 0, y: 0, w: 4, h: 4 }] }
  const stub = newNpcEntry({ id: 'probe', displayName: actor.name, role: SLOT_ROLES[actor.slot], sheet: { width: 4, height: 4 }, clips: { idle: frame, [clip]: frame } })
  const { issues } = validateNpcEntry({ ...stub, gameplay: actor.gameplay, dialogue: { lines: actor.lines, voiceLang: '' } })
  const roleIssue = actor.gameplay?.role !== SLOT_ROLES[actor.slot] ? ['gameplay.role'] : []
  const lineIssue = actor.lines.length > MAX_ACTOR_LINES ? ['dialogue.lines'] : []
  return [...roleIssue, ...lineIssue, ...issues.map(formatNpcIssue)]
}

/** Reads an actor's fields and their types; the values themselves are judged by checkActor. */
function actorFields(value: unknown, slot: WuxiaSlot): WuxiaActor {
  const raw = objectAt(value, `roster.${slot}`)
  const source = raw.source === 'library' ? 'library' : raw.source === 'placeholder' ? 'placeholder' : fail(`roster.${slot}.source`)
  const npcId = typeof raw.npcId === 'string' ? raw.npcId : fail(`roster.${slot}.npcId`)
  if (source === 'library' && !NPC_ID_PATTERN.test(npcId)) fail(`roster.${slot}.npcId`)
  if (raw.slot !== slot || typeof raw.name !== 'string' || !Array.isArray(raw.lines)) fail(`roster.${slot}`)
  objectAt(raw.gameplay, `roster.${slot}.gameplay`)
  return { slot, source, npcId: source === 'library' ? npcId : '', name: raw.name, lines: raw.lines as string[], gameplay: raw.gameplay as NpcGameplay }
}

function readActor(value: unknown, slot: WuxiaSlot): WuxiaActor {
  const actor = actorFields(value, slot)
  const issues = checkActor(actor)
  if (issues.length) fail(`roster.${slot} (${issues[0]})`)
  return actor
}

/** Puts back what an unfinished edit leaves empty: the slot's default name and the default shop item names. */
function fillBlanks(actor: WuxiaActor, lang: WuxiaLang): WuxiaActor {
  const name = actor.name || ACTOR_DEFAULTS[lang][actor.slot].name
  const g = actor.gameplay
  if (g.role !== 'merchant' || !Array.isArray(g.items)) return { ...actor, name }
  const shop = SHOP_DEFAULTS[lang]
  const items = g.items.map((item, i) => item && typeof item === 'object' && item.name === '' ? { ...item, name: (shop[i] ?? shop[0]).name } : item)
  return { ...actor, name, gameplay: { ...g, items } }
}

/** Draft actor: a valid one is kept; empty names are refilled; anything still invalid becomes the slot's default actor. */
function draftActor(value: unknown, slot: WuxiaSlot, lang: WuxiaLang): { actor: WuxiaActor; repaired: boolean } {
  let actor: WuxiaActor
  try { actor = actorFields(value, slot) } catch { return { actor: defaultActor(slot, lang), repaired: true } }
  if (!checkActor(actor).length) return { actor, repaired: false }
  const filled = fillBlanks(actor, lang)
  return { actor: checkActor(filled).length ? defaultActor(slot, lang) : filled, repaired: true }
}

function readTown(value: unknown): WuxiaTownPlan {
  const raw = objectAt(value, 'town')
  const facing = (TOWN_FACINGS as readonly unknown[]).includes(raw.facing) ? raw.facing as TownFacing : fail('town.facing')
  if (typeof raw.siteId !== 'string' || !/^(Site\d{1,2})?$/.test(raw.siteId)) fail('town.siteId')
  if (typeof raw.entrance !== 'number' || !Number.isInteger(raw.entrance) || raw.entrance < 0 || raw.entrance > 64) fail('town.entrance')
  return { recipe: readBuildingRecipe(raw.recipe), overrides: readOverrides(raw.overrides), siteId: raw.siteId, facing, entrance: raw.entrance }
}

type ProjectBody = Omit<WuxiaProject, 'roster'> & { roster: readonly unknown[] }

/** Everything but the roster values: size, format, version, seed, direction, world and town are checked. */
function readBody(text: string): ProjectBody {
  if (text.length > MAX_WUXIA_PROJECT_BYTES) throw new Error('Wuxia project file is too large')
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { throw new Error('Wuxia project file is not JSON') }
  const doc = objectAt(parsed, 'document')
  if (doc.format !== WUXIA_PROJECT_FORMAT) throw new Error('Not a Wuxia Dream project')
  if (doc.version !== 1 && doc.version !== 2 && doc.version !== 3 && doc.version !== WUXIA_PROJECT_VERSION) throw new Error('Unsupported Wuxia project version')
  const seed = typeof doc.seed === 'string' && doc.seed.length <= MAX_SEED_LENGTH ? doc.seed : fail('seed')
  const direction = (WUXIA_DIRECTIONS as readonly unknown[]).includes(doc.direction) ? doc.direction as WuxiaDirection : fail('direction')
  const world = readWorldOptions(doc.world)
  if (world.seed !== seed || world.exportScale !== 1) fail('world')
  const roster = Array.isArray(doc.roster) && doc.roster.length === WUXIA_SLOTS.length ? doc.roster : fail('roster')
  const terrain = readTerrain(doc)
  const assets = readAssets(doc)
  return {
    version: terrain ? 2 : 1, seed, direction, world, town: readTown(doc.town), roster, ...(terrain ? { terrain } : {}), ...(assets ? { assets } : {}),
  }
}

/** A refined terrain whose grid differs from the world options (the world is always generated on the terrain's grid). */
const offGrid = (body: Pick<WuxiaProject, 'world' | 'terrain'>): boolean => Boolean(body.terrain && body.terrain.side !== body.world.side)

/**
 * The refined terrain of a version 2, 3 or 4 document, if any (version 3 and 4 may hold more than 16 slots, only
 * version 4 pinned sites).
 */
function readTerrain(doc: Record<string, unknown>): TerrainOverride | undefined {
  if (doc.version === 1 || doc.terrain === undefined) return undefined
  const pins = doc.version === WUXIA_PROJECT_VERSION
  try { return readTerrainOverride(doc.terrain, doc.version === 2 ? LEGACY_MAX_SLOTS : MAX_SLOTS, pins) } catch { return fail('terrain') }
}

/** The plant assets of a version 4 document, if any; every file is checked as the Asset Dock checks an import. */
function readAssets(doc: Record<string, unknown>): PlantAssets | undefined {
  if (doc.assets === undefined) return undefined
  if (doc.version !== WUXIA_PROJECT_VERSION) fail('assets')
  try {
    const assets = readAssetsJson(doc.assets)
    return hasAssets(assets) ? assets : undefined
  } catch { return fail('assets') }
}

/** Reads a saved project from untrusted text: size, format, version and every field are checked, and the town must use the shared seed. */
export function readWuxiaProject(text: string): WuxiaProject {
  const body = readBody(text)
  if (offGrid(body)) fail('terrain')
  if (body.town.recipe.seed !== seedNumber(body.seed)) fail('town.recipe.seed')
  return { ...body, roster: WUXIA_SLOTS.map((slot, i) => readActor(body.roster[i], slot)) }
}

export interface WuxiaDraft { project: WuxiaProject; repaired: boolean }

/**
 * Reads this browser's draft. The world and town are checked as strictly as a file, but a draft may hold unfinished
 * roster edits (a cleared name or item): those are refilled with the slot's defaults instead of losing the whole draft,
 * a town seed that drifted from the shared seed is realigned, and world options on another grid than the refined
 * terrain take the terrain's grid (the one the world was generated on). `repaired` says whether anything was changed.
 */
export function readWuxiaDraft(text: string, lang: WuxiaLang): WuxiaDraft {
  const read = readBody(text)
  const regrid = offGrid(read)
  const body = regrid && read.terrain ? { ...read, world: { ...read.world, side: read.terrain.side } } : read
  const actors = WUXIA_SLOTS.map((slot, i) => draftActor(body.roster[i], slot, lang))
  const project: WuxiaProject = { ...body, roster: actors.map(a => a.actor) }
  const drifted = project.town.recipe.seed !== seedNumber(project.seed)
  return { project: drifted ? withSeed(project, project.seed) : project, repaired: drifted || regrid || actors.some(a => a.repaired) }
}

/** Uses an imported building layout as the town on the shared seed; its per-building edits only fit when it was made with that seed. */
export function withTownLayout(project: WuxiaProject, layout: BuildingLayout): WuxiaProject {
  const seed = seedNumber(project.seed)
  if (layout.recipe.seed === seed) return { ...project, town: { ...project.town, recipe: layout.recipe, overrides: layout.overrides } }
  return { ...project, town: { ...project.town, recipe: withCurrentCatalogue({ ...layout.recipe, seed }), overrides: {} } }
}
