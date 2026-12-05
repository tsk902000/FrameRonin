import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { App } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import {
  checkCapacity, emptyProject, fetchImageLink, importCard, readProject, serializeProject, withHistory, type ImageCard, type ImageProject,
} from '../../lib/freeImageCanvas'
import type { StashItem } from '../../stash/context'
import { setCanvasSink, takeWaitingReturns, type CanvasSink } from './canvasSink'
import { loadCachedCanvas, saveCachedCanvas } from './projectCache'
import { storedProject, storeProject } from './projectStore'
import type { CanvasTask } from './useCanvasTask'
import { useCardText } from './useCardText'

type ProjectRef = RefObject<ImageProject>
type SetProject = Dispatch<SetStateAction<ImageProject>>

export interface ProjectImports {
  append: (cards: ImageCard[]) => void
  addFiles: (files: readonly File[], parent: string | null) => Promise<void>
  addStashed: (item: StashItem) => Promise<void>
  addLink: (url: string) => Promise<void>
}

export interface FreeImageProject extends ProjectImports {
  project: ImageProject
  setProject: SetProject
  /** Latest project; appends update it synchronously so capacity checks see cards added in the same task. */
  projectRef: ProjectRef
  /** Replaces the canvas with a saved file without asking (the file picker path). */
  loadFile: (file: File) => void
  /** Replaces the canvas with a saved file, asking first when the current canvas has cards. */
  confirmLoad: (file: File) => void
  /** Starts an empty canvas, asking first when the current canvas has cards. */
  newCanvas: () => void
  /** State of the browser cache that restores the unsaved canvas after a reload. */
  cacheNotice: CacheNotice
}

export type CacheNotice = '' | 'loading' | 'restored' | 'failed'
const CACHE_DELAY_MS = 800
/** The cache is read once per page load, before the first save may overwrite it. */
let cacheRestoreStarted = false

/** Registers this canvas as the destination for generated images, including background jobs. */
function useCanvasSink(projectRef: ProjectRef, setProject: SetProject) {
  useEffect(() => {
    const sink: CanvasSink = {
      addGenerated: async (file, meta) => {
        const parent = meta.parent && projectRef.current.cards.some(card => card.id === meta.parent) ? meta.parent : null
        const card: ImageCard = { ...(await importCard(file, parent)), prompt: meta.prompt.slice(0, 4000) }
        const cards = [...projectRef.current.cards, card]
        checkCapacity(cards)
        projectRef.current = { ...projectRef.current, cards }
        setProject(current => ({ ...current, cards: [...current.cards, card], history: withHistory(current.history, { prompt: meta.prompt, status: 'done', cardId: card.id }) }))
      },
      recordFailure: (prompt, detail) => setProject(current => ({ ...current, history: withHistory(current.history, { prompt, status: 'failed', detail }) })),
    }
    setCanvasSink(sink)
    // Results handed back by other tools while the canvas was closed (e.g. Perfect Directions) become branch cards now.
    for (const item of takeWaitingReturns()) {
      sink.addGenerated(item.file, item.meta).catch(error => sink.recordFailure(item.meta.prompt, error instanceof Error ? error.message : String(error)))
    }
    return () => setCanvasSink(null)
  }, [projectRef, setProject])
}

/** Restores the unsaved canvas from the browser cache after a reload and keeps the cache up to date. */
function useCanvasCache(project: ImageProject, projectRef: ProjectRef, setProject: SetProject): CacheNotice {
  // The first canvas of a page load reads the cache when it is still empty; the notice shows while that runs.
  const [notice, setNotice] = useState<CacheNotice>(() => !cacheRestoreStarted && !project.cards.length && !project.history.length ? 'loading' : '')
  const ready = useRef(cacheRestoreStarted)
  const timer = useRef<number | null>(null)
  useEffect(() => {
    if (cacheRestoreStarted) return
    cacheRestoreStarted = true
    const untouched = () => !projectRef.current.cards.length && !projectRef.current.history.length
    if (!untouched()) { ready.current = true; return }
    loadCachedCanvas()
      .then(async text => {
        const restored = text ? await readProject(new File([text], 'cached-canvas.json', { type: 'application/json' })) : null
        if (restored?.cards.length && untouched()) {
          setProject(restored)
          setNotice('restored')
        } else setNotice('')
      })
      // An unreadable or invalid cache is ignored; the next save replaces it.
      .catch(() => setNotice(''))
      .finally(() => { ready.current = true })
  }, [projectRef, setProject])
  useEffect(() => {
    if (!ready.current) return
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      saveCachedCanvas(serializeProject(projectRef.current)).catch(() => setNotice('failed'))
    }, CACHE_DELAY_MS)
  }, [project, projectRef])
  useEffect(() => () => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    void saveCachedCanvas(serializeProject(projectRef.current)).catch(() => undefined)
  }, [projectRef])
  return notice
}

/** Adds imported files, stashed images and image links as new cards, respecting the card limit. */
function useProjectImports(projectRef: ProjectRef, setProject: SetProject): ProjectImports {
  const { lang } = useLanguage()
  const ct = useCardText()
  function append(cards: ImageCard[]) {
    const next = [...projectRef.current.cards, ...cards]
    checkCapacity(next)
    projectRef.current = { ...projectRef.current, cards: next }
    setProject(p => ({ ...p, cards: [...p.cards, ...cards] }))
  }
  async function addFiles(files: readonly File[], parent: string | null) {
    checkCapacity(projectRef.current.cards, files.length)
    const cards: ImageCard[] = []
    for (const file of files) {
      cards.push(await importCard(file, parent))
      checkCapacity([...projectRef.current.cards, ...cards])
    }
    append(cards)
  }
  async function addStashed(item: StashItem) {
    checkCapacity(projectRef.current.cards, 1)
    const response = await fetch(item.url)
    if (!response.ok) throw new Error(canvasText(lang, 'stashReadError'))
    const blob = await response.blob()
    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
    append([await importCard(new File([blob], item.name || `stash.${extension}`, { type: blob.type }))])
  }
  async function addLink(url: string) {
    const file = await fetchImageLink(url).catch(() => { throw new Error(ct('urlInvalid')) })
    await addFiles([file], null)
  }
  return { append, addFiles, addStashed, addLink }
}

/** Free Image project state, kept in the module store so it survives switching tools. */
export function useFreeImageProject({ run, setError }: Pick<CanvasTask, 'run' | 'setError'>): FreeImageProject {
  const { modal } = App.useApp()
  const ct = useCardText()
  const [project, setProject] = useState(storedProject)
  const projectRef = useRef(project)
  useEffect(() => {
    projectRef.current = project
    storeProject(project)
  }, [project])
  useCanvasSink(projectRef, setProject)
  const cacheNotice = useCanvasCache(project, projectRef, setProject)
  const imports = useProjectImports(projectRef, setProject)
  function confirmDiscard(content: string, action: () => void) {
    if (!projectRef.current.cards.length) action()
    else modal.confirm({ content, onOk: action, zIndex: 1200 })
  }
  const loadFile = (file: File) => void run(async () => setProject(await readProject(file)))
  return {
    ...imports, project, setProject, projectRef, loadFile, cacheNotice,
    confirmLoad: file => confirmDiscard(ct('loadConfirm'), () => loadFile(file)),
    newCanvas: () => confirmDiscard(ct('newConfirm'), () => { setProject(emptyProject); setError('') }),
  }
}
