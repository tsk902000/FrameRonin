// Roster state for fanAIworld: original built-ins plus NPCs read from the local
// NPC library (IndexedDB), with their sprite sheets decoded for the map layer.
import { useEffect, useMemo, useState } from 'react'
import { buildBuiltinRoster, mergeRoster, profileFromLibrary } from '../../lib/fanAIWorld/roster'
import type { FanLang, FanNpcProfile } from '../../lib/fanAIWorld/types'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { listNpcRecords, npcLibraryChanges } from '../../lib/npcLibraryStore'
import type { FanWorldController } from './fanWorldController'
import { loadLibrarySprite, type LibrarySprite } from './npcSprites'

export const ROSTER_SEED = 20_261_205
export const DEFAULT_ROSTER_SIZE = 18

export interface FanRosterState {
  useBuiltin: boolean
  useLibrary: boolean
  size: number
  libraryCount: number
  libraryError: string
  roster: FanNpcProfile[]
  setUseBuiltin: (value: boolean) => void
  setUseLibrary: (value: boolean) => void
  setSize: (value: number) => void
  respawn: () => void
}

async function decodeSprites(records: readonly NpcRecord[]): Promise<Map<string, LibrarySprite>> {
  const settled = await Promise.allSettled(records.map(record => loadLibrarySprite(record.npc, record.sprite)))
  const out = new Map<string, LibrarySprite>()
  settled.forEach((result, index) => { if (result.status === 'fulfilled') out.set(records[index].npc.id, result.value) })
  return out
}

/** Reads the NPC library and keeps the controller's sprites in sync with it. */
function useLibraryRecords(controller: FanWorldController): { records: NpcRecord[]; error: string } {
  const [state, setState] = useState<{ records: NpcRecord[]; error: string }>({ records: [], error: '' })
  useEffect(() => {
    let active = true
    let loaded: Map<string, LibrarySprite> = new Map()
    const load = async () => {
      try {
        const records = (await listNpcRecords()).filter(record => record.npc.gameplay.role !== 'player')
        const sprites = await decodeSprites(records)
        if (!active) { sprites.forEach(sprite => sprite.image.close()); return }
        controller.setLibrarySprites(sprites)
        loaded.forEach(sprite => sprite.image.close())
        loaded = sprites
        setState({ records, error: '' })
      } catch (error) {
        if (active) setState({ records: [], error: error instanceof Error ? error.message : String(error) })
      }
    }
    void load()
    const onChange = () => { void load() }
    npcLibraryChanges.addEventListener('change', onChange)
    return () => {
      active = false
      npcLibraryChanges.removeEventListener('change', onChange)
      controller.setLibrarySprites(new Map())
      loaded.forEach(sprite => sprite.image.close())
    }
  }, [controller])
  return state
}

export function useFanRoster(controller: FanWorldController, lang: FanLang): FanRosterState {
  const [useBuiltin, setUseBuiltin] = useState(true)
  const [useLibrary, setUseLibrary] = useState(true)
  const [size, setSize] = useState(DEFAULT_ROSTER_SIZE)
  const { records, error } = useLibraryRecords(controller)
  const libraryProfiles = useMemo(() => records.map((record, index) => profileFromLibrary(record.npc, lang, index)), [records, lang])
  const roster = useMemo(() => {
    const builtin = useBuiltin ? buildBuiltinRoster(lang, size, ROSTER_SEED) : []
    return mergeRoster(useLibrary ? libraryProfiles : [], builtin, size)
  }, [lang, size, useBuiltin, useLibrary, libraryProfiles])
  useEffect(() => { controller.setRoster(roster) }, [controller, roster])
  return {
    useBuiltin, useLibrary, size, libraryCount: records.length, libraryError: error, roster,
    setUseBuiltin, setUseLibrary, setSize, respawn: () => controller.respawn(),
  }
}
