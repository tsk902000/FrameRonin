import { useCallback, useEffect, useRef, useState } from 'react'
import { clearSession, replaceSessionResults, saveSessionDraft } from '../../lib/sequenceSessionCache'
import {
  activeViewChanged, commitPlan, draftRecord, newSessionMemory, planSync, restoreSession,
  type SequenceSessionOptions, type SessionMemory, type SessionStatus,
} from './sessionSync'

export type { SequenceSessionOptions, SessionStatus, SessionVariant } from './sessionSync'
export type SessionProblem = 'unavailable' | 'full'

export interface SequenceSession {
  autoCache: boolean
  setAutoCache: (value: boolean) => void
  status: SessionStatus
  restored: number
  problem: SessionProblem | null
  busy: boolean
  clear: () => void
}

const AUTO_KEY = 'frameronin-sequence-session-cache'
const SAVE_DELAY_MS = 800
/** Editor view changes (cursor, columns, selection, loop) do not change state; they are checked this often. */
const VIEW_CHECK_MS = 2000
const EMPTY: SessionStatus = { count: 0, bytes: 0, skipped: 0 }

function loadAuto(): boolean {
  try { return localStorage.getItem(AUTO_KEY) !== 'off' } catch { return true }
}

function problemOf(cause: unknown): SessionProblem {
  return cause instanceof DOMException && cause.name === 'QuotaExceededError' ? 'full' : 'unavailable'
}

const fileKey = (file?: File) => file ? `${file.name}:${file.size}:${file.lastModified}` : ''

function draftKeyOf(options: SequenceSessionOptions): string {
  if (!options.enabled) return ''
  const files = [...Object.values(options.references), ...options.auxiliary.map(item => item.file)].map(fileKey).join('|')
  return JSON.stringify(options.draft) + files + options.auxiliary.map(item => item.note).join('|') + `#${options.activeVersion ?? ''}`
}

/** Runs `task` after SAVE_DELAY_MS once the session is ready; a newer change (`key` or `extra`) restarts the delay. */
function useDebouncedSave(active: boolean, ready: { current: boolean }, task: () => void, key: unknown, extra?: unknown): void {
  useEffect(() => {
    if (!active || !ready.current) return
    const timer = window.setTimeout(task, SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [active, ready, task, key, extra])
}

/** Automatic result cache and session restore for Free Sequence (variants, frame edits, view and form draft). */
export function useSequenceSession(options: SequenceSessionOptions): SequenceSession {
  const latest = useRef(options)
  useEffect(() => { latest.current = options })
  const memory = useRef<SessionMemory>(newSessionMemory())
  const ready = useRef(false)
  /** Set by "Clear": nothing is written again until the results or the form change. */
  const cleared = useRef(false)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const [autoCache, setAutoCacheState] = useState(loadAuto)
  const [status, setStatus] = useState<SessionStatus>(EMPTY)
  const [restored, setRestored] = useState(0)
  const [problem, setProblem] = useState<SessionProblem | null>(null)
  const [busy, setBusy] = useState(false)
  const enqueue = useCallback((task: () => Promise<void>) => { queue.current = queue.current.then(task, task); return queue.current }, [])
  const sync = useCallback(() => void enqueue(async () => {
    try {
      const plan = await planSync(latest.current, memory.current)
      await replaceSessionResults(plan.put, plan.keep, memory.current.known)
      commitPlan(memory.current, plan)
      setStatus(plan.status)
      setProblem(null)
    } catch (cause) { setProblem(problemOf(cause)) }
  }), [enqueue])
  const saveDraft = useCallback(() => void enqueue(async () => {
    try { await saveSessionDraft(draftRecord(latest.current, memory.current.ids)) } catch (cause) { setProblem(problemOf(cause)) }
  }), [enqueue])
  const saveAll = useCallback(() => {
    if (!ready.current || cleared.current || !latest.current.enabled || !loadAuto()) return
    sync()
    saveDraft()
  }, [sync, saveDraft])
  const changedSync = useCallback(() => { cleared.current = false; sync() }, [sync])
  const changedDraft = useCallback(() => { cleared.current = false; saveDraft() }, [saveDraft])

  useEffect(() => {
    if (!latest.current.enabled || !loadAuto()) { ready.current = true; return }
    let cancelled = false
    restoreSession(() => latest.current, memory.current, () => cancelled).then(
      count => { if (!cancelled) setRestored(count) },
      cause => { if (!cancelled) setProblem(problemOf(cause)) },
    ).finally(() => {
      if (cancelled) return
      ready.current = true
      // Changes made while restoring were skipped; write the current state once.
      saveAll()
    })
    return () => { cancelled = true }
  }, [saveAll])

  const { enabled, variants, activeVersion } = options
  const active = enabled && autoCache
  useDebouncedSave(active, ready, changedSync, variants, activeVersion)
  useDebouncedSave(active, ready, changedDraft, draftKeyOf(options))
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      if (ready.current && !cleared.current && activeViewChanged(latest.current, memory.current)) sync()
    }, VIEW_CHECK_MS)
    const hidden = () => { if (document.visibilityState === 'hidden') saveAll() }
    document.addEventListener('visibilitychange', hidden)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', hidden) }
  }, [active, sync, saveAll])
  useEffect(() => () => saveAll(), [saveAll])

  const clear = useCallback(() => {
    // Block view checks and tab-hide saves from the click on, not only once the database is cleared.
    cleared.current = true
    setBusy(true)
    void enqueue(async () => {
      try {
        await clearSession()
        memory.current = { ...newSessionMemory(), ids: memory.current.ids }
        setStatus(EMPTY)
        setProblem(null)
      } catch (cause) { setProblem(problemOf(cause)) } finally { setBusy(false) }
    })
  }, [enqueue])
  const setAutoCache = useCallback((value: boolean) => {
    setAutoCacheState(value)
    try { localStorage.setItem(AUTO_KEY, value ? 'on' : 'off') } catch { /* Applies for this session only. */ }
    if (!value) clear()
  }, [clear])
  return { autoCache, setAutoCache, status, restored, problem, busy, clear }
}
