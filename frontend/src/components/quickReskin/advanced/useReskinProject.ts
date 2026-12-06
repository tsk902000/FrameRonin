/** Lists local advanced reskin projects and keeps the open one in sync with IndexedDB (including background deliveries). */
import { useCallback, useEffect, useState } from 'react'
import { cleanName, newProject, type ProjectSummary, type ReskinProject } from '../../../lib/reskinProject'
import {
  createProject, deleteProject, listProjects, loadProject, readCurrentProjectId, subscribeProjects, updateProject, writeCurrentProjectId,
} from '../../../lib/reskinProjectStore'

export interface ReskinProjectState {
  summaries: ProjectSummary[]
  /** The open project, or null while none is open or it is still loading. */
  project: ReskinProject | null
  /** Last storage error (list or load). */
  error: unknown
  create: (name: string) => Promise<void>
  open: (id: string) => void
  rename: (name: string) => Promise<void>
  remove: () => Promise<void>
  update: (change: (project: ReskinProject) => ReskinProject) => Promise<ReskinProject | null>
  reload: () => void
}

export function useReskinProject(): ReskinProjectState {
  const [summaries, setSummaries] = useState<ProjectSummary[]>([])
  const [projectId, setProjectId] = useState<string | null>(() => readCurrentProjectId())
  const [loaded, setLoaded] = useState<ReskinProject | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => subscribeProjects(() => setRevision(n => n + 1)), [])

  useEffect(() => {
    let current = true
    listProjects()
      .then(list => {
        if (!current) return
        setSummaries(list)
        setProjectId(id => id && list.some(item => item.id === id) ? id : list[0]?.id ?? null)
      })
      .catch(cause => { if (current) setError(cause) })
    return () => { current = false }
  }, [revision])

  useEffect(() => {
    if (!projectId) return
    let current = true
    loadProject(projectId)
      .then(project => { if (current) { setLoaded(project); setError(null) } })
      .catch(cause => { if (current) setError(cause) })
    return () => { current = false }
  }, [projectId, revision])

  useEffect(() => { writeCurrentProjectId(projectId) }, [projectId])

  const project = loaded && loaded.id === projectId ? loaded : null

  const create = useCallback(async (name: string) => {
    const created = await createProject(newProject(cleanName(name) || name))
    setLoaded(created)
    setProjectId(created.id)
  }, [])

  const update = useCallback(async (change: (project: ReskinProject) => ReskinProject) => {
    if (!projectId) return null
    const saved = await updateProject(projectId, change)
    setLoaded(saved)
    return saved
  }, [projectId])

  const rename = useCallback(async (name: string) => {
    const clean = cleanName(name)
    if (clean) await update(project => ({ ...project, name: clean }))
  }, [update])

  const remove = useCallback(async () => {
    if (!projectId) return
    setProjectId(null)
    await deleteProject(projectId)
  }, [projectId])

  const open = useCallback((id: string) => setProjectId(id), [])
  const reload = useCallback(() => { setError(null); setRevision(n => n + 1) }, [])

  return { summaries, project, error, create, open, rename, remove, update, reload }
}
