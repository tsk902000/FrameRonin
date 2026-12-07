// State hooks for Wuxia Dream: the project with a per-browser draft, the local NPC library and actor preview frames.
import { useCallback, useEffect, useRef, useState } from 'react'
import { previewClipName } from '../../lib/npcLibrary'
import type { NpcRecord } from '../../lib/npcLibraryArchive'
import { listNpcRecords, npcLibraryChanges } from '../../lib/npcLibraryStore'
import { hasAssets, type PlantAssets } from '../../lib/plantAssets'
import { loadDraftAssets, saveDraftAssets } from '../../lib/wuxiaDraftAssets'
import {
  defaultWuxiaProject, MAX_WUXIA_PROJECT_BYTES, readWuxiaDraft, replacePlantAssets, wuxiaProjectBytes, wuxiaProjectJson,
  type WuxiaActor, type WuxiaLang, type WuxiaProject, type WuxiaSlot,
} from '../../lib/wuxiaProject'
import { TOWN_HISTORY_KEY } from '../../lib/wuxiaTownHistory'
import { placeholderRecord } from '../../lib/wuxiaRoster'

const DRAFT_KEY = 'spritebook.wuxiaDream.project'
/** Where a draft that could not be read is set aside before new drafts take its key. */
const UNREADABLE_KEY = 'spritebook.wuxiaDream.unreadableDraft'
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

/**
 * False when storage refuses the draft (blocked or full); the page warns when that would lose a refined terrain. The
 * plant assets are left out: they are kept in IndexedDB (useDraftAssets). The draft comes first: when storage is full,
 * the town editor's undo history is dropped to make room and the draft is written again.
 */
function writeDraft(project: WuxiaProject): boolean {
  const text = wuxiaProjectJson(project, false)
  try {
    localStorage.setItem(DRAFT_KEY, text)
    return true
  } catch { /* Full or blocked: try again below without the undo history. */ }
  try {
    localStorage.removeItem(TOWN_HISTORY_KEY)
    localStorage.setItem(DRAFT_KEY, text)
    return true
  } catch { return false }
}

export type ProjectUpdate = (update: (project: WuxiaProject) => WuxiaProject) => void

/** 'notRestored': the draft's plant assets could not be read back; 'notKept': storage refused the current ones. */
export type DraftAssetsStatus = 'ok' | 'notRestored' | 'notKept'

export interface WuxiaProjectState {
  project: WuxiaProject
  update: ProjectUpdate
  replace: (project: WuxiaProject) => void
  draft: DraftState
  /** False after storage refused the last draft write (for example when localStorage is full). */
  draftSaved: boolean
  assetsStatus: DraftAssetsStatus
}

/** A value no project's assets are (compared by identity): the next save writes the current assets, or removes the record. */
const STORED_ELSEWHERE: PlantAssets = Object.freeze({})

const restorable = (draft: DraftState) => draft.status === 'restored' || draft.status === 'repaired'

/**
 * The draft's plant assets in IndexedDB, stored whenever they change. A restored draft gets its stored assets back once
 * read, unless the assets were decided first (a loaded project, an applied refinement, a dock change): the stored
 * record is then replaced by the decision, even when that is "no assets". A page without a restorable draft, a record
 * that cannot be read and one too large for the project are removed, so they never attach to a later draft.
 */
function useDraftAssets(project: WuxiaProject, update: ProjectUpdate, draft: DraftState): { status: DraftAssetsStatus; decide: () => void } {
  const [status, setStatus] = useState<DraftAssetsStatus>('ok')
  const [ready, setReady] = useState(() => !restorable(draft))
  const saved = useRef<PlantAssets | undefined>(restorable(draft) ? project.assets : STORED_ELSEWHERE)
  const decided = useRef(false)
  const initial = useRef(project.assets)
  const latest = useRef(project)
  useEffect(() => {
    latest.current = project
    if (project.assets !== initial.current) decided.current = true
  })
  useEffect(() => {
    if (!restorable(draft)) return
    let active = true
    loadDraftAssets().then(assets => {
      if (!active) return
      if (decided.current) { saved.current = STORED_ELSEWHERE; return }
      if (!assets) return
      if (wuxiaProjectBytes(latest.current, assets) > MAX_WUXIA_PROJECT_BYTES) throw new Error('Draft assets do not fit the project')
      saved.current = assets
      update(p => (p.assets ? p : replacePlantAssets(p, assets)))
    }).catch(() => {
      if (!active) return
      setStatus('notRestored')
      saved.current = STORED_ELSEWHERE
    }).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [draft, update])
  useEffect(() => {
    if (!ready || project.assets === saved.current) return
    const assets = project.assets
    saved.current = assets
    // Only refused assets warn: a refused removal loses nothing of the current project.
    saveDraftAssets(assets).then(() => setStatus(s => (s === 'notKept' ? 'ok' : s))).catch(() => { if (hasAssets(assets)) setStatus('notKept') })
  }, [ready, project.assets])
  const decide = useCallback(() => { decided.current = true }, [])
  return { status, decide }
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
  const update = useCallback<ProjectUpdate>(change => setProject(previous => change(previous)), [])
  const { status: assetsStatus, decide } = useDraftAssets(project, update, loaded.draft)
  /** A whole new project (a loaded file, an applied refinement) also decides its plant assets. */
  const replace = useCallback((next: WuxiaProject) => { decide(); setProject(next) }, [decide])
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
  return { project, update, replace, draft: loaded.draft, draftSaved, assetsStatus }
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
