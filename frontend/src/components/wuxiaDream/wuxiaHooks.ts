// State hooks for Wuxia Dream: the project with a per-browser draft, the local NPC library and actor preview frames.
import { useCallback, useEffect, useState } from 'react'
import { previewClipName } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { listNpcRecords, npcLibraryChanges } from '../../lib/npcLibraryStore'
import { defaultWuxiaProject, readWuxiaProject, wuxiaProjectJson, type WuxiaActor, type WuxiaLang, type WuxiaProject, type WuxiaSlot } from '../../lib/wuxiaProject'
import { placeholderRecord } from '../../lib/wuxiaRoster'

const DRAFT_KEY = 'frameronin.wuxiaDream.project'
const DRAFT_DELAY_MS = 400

function readDraft(): WuxiaProject | null {
  try {
    const text = localStorage.getItem(DRAFT_KEY)
    return text ? readWuxiaProject(text) : null
  } catch { return null }
}

function writeDraft(project: WuxiaProject): void {
  try { localStorage.setItem(DRAFT_KEY, wuxiaProjectJson(project)) } catch { /* Private windows and full storage only lose the convenience draft. */ }
}

export type ProjectUpdate = (update: (project: WuxiaProject) => WuxiaProject) => void

/** The working project, restored from this browser's draft (so a trip to another tool keeps it) and saved shortly after each change. */
export function useWuxiaProject(lang: WuxiaLang): { project: WuxiaProject; update: ProjectUpdate; replace: (project: WuxiaProject) => void } {
  const [project, setProject] = useState<WuxiaProject>(() => readDraft() ?? defaultWuxiaProject(lang))
  useEffect(() => {
    const timer = setTimeout(() => writeDraft(project), DRAFT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [project])
  const update = useCallback<ProjectUpdate>(change => setProject(previous => change(previous)), [])
  return { project, update, replace: setProject }
}

export interface NpcLibraryState { records: NpcRecord[]; error: string; loaded: boolean }

/** The browser's NPC library, reloaded whenever another tool saves to it. */
export function useNpcRecords(): NpcLibraryState {
  const [state, setState] = useState<NpcLibraryState>({ records: [], error: '', loaded: false })
  useEffect(() => {
    let active = true
    const load = () => listNpcRecords()
      .then(records => { if (active) setState({ records, error: '', loaded: true }) })
      .catch((cause: unknown) => { if (active) setState(previous => ({ ...previous, loaded: true, error: cause instanceof Error ? cause.message : String(cause) })) })
    void load()
    npcLibraryChanges.addEventListener('change', load)
    return () => { active = false; npcLibraryChanges.removeEventListener('change', load) }
  }, [])
  return state
}

/** The record a roster slot shows: its library NPC when present, otherwise the built-in figure. */
export function actorRecord(actor: WuxiaActor, records: readonly NpcRecord[]): NpcRecord {
  return (actor.source === 'library' && records.find(record => record.npc.id === actor.npcId)) || placeholderRecord(actor.slot, actor.name)
}

export type ActorFrames = Partial<Record<WuxiaSlot, HTMLCanvasElement>>

async function firstFrame(record: NpcRecord): Promise<HTMLCanvasElement> {
  const clip = record.npc.clips[previewClipName(record.npc)]
  const frame = clip?.frames[0] ?? { x: 0, y: 0, w: record.npc.sheet.width, h: record.npc.sheet.height }
  const bitmap = await createImageBitmap(record.sprite)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = frame.w
    canvas.height = frame.h
    canvas.getContext('2d')?.drawImage(bitmap, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h)
    return canvas
  } finally { bitmap.close() }
}

/** First idle frame of each roster actor, for map markers and 3D billboards. */
export function useActorFrames(roster: readonly WuxiaActor[], records: readonly NpcRecord[]): ActorFrames {
  const [frames, setFrames] = useState<ActorFrames>({})
  const key = roster.map(actor => `${actor.slot}:${actor.source}:${actor.npcId}`).join('|')
  useEffect(() => {
    let active = true
    const sources = roster.map(actor => ({ slot: actor.slot, record: actorRecord(actor, records) }))
    Promise.all(sources.map(async ({ slot, record }) => [slot, await firstFrame(record)] as const))
      .then(list => { if (active) setFrames(Object.fromEntries(list)) })
      .catch(() => { if (active) setFrames({}) })
    return () => { active = false }
    // The key lists everything the frames depend on; names and lines do not change the art.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, records])
  return frames
}
