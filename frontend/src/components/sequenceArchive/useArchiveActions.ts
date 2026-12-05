import { useCallback, useEffect, useRef, useState } from 'react'
import { App } from 'antd'
import {
  clearSequenceResults, deleteSequenceResult, listSequenceResultEntries, promptKey, saveSequenceResult, type SequenceResultArchive,
} from '../../lib/sequenceResultArchive'
import { entryHash, exportSequenceArchive, readSequenceArchive, uniqueName } from '../../lib/sequenceArchiveBackup'
import { downloadBlob } from '../../lib/imageFileInput'
import { fillArchive, type ArchiveCopy } from './archiveCopy'

/** Adds backup entries whose content is new; returns how many were added and skipped. */
async function importEntries(incoming: readonly SequenceResultArchive[]): Promise<{ imported: number; skipped: number }> {
  const existing = await listSequenceResultEntries()
  const hashes = new Set(await Promise.all(existing.map(entryHash)))
  const taken = new Set(existing.map(entry => entry.name))
  let imported = 0
  for (const entry of incoming) {
    const hash = await entryHash(entry)
    if (hashes.has(hash)) continue
    hashes.add(hash)
    const name = uniqueName(entry.name, taken)
    taken.add(name)
    await saveSequenceResult({ ...entry, name })
    imported++
  }
  return { imported, skipped: incoming.length - imported }
}

export interface ArchiveActions {
  entries: SequenceResultArchive[]
  busy: boolean
  error: string
  status: string
  /** Single-flight runner: one archive task at a time, errors shown as `failure` (or the cause). */
  run: (action: () => Promise<void>, failure?: string) => Promise<void>
  /** Archives the snapshot `capture` returns (nothing when it returns null) under `name`. */
  save: (capture: () => Promise<Omit<SequenceResultArchive, 'name'> | null>, name: string) => Promise<void>
  remove: (entry: SequenceResultArchive) => Promise<void>
  backup: () => Promise<void>
  restoreBackup: (file: File) => Promise<void>
  clear: () => void
}

/** One archive task at a time, with a busy flag, a progress status and a visible error. */
function useArchiveTask() {
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function run(action: () => Promise<void>, failure?: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(failure ?? String(e)) }
    finally { lock.current = false; setBusy(false); setStatus('') }
  }
  return { error, setError, status, setStatus, busy, run }
}

/**
 * Archive list and the save / delete / backup / import / clear actions of the Free Sequence archive.
 * Motion prompts live in the prompt library panel (SequencePromptLibrary); clearing the cache empties it too.
 */
export function useArchiveActions(copy: ArchiveCopy): ArchiveActions {
  const { message, modal } = App.useApp()
  const { error, setError, status, setStatus, busy, run } = useArchiveTask()
  const [entries, setEntries] = useState<SequenceResultArchive[]>([])
  const refresh = useCallback(async () => { setEntries(await listSequenceResultEntries()) }, [])
  useEffect(() => {
    let cancelled = false
    listSequenceResultEntries().then(list => { if (!cancelled) setEntries(list) }, e => setError(String(e)))
    return () => { cancelled = true }
  }, [setError])
  const save = (capture: () => Promise<Omit<SequenceResultArchive, 'name'> | null>, name: string) => run(async () => {
    const snapshot = await capture()
    if (!snapshot) return
    await saveSequenceResult({ ...snapshot, name, createdAt: Date.now() })
    await refresh()
  })
  const remove = (entry: SequenceResultArchive) => run(async () => { await deleteSequenceResult(entry.name); await refresh() })
  const backup = () => run(async () => {
    const all = await listSequenceResultEntries()
    const blob = await exportSequenceArchive(all, done => setStatus(fillArchive(copy.exporting, { current: done, total: all.length })))
    downloadBlob(blob, 'free-sequence-archive.zip')
    message.success(fillArchive(copy.exported, { count: all.length }))
  })
  const restoreBackup = (file: File) => run(async () => {
    const contents = await readSequenceArchive(file)
    const result = await importEntries(contents.entries)
    await refresh()
    const summary = fillArchive(copy.imported, { count: result.imported, skipped: result.skipped })
    if (contents.invalid) message.warning(summary + ' ' + fillArchive(copy.invalidSkipped, { count: contents.invalid }))
    else message.success(summary)
  }, copy.importFailed)
  const clear = () => modal.confirm({
    title: copy.clearTitle, content: copy.clearBody, okText: copy.clearConfirm, cancelText: copy.cancel, okButtonProps: { danger: true },
    onOk: () => run(async () => {
      await clearSequenceResults()
      try { localStorage.removeItem(promptKey) } catch { /* Prompt history may be unavailable. */ }
      window.dispatchEvent(new Event(promptKey))
      await refresh()
      message.success(copy.cleared)
    }),
  })
  return { entries, busy, error, status, run, save, remove, backup, restoreBackup, clear }
}
