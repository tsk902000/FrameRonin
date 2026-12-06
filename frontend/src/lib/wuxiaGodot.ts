// Combined Godot 4 export for Wuxia Dream: the generated world, the town placed under World/Sites/<site>/Town,
// the roster as NPC scenes with role scripts, the runtime HUD and a main scene that grounds every actor.
import JSZip from 'jszip'
import { renderTownScene } from './buildingGenerator'
import { enableEditorPlugins, type GodotAddonFiles } from './godotAddons'
import type { NpcRecord } from './npcLibraryArchive'
import { godotOrigin, NPC_RUNTIME_DIR, writeNpcScene, type NpcSceneInfo } from './npcGodotScene'
import { writeGodotWorld } from './worldGodotExport'
import { SceneText } from './worldGodotScene'
import type { GeneratedWorld } from './worldTypes'
import { WUXIA_MAIN_GD, WUXIA_README, wuxiaHints, wuxiaProjectGodot, type WuxiaHints } from './wuxiaGodotScript'
import { checkActor, wuxiaProjectJson, type WuxiaLang, type WuxiaProject, type WuxiaSlot } from './wuxiaProject'
import { rosterRecords } from './wuxiaRoster'
import { localGround, placeTown, toWorld, type PlacedTown } from './wuxiaTown'

export const WUXIA_ACTOR_NODES: Readonly<Record<WuxiaSlot, string>> = { hero: 'Hero', companion: 'Companion', rival: 'Rival', merchant: 'Merchant' }
export const WUXIA_TOWN_SCENE = 'town/settlement.tscn'
const ACTOR_DIR = 'actors'

export interface WuxiaExportInput {
  project: WuxiaProject
  /** The world generated from project.world (generation runs in a worker in the page). */
  world: GeneratedWorld
  /** The user's NPC library; roster slots that point at a missing NPC use their placeholder. */
  library: readonly NpcRecord[]
  lang: WuxiaLang
  /** Upturned eaves as curved ArrayMesh surfaces (default) or as primitive skirts and corner pieces. */
  curvedEaves?: boolean
  /**
   * FrameRonin Terrain add-on files: included and enabled, and the world terrain becomes an editable FrameRoninTerrain
   * (sculpt and paint it in the Godot editor; the town, water, roads, vegetation and navigation stay).
   */
  addon?: GodotAddonFiles
}

const ADDON_README = `
Editable terrain (addons/frameronin_terrain, enabled in project.godot): open world/world.tscn, select Terrain and
sculpt or paint it in the 3D viewport; saving writes world/terrain.project.json. The town under World/Sites keeps
its position, so re-level its pad with the flatten brush if you reshape the ground under it.
`

export interface WuxiaExportSummary { site: string; placeholders: WuxiaSlot[]; actors: Record<WuxiaSlot, string> }

interface ActorScene { slot: WuxiaSlot; info: NpcSceneInfo }

const num = (n: number) => { const v = Math.round(n * 1000) / 1000; return Object.is(v, -0) ? '0' : String(v) }
const text = (s: string) => JSON.stringify(s)

function streetLine(placed: PlacedTown): string {
  const points = placed.mainStreet.map(p => {
    const w = toWorld(placed.frame, p.x, p.z)
    return `${num(w.x)}, ${num(placed.world.heightAt(w.x, w.z))}, ${num(w.z)}`
  })
  return `PackedVector3Array(${points.join(', ')})`
}

function hintLabel(scene: SceneText, hints: WuxiaHints): void {
  scene.node('Hint', { type: 'CanvasLayer' }, '.', ['layer = 5'])
  scene.node('Message', { type: 'Label' }, 'Hint', [
    'anchors_preset = 5', 'anchor_left = 0.5', 'anchor_right = 0.5', 'offset_left = -300.0', 'offset_top = 14.0', 'offset_right = 300.0',
    'offset_bottom = 44.0', 'horizontal_alignment = 1', 'theme_override_colors/font_outline_color = Color(0, 0, 0, 0.85)',
    'theme_override_constants/outline_size = 6', 'text = ' + text(hints.start),
  ])
}

/** environment.gd time_of_day for a town built at night (about 22:00); lamps then start lit and the clock runs on. */
export const WUXIA_NIGHT_START = 0.92

/**
 * main.tscn: world, town under its site marker, environment, actors, HUD and the goal hint. A night town starts the
 * world clock at night, since the town's lamps follow the clock rather than the recipe once the game runs.
 */
