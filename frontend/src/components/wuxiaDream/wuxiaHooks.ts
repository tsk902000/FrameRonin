// State hooks for Wuxia Dream: the project with a per-browser draft, the local NPC library and actor preview frames.
import { useCallback, useEffect, useRef, useState } from 'react'
import { previewClipName } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { listNpcRecords, npcLibraryChanges } from '../../lib/npcLibraryStore'
import { defaultWuxiaProject, readWuxiaDraft, wuxiaProjectJson, type WuxiaActor, type WuxiaLang, type WuxiaProject, type WuxiaSlot } from '../../lib/wuxiaProject'
import { placeholderRecord } from '../../lib/wuxiaRoster'

const DRAFT_KEY = 'frameronin.wuxiaDream.project'
/** Where a draft that could not be read is set aside before new drafts take its key. */
const UNREADABLE_KEY = 'frameronin.wuxiaDream.unreadableDraft'
const DRAFT_DELAY_MS = 400

/** How this browser's draft was found when the page opened; an unreadable draft's text is kept for download. */
export type DraftState = { status: 'none' | 'restored' | 'repaired' } | { status: 'unreadable'; text: string }

function loadDraft(lang: WuxiaLang): { project: WuxiaProject; draft: DraftState } {
  let text: string | null = null
  try { text = localStorage.getItem(DRAFT_KEY) } catch { /* Blocked storage: start without a draft. */ }
  if (!text) return { project: defaultWuxiaProject(lang), draft: { status: 'none' } }
  try {
    const { project, repaired } = readWuxiaDraft(text, lang)
    return { project, draft: { status: repaired ? 'repaired' : 'restored' } }
  } catch { return { project: defaultWuxiaProject(lang), draft: { status: 'unreadable', text } } }
}

/** Copies an unreadable draft aside; false when storage refuses, and then the draft must not be overwritten. */
function setAside(text: string): boolean {
  try { localStorage.setItem(UNREADABLE_KEY, text); return true } catch { return false }
}

/** False when storage refuses the draft (blocked or full); the page warns when that would lose a refined terrain. */
function writeDraft(project: WuxiaProject): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, wuxiaProjectJson(project))
    return true
  } catch { return false }
}

export type ProjectUpdate = (update: (project: WuxiaProject) => WuxiaProject) => void

export interface WuxiaProjectState {
  project: WuxiaProject
  update: ProjectUpdate
  replace: (project: WuxiaProject) => void
  draft: DraftState
  /** False after storage refused the last draft write (for example when localStorage is full). */
  draftSaved: boolean
}

/**
 * The working project, restored from this browser's draft (so a trip to another tool keeps it) and saved shortly after
 * each change. Leaving the page writes the last change at once, and an unreadable draft is set aside, never overwritten.
 */
export function useWuxiaProject(lang: WuxiaLang): WuxiaProjectState {
  const [loaded] = useState(() => loadDraft(lang))
  const [project, setProject] = useState(loaded.project)
  const [draftSaved, setDraftSaved] = useState(true)
  const unsaved = useRef<WuxiaProject | null>(null)
  const writable = useRef(loaded.draft.status !== 'unreadable')
  useEffect(() => {
    if (loaded.draft.status === 'unreadable') writable.current = setAside(loaded.draft.text)
  }, [loaded])
  useEffect(() => {
    unsaved.current = project
    const timer = setTimeout(() => {
      if (writable.current) setDraftSaved(writeDraft(project))
      unsaved.current = null
    }, DRAFT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [project])
  // Opening another tool or pressing B unmounts the page before the timer fires: write the last change now.
  useEffect(() => () => {
    if (unsaved.current && writable.current) writeDraft(unsaved.current)
    unsaved.current = null
  }, [])
  const update = useCallback<ProjectUpdate>(change => setProject(previous => change(previous)), [])
  return { project, update, replace: setProject, draft: loaded.draft, draftSaved }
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
