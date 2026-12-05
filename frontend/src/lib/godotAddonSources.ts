// Bundled sources of the FrameRonin Godot add-ons (lib/godotAddons/<folder>/*.gd, plugin.cfg, README.txt), loaded
// on demand so they only download when an export asks for them. Kept apart from godotAddons.ts because
// import.meta.glob is a Vite feature; tests read the same folder from disk instead.
import { GODOT_ADDON_DIRS, type GodotAddonFiles, type GodotAddonId } from './godotAddons'

const SOURCES = import.meta.glob<string>('./godotAddons/*/*.{gd,cfg,txt}', { query: '?raw', import: 'default' })

/** Every file of one add-on folder, keyed by file name. */
export async function loadGodotAddon(id: GodotAddonId): Promise<GodotAddonFiles> {
  const prefix = `./godotAddons/${GODOT_ADDON_DIRS[id]}/`
  const entries = await Promise.all(Object.entries(SOURCES)
    .filter(([path]) => path.startsWith(prefix))
    .map(async ([path, load]) => [path.slice(prefix.length), await load()] as const))
  if (!entries.length) throw new Error(`The ${GODOT_ADDON_DIRS[id]} add-on is missing from this build`)
  return Object.fromEntries(entries)
}