export function wuxiaMainScene(placed: PlacedTown, scenes: readonly ActorScene[], hints: WuxiaHints, night = false): string {
  const scene = new SceneText()
  const script = scene.ext('Script', 'res://wuxia/wuxia_main.gd')
  const world = scene.ext('PackedScene', 'res://world/world.tscn')
  const environment = scene.ext('PackedScene', 'res://world/environment.tscn')
  const town = scene.ext('PackedScene', 'res://' + WUXIA_TOWN_SCENE)
  const hud = scene.ext('PackedScene', `res://${NPC_RUNTIME_DIR}/npc_hud.tscn`)
  const actors = scenes.map(({ info }) => scene.ext('PackedScene', info.scenePath))
  scene.node('Main', { type: 'Node3D' }, null, ['script = ' + script, 'street = ' + streetLine(placed),
    'hint_start = ' + text(hints.start), 'hint_duel = ' + text(hints.duel), 'hint_done = ' + text(hints.done)])
  scene.node('World', { instance: world }, '.')
  scene.node('Town', { instance: town }, 'World/Sites/' + placed.site.id, [`rotation = Vector3(0, ${num(placed.frame.yaw - placed.site.footprint.rotation)}, 0)`])
  scene.node('Environment', { instance: environment }, '.', night ? [`time_of_day = ${WUXIA_NIGHT_START}`] : [])
  scene.node('Actors', { type: 'Node3D' }, '.')
  scenes.forEach(({ slot }, i) => {
    const spot = placed.spots.find(s => s.slot === slot)
    if (spot) scene.node(WUXIA_ACTOR_NODES[slot], { instance: actors[i] }, 'Actors', ['transform = ' + godotOrigin(spot.x, spot.y + 0.05, spot.z)])
  })
  scene.node('HUD', { instance: hud }, '.')
  hintLabel(scene, hints)
  return scene.toString() + `\n[editable path="World"]\n`
}

/** Writes the whole project into a ZIP and returns what was placed. Throws when the world has no town site or an actor is invalid. */
export async function writeWuxiaProject(zip: JSZip, input: WuxiaExportInput): Promise<WuxiaExportSummary> {
  const { project, lang } = input
  const issues = project.roster.flatMap(actor => checkActor(actor).map(issue => `${actor.slot}: ${issue}`))
  if (issues.length) throw new Error(issues.slice(0, 3).join('; '))
  if (input.world.options.exportScale !== 1) throw new Error('Wuxia Dream exports the world at scale 1')
  const placed = placeTown(input.world, project.town)
  if (!placed) throw new Error('This world has no town site')
  // The town and roster are placed on the one-mesh terrain, so Wuxia worlds never use region tiling (an editable
  // add-on terrain is one mesh as well).
  // Plant assets of the Asset Dock replace the procedural plants (world/vegetation/<kind>.glb|png).
  await writeGodotWorld(zip, { ...placed.world, options: { ...placed.world.options, regionTiles: 'off' } }, { addon: input.addon, vegetation: { assets: project.assets } })
  zip.file(WUXIA_TOWN_SCENE, renderTownScene(placed.town, {
    heightAt: localGround(placed), rootName: 'Settlement', night: project.town.recipe.night, dayNight: true, curvedEaves: input.curvedEaves ?? true,
  }))
  const records = rosterRecords(project.roster, input.library, lang)
  const scenes: ActorScene[] = []
  for (const { slot, record } of records) scenes.push({ slot, info: await writeNpcScene(zip, record, '3d', ACTOR_DIR, NPC_RUNTIME_DIR) })
  const name = (slot: WuxiaSlot) => project.roster.find(actor => actor.slot === slot)?.name ?? slot
  const hints = wuxiaHints(lang, { companion: name('companion'), rival: name('rival'), merchant: name('merchant') })
  zip.file('main.tscn', wuxiaMainScene(placed, scenes, hints, project.town.recipe.night))
  zip.file('wuxia/wuxia_main.gd', WUXIA_MAIN_GD)
  zip.file('wuxia/project.wuxia.json', wuxiaProjectJson(project))
  zip.file('project.godot', input.addon ? enableEditorPlugins(wuxiaProjectGodot(), ['terrain']) : wuxiaProjectGodot())
  zip.file('README.txt', WUXIA_README + (input.addon ? ADDON_README : ''))
  return {
    site: placed.site.id, placeholders: records.filter(r => r.placeholder).map(r => r.slot),
    actors: Object.fromEntries(scenes.map(({ slot, info }) => [slot, info.scenePath])) as Record<WuxiaSlot, string>,
  }
}

export async function exportWuxiaProject(input: WuxiaExportInput): Promise<{ blob: Blob; summary: WuxiaExportSummary }> {
  const zip = new JSZip()
  const summary = await writeWuxiaProject(zip, input)
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), summary }
}
