// FrameRonin's own Godot 4 editor add-ons (original GDScript under lib/godotAddons/): the terrain brush, the NPC
// library dock and the parametric building node. This module writes an add-on folder into an export ZIP and
// enables it in project.godot; godotAddonSources.ts loads the bundled files in the browser.
import JSZip from 'jszip'

export type GodotAddonId = 'terrain' | 'npc' | 'building'

/** Folder of each add-on under res://addons/. */
export const GODOT_ADDON_DIRS: Readonly<Record<GodotAddonId, string>> = {
  terrain: 'frameronin_terrain', npc: 'frameronin_npc_library', building: 'frameronin_building',
}

/** Files of one add-on folder: file name inside the folder -> text. */
export type GodotAddonFiles = Readonly<Record<string, string>>

export const MAX_ADDON_FILES = 32
const MAX_ADDON_CHARS = 2_000_000
const FILE_NAME = /^[A-Za-z0-9_]{1,64}\.(gd|cfg|txt)$/

/** res:// path of an add-on's plugin.cfg, as project.godot lists enabled editor plugins. */
export function addonPluginPath(id: GodotAddonId): string {
  return `res://addons/${GODOT_ADDON_DIRS[id]}/plugin.cfg`
}

/** Throws unless the files form a plausible add-on: a plugin.cfg, flat safe file names and a sane size. */
export function checkAddonFiles(id: GodotAddonId, files: GodotAddonFiles): void {
  const names = Object.keys(files)
  if (!names.includes('plugin.cfg')) throw new Error(`The ${GODOT_ADDON_DIRS[id]} add-on has no plugin.cfg`)
  if (names.length > MAX_ADDON_FILES) throw new Error(`The ${GODOT_ADDON_DIRS[id]} add-on has too many files`)
  const bad = names.find(name => !FILE_NAME.test(name))
  if (bad) throw new Error(`Unexpected add-on file name: ${bad}`)
  if (names.reduce((sum, name) => sum + files[name].length, 0) > MAX_ADDON_CHARS) throw new Error('The add-on is too large')
}

/** Writes addons/<folder>/ (below `root`, for example '' or 'MyProject/') into a ZIP. */
export function writeGodotAddon(zip: JSZip, id: GodotAddonId, files: GodotAddonFiles, root = ''): void {
  checkAddonFiles(id, files)
  for (const [name, text] of Object.entries(files)) zip.file(`${root}addons/${GODOT_ADDON_DIRS[id]}/${name}`, text)
}

const SECTION = /^\[editor_plugins\][ \t]*$/m
const ENABLED = /^enabled=PackedStringArray\(([^)]*)\)[ \t]*$/m

/** project.godot text with the add-ons listed in [editor_plugins] enabled (existing entries are kept). */
export function enableEditorPlugins(project: string, ids: readonly GodotAddonId[]): string {
  const wanted = ids.map(addonPluginPath)
  const body = project.endsWith('\n') ? project : project + '\n'
  const section = body.match(SECTION)
  if (!section || section.index === undefined) {
    return `${body}\n[editor_plugins]\n\nenabled=PackedStringArray(${wanted.map(p => JSON.stringify(p)).join(', ')})\n`
  }
  const start = section.index + section[0].length
  const next = body.slice(start).search(/^\[/m)
  const end = next < 0 ? body.length : start + next
  const block = body.slice(start, end)
  const current = block.match(ENABLED)
  const listed = current ? [...current[1].matchAll(/"([^"]*)"/g)].map(m => m[1]) : []
  const merged = [...listed, ...wanted.filter(p => !listed.includes(p))]
  const line = `enabled=PackedStringArray(${merged.map(p => JSON.stringify(p)).join(', ')})`
  const nextBlock = current ? block.replace(ENABLED, line) : `\n${line}\n${block}`
  return body.slice(0, start) + nextBlock + body.slice(end)
}

/** A ZIP holding only addons/<folder>/, to drop into an existing Godot project. */
export async function godotAddonZip(id: GodotAddonId, files: GodotAddonFiles): Promise<Blob> {
  const zip = new JSZip()
  writeGodotAddon(zip, id, files)
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}

/** File name for the add-on-only download. */
export function godotAddonZipName(id: GodotAddonId): string {
  return `${GODOT_ADDON_DIRS[id]}-godot-addon.zip`
}
