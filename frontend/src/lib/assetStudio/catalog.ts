import { EFFECT_ROWS } from './catalogEffects'
import { OBJECT_ROWS } from './catalogObjects'
import { WEAPON_ROWS } from './catalogWeapons'
import type { AssetEntry, StudioKind } from './types'

/** Export name of an English label: lowercase ASCII words joined by underscores ("Iron longsword" → "iron_longsword"). */
export function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

const CATALOGS: Readonly<Record<StudioKind, readonly AssetEntry[]>> = {
  weapon: WEAPON_ROWS.map(([id, category, size, en, zh, ja, prompt]) => ({
    id, category, names: { en, zh, ja }, slug: slugOf(en), prompt, frames: 1, loop: false, size,
  })),
  object: OBJECT_ROWS.map(([id, category, width, height, en, zh, ja, prompt, frames = 1, loop = 0]) => ({
    id, category, names: { en, zh, ja }, slug: slugOf(en), prompt, frames, loop: loop === 1,
    tiles: width > 0 && height > 0 ? [width, height] as const : undefined,
  })),
  effect: EFFECT_ROWS.map(([id, category, frames, loop, dark, en, zh, ja, prompt]) => ({
    id, category, names: { en, zh, ja }, slug: slugOf(en), prompt, frames, loop: loop === 1, dark: dark === 1,
  })),
}

const BY_ID: Readonly<Record<StudioKind, ReadonlyMap<string, AssetEntry>>> = {
  weapon: new Map(CATALOGS.weapon.map(entry => [entry.id, entry])),
  object: new Map(CATALOGS.object.map(entry => [entry.id, entry])),
  effect: new Map(CATALOGS.effect.map(entry => [entry.id, entry])),
}

export function catalog(kind: StudioKind): readonly AssetEntry[] {
  return CATALOGS[kind]
}

export function catalogEntry(kind: StudioKind, id: string): AssetEntry | undefined {
  return BY_ID[kind].get(id)
}

/** Entries of one category (or all) whose id, name in any language or description contains the query. */
export function searchCatalog(kind: StudioKind, query: string, category: string): AssetEntry[] {
  const needle = query.trim().toLowerCase()
  return CATALOGS[kind].filter(entry => (category === 'all' || entry.category === category) && (!needle
    || [entry.id, entry.prompt, ...Object.values(entry.names)].some(text => text.toLowerCase().includes(needle))))
}
