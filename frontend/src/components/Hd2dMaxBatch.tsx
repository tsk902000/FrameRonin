import { useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import { Alert, Button, Checkbox, Flex, Input, Select, Typography } from 'antd'
import { generateAgentImage, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { batchCopy } from '../i18n/hd2dBatch'
import { batchCheckpoint, batchFilename, batchPrompt, type BatchJob, type MaxBatch, type MaxReferences } from '../lib/hd2dMaxBatch'
import { maxCopy, normalizeMaxSheet, validMaxReference } from './hd2dMax'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface Props {
  references: MaxReferences
  checking: boolean
  noWeapons: boolean
  palette: boolean
}

export default function Hd2dMaxBatch({ references, checking, noWeapons, palette }: Props) {
  const { lang, t } = useLanguage()
  const c = batchCopy[lang]
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [plan, setPlan] = useState<MaxBatch>()
  const [unsaved, setUnsaved] = useState<{ base: string | undefined }>()
  const [ready, setReady] = useState(false)
  const [characters, setCharacters] = useState('')
  const [versions, setVersions] = useState<number[]>([1])
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef(false)
  const active = useRef(false)
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

  useEffect(() => {
    let mounted = true
    batchCheckpoint().then(saved => {
      if (mounted) { setPlan(saved); setReady(true) }
    }).catch(e => { if (mounted) setError(String(e)) })
    return () => { mounted = false; stop.current = true }
  }, [])

  const rows = characters.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(line => {
    const split = line.indexOf('|')
    return { name: split < 0 ? '' : line.slice(0, split).trim(), description: line.slice(split + 1).trim() }
  })
  const invalid = rows.some(row => !row.name || !row.description)
  const jobs: BatchJob[] = rows.flatMap(row => ([1, 2] as const).filter(v => versions.includes(v)).map(version => ({ ...row, version, status: 'pending' })))
  const completed = plan?.jobs.flatMap(j => j.file ? [j.file] : []) ?? []
  const canRun = ready && local && !!connection.token.trim() && !busy && !unsaved

  async function execute(mode: 'run' | 'clear' | 'save' | 'discard', retry?: number) {
    if (active.current || !ready || (unsaved && (mode === 'run' || mode === 'clear'))) return
    active.current = true
    stop.current = false
    setStopping(false)
    setBusy(true)
    setError('')
    try {
      await navigator.locks.request('frameronin-max-batch', { ifAvailable: true }, async lock => {
        if (!lock) throw new Error(c.busy)
        const saved = await batchCheckpoint()
        const base = saved && (saved.revision ?? saved.id)
        if (mode === 'discard') {
          setPlan(saved)
          setUnsaved(undefined)
          return
        }
        if (mode === 'save' && unsaved && plan) {
          if (base !== unsaved.base) throw new Error(c.other)
          try { await batchCheckpoint(plan) } catch { throw new Error(c.storage) }
          setUnsaved(undefined)
          return
        }
        if (saved?.revision !== plan?.revision || saved?.id !== plan?.id || saved?.jobs.map(j => j.status).join() !== plan?.jobs.map(j => j.status).join()) {
          setPlan(saved)
          throw new Error(c.other)
        }
        if (mode === 'clear') {
          await batchCheckpoint(null)
          setPlan(undefined)
          return
        }
        if (!canRun || (!saved && (invalid || !jobs.length || checking))) return
        const batch: MaxBatch = saved ?? { id: crypto.randomUUID(), provider, references, noWeapons, palette, jobs }
        const refs = (['front', 'side', 'back'] as const).flatMap(view => batch.references[view] ?? [])
        if (!(await Promise.all(refs.map(validMaxReference))).every(Boolean)) throw new Error(maxCopy[lang].referenceLimit)
        let lastSaved = base
        async function checkpoint() {
          batch.revision = crypto.randomUUID()
          setPlan({ ...batch, jobs: batch.jobs.map(j => ({ ...j })) })
          try {
            await batchCheckpoint(batch)
            lastSaved = batch.revision
          } catch {
            setUnsaved({ base: lastSaved })
            throw new Error(c.storage)
          }
        }
        await checkpoint()
        for (const [i, job] of batch.jobs.entries()) {
          if (stop.current) break
          if (retry === undefined ? job.status !== 'pending' : retry !== i || !['running', 'uncertain', 'failed'].includes(job.status)) continue
          const previous = { ...job }
          job.status = 'running'
          job.detail = undefined
          try { await checkpoint() } catch (e) {
            // This request never started; retrying the checkpoint must preserve its previous status.
            Object.assign(job, previous)
            setPlan({ ...batch, jobs: batch.jobs.map(j => ({ ...j })) })
            throw e
          }
          try {
            const png = await generateAgentImage(batch.provider, batchPrompt(batch, job), connection.token.trim(), undefined, refs, async raw => {
              const cols = job.version === 1 ? 6 : 10
              return normalizeMaxSheet(new File([raw], 'raw.png', { type: 'image/png' }), cols, job.version === 1 ? 13 : 14, batch.palette)
            })
            job.file = new File([png], batchFilename(job, i), { type: 'image/png' })
            job.status = 'done'
          } catch (e) {
            job.status = e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError') ? 'uncertain' : 'failed'
            job.detail = e instanceof Error ? e.message : String(e)
          }
          await checkpoint()
          if (job.status !== 'done') break
        }
      })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { active.current = false; setBusy(false); setStopping(false) }
  }

  async function zip() {
    try {
      const archive = new JSZip()
      for (const file of completed) archive.file(file.name, file)
      download(await archive.generateAsync({ type: 'blob' }), 'max-batch.zip')
    } catch (e) { setError(String(e)) }
  }

  return <details style={{ marginBlock: 16 }}>
    <summary>{c.title}</summary>
    <Flex vertical gap={8} align="start" style={{ marginTop: 12 }}>
      {!plan && <>
        <label>{c.characters}<Input.TextArea rows={3} value={characters} onChange={e => setCharacters(e.target.value)} disabled={busy} /></label>
        <Typography.Text type="secondary">{c.hint}</Typography.Text>
        {invalid && <Alert type="warning" title={c.invalid} />}
        <Checkbox.Group aria-label={c.versions} options={[{ label: 'Max+1', value: 1 }, { label: 'Max+2', value: 2 }]} value={versions} onChange={setVersions} disabled={busy} />
      </>}
      <label>{t('agentImageProvider')} <Select<ImageAgent> aria-label={t('agentImageProvider')} value={plan?.provider ?? provider} onChange={setProvider} disabled={!!plan || busy}
        options={[{ value: 'codex', label: 'Codex' }, { value: 'antigravity', label: 'Antigravity' }, { value: 'claude', label: 'Claude' }]} /></label>
      <label>{t('agentImageToken')}<Input.Password autoComplete="off" disabled={busy} value={connection.token}
        onChange={e => setConnection({ token: e.target.value, agents: null })} /></label>
      {!local && <Alert type="info" title={c.local} />}
      <Typography.Text>{c.jobs} · {plan?.jobs.length ?? jobs.length}</Typography.Text>
      {plan && <ol>{plan.jobs.map((job, i) => <li key={i}>
        {job.name} · Max+{job.version} · {c[job.status === 'running' && !busy ? 'uncertain' : job.status]}
        {job.detail && <div>{job.detail}</div>}
        {job.file && <Button type="link" onClick={() => download(job.file!, job.file!.name)}>{job.file.name}</Button>}
        {['running', 'uncertain', 'failed'].includes(job.status) && !busy && <Button disabled={!canRun} onClick={() => void execute('run', i)}>{c.retry}</Button>}
      </li>)}</ol>}
      {busy ? <Button disabled={stopping} onClick={() => { stop.current = true; setStopping(true) }}>{stopping ? c.waiting : c.stop}</Button>
        : <Button disabled={!canRun || (plan ? !plan.jobs.some(j => j.status === 'pending') : checking || invalid || !jobs.length)} onClick={() => void execute('run')}>{plan ? c.resume : c.run}</Button>}
      {!!completed.length && <Button onClick={() => void zip()}>{c.zip}</Button>}
      {unsaved && <>
        <Button disabled={busy} onClick={() => void execute('save')}>{c.save}</Button>
        <Button disabled={busy} onClick={() => { if (window.confirm(c.discardConfirm)) void execute('discard') }}>{c.discard}</Button>
      </>}
      {plan && !busy && !unsaved && <Button onClick={() => { if (window.confirm(c.confirm)) void execute('clear') }}>{c.newBatch}</Button>}
      {error && <Alert type="error" title={error} />}
    </Flex>
  </details>
}
