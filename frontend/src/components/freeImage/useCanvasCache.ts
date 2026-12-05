import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { readProject, serializeProject, type ImageProject } from '../../lib/freeImageCanvas'
import { loadCachedCanvas, saveCachedCanvas } from './projectCache'
import { storedProject, storeProject } from './projectStore'

export type CacheNotice = '' | 'loading' | 'restored' | 'unrestored' | 'failed'

type ProjectRef = RefObject<ImageProject>
type SetProject = Dispatch<SetStateAction<ImageProject>>
type Timer = { current: number | null }

interface OpenCanvas {
  projectRef: ProjectRef
  setProject: SetProject
  setNotice: (notice: CacheNotice) => void
}

const CACHE_DELAY_MS = 800

/*
 * Restore state of this page load. Like the project store it lives at module level: a restore that finishes after
 * the canvas was closed still reaches the stored project, and no canvas saves over the cache before the read settled.
 */
let restoring: Promise<void> | null = null
let cacheSettled = false
/** After a failed restore, the project open at the time; it is not saved over the unread cache until the canvas changes. */
let heldProject: ImageProject | null = null
/** The outcome of a restore that settled while no canvas was open, shown when one opens. */
let unseenNotice: CacheNotice = ''
let openCanvas: OpenCanvas | null = null

const untouched = (project: ImageProject) => !project.cards.length && !project.history.length

function currentProject(): ImageProject {
  return openCanvas?.projectRef.current ?? storedProject()
}

function announce(notice: CacheNotice): void {
  if (openCanvas) openCanvas.setNotice(notice)
  else unseenNotice = notice
}

async function restoreCache(): Promise<void> {
  try {
    const text = await loadCachedCanvas()
    const restored = text ? await readProject(new File([text], 'cached-canvas.json', { type: 'application/json' })) : null
    // A canvas the user already started wins over the cached one; its next save replaces the cache.
    if (!restored?.cards.length || !untouched(currentProject())) { announce(''); return }
    storeProject(restored)
    openCanvas?.setProject(current => untouched(current) ? restored : current)
    announce('restored')
  } catch {
    // The cache could not be read or is invalid: keep it until the user changes the canvas.
    heldProject = currentProject()
    announce('unrestored')
  } finally {
    cacheSettled = true
  }
}

/** Notice for a canvas that opens now: the restore still running, a held unreadable cache, or an unseen restore result. */
function initialNotice(project: ImageProject): CacheNotice {
  if (!cacheSettled && (restoring !== null || untouched(project))) return 'loading'
  return heldProject ? 'unrestored' : unseenNotice
}

/** Saves the canvas to the cache shortly after a change, once the restore settled and unless the unread cache is held. */
function scheduleSave(projectRef: ProjectRef, timer: Timer, setNotice: (notice: CacheNotice) => void): void {
  if (!cacheSettled) return
  if (heldProject) {
    if (projectRef.current === heldProject) return
    heldProject = null
    setNotice('')
  }
  if (timer.current !== null) window.clearTimeout(timer.current)
  timer.current = window.setTimeout(() => {
    timer.current = null
    saveCachedCanvas(serializeProject(projectRef.current)).catch(() => setNotice('failed'))
  }, CACHE_DELAY_MS)
}

/** Restores the unsaved canvas from the browser cache after a reload and keeps the cache up to date. */
export function useCanvasCache(project: ImageProject, projectRef: ProjectRef, setProject: SetProject): CacheNotice {
  // The first canvas of a page load reads the cache when it is still empty; the notice shows while that runs.
  const [notice, setNotice] = useState<CacheNotice>(() => initialNotice(project))
  const timer = useRef<number | null>(null)
  useEffect(() => {
    const canvas: OpenCanvas = { projectRef, setProject, setNotice }
    openCanvas = canvas
    unseenNotice = ''
    if (!restoring) {
      if (untouched(projectRef.current)) restoring = restoreCache()
      else { cacheSettled = true; restoring = Promise.resolve() }
    }
    let open = true
    // A canvas opened while the restore runs saves only after it settled.
    void restoring.then(() => { if (open) scheduleSave(projectRef, timer, setNotice) })
    return () => {
      open = false
      if (openCanvas === canvas) openCanvas = null
    }
  }, [projectRef, setProject])
  useEffect(() => {
    scheduleSave(projectRef, timer, setNotice)
  }, [project, projectRef])
  useEffect(() => () => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    void saveCachedCanvas(serializeProject(projectRef.current)).catch(() => undefined)
  }, [projectRef])
  return notice
}
