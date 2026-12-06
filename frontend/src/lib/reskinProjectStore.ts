/**
 * Advanced reskin projects in this browser's IndexedDB. Full projects (with images) and light summaries live in two
 * stores written together, so the project switcher never loads images. Writes to one project are serialized.
 */
import { projectBytes, summarize, type ProjectSummary, type ReskinProject } from './reskinProject'
import { parseProject, ProjectFormatError } from './reskinProjectParse'

const DB_NAME = 'frameronin-reskin-projects'
const PROJECTS = 'projects'
const SUMMARIES = 'summaries'
const CURRENT_KEY = 'frameronin-reskin-project-current'
export const MAX_PROJECTS = 24
export const MAX_PROJECT_BYTES = 160 * 1024 * 1024

/** Storage refused a write or read; `kind` lets the UI explain what to do. */
export class ProjectStoreError extends Error {
  readonly kind: 'unavailable' | 'tooLarge' | 'tooMany' | 'missing' | 'unreadable'
  constructor(kind: ProjectStoreError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try { request = indexedDB.open(DB_NAME, 1) } catch (cause) {
      reject(new ProjectStoreError('unavailable', cause instanceof Error ? cause.message : String(cause)))
      return
    }
    request.onupgradeneeded = () => {
      request.result.createObjectStore(PROJECTS, { keyPath: 'id' })
      request.result.createObjectStore(SUMMARIES, { keyPath: 'id' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(new ProjectStoreError('unavailable', request.error?.message ?? 'IndexedDB is unavailable.'))
    request.onblocked = () => reject(new ProjectStoreError('unavailable', 'Local projects are blocked by another tab.'))
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDatabase()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction([PROJECTS, SUMMARIES], mode)
      const request = run(tx)
      tx.oncomplete = () => resolve(request ? request.result : undefined)
      const fail = () => reject(new ProjectStoreError(tx.error?.name === 'QuotaExceededError' ? 'tooLarge' : 'unavailable',
        tx.error?.message ?? 'The local project transaction failed.'))
      tx.onabort = fail
      tx.onerror = fail
    })
  } finally { db.close() }
}

function isSummary(value: unknown): value is ProjectSummary {
  if (typeof value !== 'object' || !value) return false
  const s = value as Record<string, unknown>
  return typeof s.id === 'string' && typeof s.name === 'string' && typeof s.updatedAt === 'number' &&
    typeof s.createdAt === 'number' && typeof s.bytes === 'number' && typeof s.frames === 'number'
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const rows = await transact<unknown[]>('readonly', tx => tx.objectStore(SUMMARIES).getAll())
  return (rows ?? []).filter(isSummary).sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function loadProject(id: string): Promise<ReskinProject> {
  const row = await transact<unknown>('readonly', tx => tx.objectStore(PROJECTS).get(id))
  if (row === undefined) throw new ProjectStoreError('missing', 'The local project could not be found.')
  try { return parseProject(row) } catch (cause) {
    if (cause instanceof ProjectFormatError) throw new ProjectStoreError('unreadable', `The local project is unreadable (${cause.message}).`)
    throw cause
  }
}

async function putProject(project: ReskinProject, isNew: boolean): Promise<void> {
  if (projectBytes(project) > MAX_PROJECT_BYTES) throw new ProjectStoreError('tooLarge', 'The project exceeds the local size limit.')
  if (isNew && (await listProjects()).length >= MAX_PROJECTS) throw new ProjectStoreError('tooMany', 'Too many local projects.')
  await transact('readwrite', tx => {
    tx.objectStore(PROJECTS).put(project)
    tx.objectStore(SUMMARIES).put(summarize(project))
  })
}

const listeners = new Set<(id: string) => void>()
const queues = new Map<string, Promise<unknown>>()

/** Queued behind pending writes to the same project, so a late update cannot bring a deleted project back. */
export function deleteProject(id: string): Promise<void> {
  return serialized(id, async () => {
    await transact('readwrite', tx => {
      tx.objectStore(PROJECTS).delete(id)
      tx.objectStore(SUMMARIES).delete(id)
    })
    emit(id)
  })
}

/** Called after any project write (including deliveries from background jobs). */
export function subscribeProjects(listener: (id: string) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function emit(id: string): void {
  for (const listener of listeners) listener(id)
}

function serialized<T>(id: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(id) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(work)
  queues.set(id, next)
  void next.finally(() => { if (queues.get(id) === next) queues.delete(id) }).catch(() => undefined)
  return next
}

export async function createProject(project: ReskinProject): Promise<ReskinProject> {
  return serialized(project.id, async () => {
    await putProject(project, true)
    emit(project.id)
    return project
  })
}

/** Load, change and save one project; concurrent updates to the same project run one after another. */
export function updateProject(id: string, change: (project: ReskinProject) => ReskinProject): Promise<ReskinProject> {
  return serialized(id, async () => {
    const before = await loadProject(id)
    const after = change(before)
    if (after === before) return before
    const saved = { ...after, updatedAt: Date.now() }
    await putProject(saved, false)
    emit(id)
    return saved
  })
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.()
    return estimate && typeof estimate.usage === 'number' && typeof estimate.quota === 'number'
      ? { usage: estimate.usage, quota: estimate.quota } : null
  } catch { return null }
}

export function readCurrentProjectId(): string | null {
  try { return localStorage.getItem(CURRENT_KEY) } catch { return null }
}

export function writeCurrentProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id)
    else localStorage.removeItem(CURRENT_KEY)
  } catch { /* Remembering the open project is a convenience; projects themselves are in IndexedDB. */ }
}
