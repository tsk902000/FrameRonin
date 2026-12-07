import { useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import { Alert, Button, Checkbox, Flex, Input, InputNumber, Select, Typography } from 'antd'
import { generateAgentImage, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { batchCopy } from '../i18n/hd2dBatch'
import { batchCheckpoint, batchFilename, batchPrompt, randomBatchRows, type BatchJob, type MaxBatch, type MaxReferences } from '../lib/hd2dMaxBatch'
import { maxPoseGuide } from '../lib/maxPoseGuide'
import { loadDesign } from '../lib/randomCharacter'
import { maxCopy, normalizeMaxSheet, validMaxReference, validMaxSource } from './hd2dMax'
import MaxBatchResults from './maxViewer/MaxBatchResults'
import type { LocalResultHandoff } from '../lib/reskinLocalSources'

/** Name suffix of a batch entry saved from the viewer's fine processing. */
const FINE_SUFFIX = { en: 'fine', zh: '精细处理', ja: '詳細編集' } as const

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
  poseGuide?: boolean
  background?: string
  palette: boolean
  /** Hands a finished sheet to Quick Reskin. */
  onReskin?: (handoff: LocalResultHandoff) => void
}

export default function Hd2dMaxBatch({ references, checking, noWeapons, poseGuide = true, palette, background, onReskin }: Props) {
  const { lang, t } = useLanguage()
  const c = batchCopy[lang]
  const { provider, setProvider, connection, setConnection } = useAgentImageSession()
  const [plan, setPlan] = useState<MaxBatch>()
  const [unsaved, setUnsaved] = useState<{ base: string | undefined }>()
  const [ready, setReady] = useState(false)
  const [characters, setCharacters] = useState('')
  const [randomCount, setRandomCount] = useState(3)
  type Overrides = Pick<BatchJob, 'references' | 'source' | 'noWeapons' | 'palette'> & { target?: '1' | '2' | 'both' }
  const [overrides, setOverrides] = useState<Record<string, Overrides>>({})
  const change = (key: string, update: Partial<Overrides>) => setOverrides(previous => ({
    ...previous, [key]: { ...previous[key], ...update },
  }))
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
  const occurrences = new Map<string, number>()
  const items = rows.map(row => {
    const occurrence = occurrences.get(row.name) ?? 0
    occurrences.set(row.name, occurrence + 1)
    const key = JSON.stringify([row.name, occurrence])
    return { ...row, key, options: overrides[key] ?? {} }
  })
  const invalid = items.some(({ name, description, options }) => !name ||
    (!description && !options.source && !Object.values(options.references ?? references).some(Boolean)))
  const jobs: BatchJob[] = items.flatMap(({ name, description, options }) => {
    const targets = options.source ? [2] : options.target === 'both' ? [1, 2] : options.target ? [Number(options.target)] : versions
    return ([1, 2] as const).filter(v => targets.includes(v)).map(version => ({
      name, description, ...options, version, status: 'pending',
    }))
  })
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
      await navigator.locks.request('spritebook-max-batch', { ifAvailable: true }, async lock => {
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
        const batch: MaxBatch = saved ?? { id: crypto.randomUUID(), provider, references, noWeapons, palette, background, jobs }
        const allReferences = new Set(batch.jobs.flatMap(job => job.source ? [] : Object.values(job.references ?? batch.references)))
        for (const file of allReferences) if (!await validMaxReference(file)) throw new Error(maxCopy[lang].referenceLimit)
        for (const source of new Set(batch.jobs.flatMap(job => job.source ?? []))) {
          if (!await validMaxSource(source)) throw new Error(maxCopy[lang].error)
        }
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
            const baseRefs = job.source ? [job.source] : (['front', 'side', 'back'] as const).flatMap(view => (job.references ?? batch.references)[view] ?? [])
            const jobNoWeapons = job.noWeapons ?? batch.noWeapons
            const guide = poseGuide && baseRefs.length < 3 ? await maxPoseGuide(job.version, !jobNoWeapons).catch(() => undefined) : undefined
            const refs = guide ? [...baseRefs, guide] : baseRefs
            const normalize = (raw: File) => normalizeMaxSheet(raw, job.version === 1 ? 6 : 10, job.version === 1 ? 13 : 14, job.palette ?? batch.palette)
            const png = job.raw ? await normalize(job.raw) : await generateAgentImage(batch.provider, batchPrompt(batch, job, !!guide), connection.token.trim(), undefined, refs, async raw => {
              job.raw = new File([raw], batchFilename(job, i).replace(/\.png$/, '-raw.png'), { type: 'image/png' })
              return normalize(job.raw)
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

  /** Saves an edited sheet from the result viewer into the persisted plan. */
  async function replaceFile(jobIndex: number, file: File) {
    if (!plan || active.current) throw new Error(c.busy)
    const next: MaxBatch = { ...plan, revision: crypto.randomUUID(), jobs: plan.jobs.map((job, i) => i === jobIndex ? { ...job, file } : job) }
    try { await batchCheckpoint(next) } catch { throw new Error(c.storage) }
    setPlan(next)
  }

  /** Keeps a fine-processed sheet as a new finished entry after the job it came from; that job is untouched. */
  async function addResult(jobIndex: number, file: File) {
    const source = plan?.jobs[jobIndex]
    if (!plan || !source || active.current) throw new Error(c.busy)
    const entry: BatchJob = { ...source, name: `${source.name} · ${FINE_SUFFIX[lang]}`, status: 'done', raw: undefined, detail: undefined }
    const named = { ...entry, file: new File([file], batchFilename(entry, plan.jobs.length), { type: 'image/png' }) }
    const next: MaxBatch = { ...plan, revision: crypto.randomUUID(), jobs: [...plan.jobs, named] }
    try { await batchCheckpoint(next) } catch { throw new Error(c.storage) }
    setPlan(next)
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
        <Flex gap={8} align="center" wrap="wrap">
          <label>{c.randomCount} <InputNumber aria-label={c.randomCount} min={1} max={20} precision={0} value={randomCount} disabled={busy}
            onChange={value => setRandomCount(Math.max(1, Math.min(20, value ?? 1)))} /></label>
          <Button disabled={busy} onClick={() => setCharacters(current => randomBatchRows(current, randomCount, c.randomName, loadDesign(), lang))}>{c.addRandom}</Button>
          <Typography.Text type="secondary">{c.randomHint}</Typography.Text>
        </Flex>
        {items.filter(item => item.name).map(({ key, name, options }) => <details key={key}>
          <summary>{name} · {c.overrides}</summary>
          <Flex vertical gap={6} align="start">
            <label>{c.versions} <select aria-label={`${name} · ${c.versions}`} disabled={busy || !!options.source} value={options.source ? '2' : options.target ?? ''}
              onChange={e => change(key, { target: (e.target.value || undefined) as Overrides['target'] })}>
              <option value="">{c.inherit}</option><option value="1">Max+1</option><option value="2">Max+2</option><option value="both">Max+1 + Max+2</option>
            </select></label>
            <Checkbox disabled={busy} checked={options.noWeapons ?? noWeapons} onChange={e => change(key, { noWeapons: e.target.checked })}>{maxCopy[lang].noWeapons}</Checkbox>
            <Checkbox disabled={busy} checked={options.palette ?? palette} onChange={e => change(key, { palette: e.target.checked })}>{maxCopy[lang].palette}</Checkbox>
            <label>{maxCopy[lang].import} <input type="file" disabled={busy} accept="image/png" onChange={e => change(key, { source: e.target.files?.[0] })} /></label>
            <Checkbox disabled={busy || !!options.source} checked={!!options.references} onChange={e => change(key, { references: e.target.checked ? {} : undefined })}>{c.ownRefs}</Checkbox>
            {!!options.references && !options.source && (['front', 'side', 'back'] as const).map(view => <label key={view}>{c[view]} <input disabled={busy} type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => { const next = { ...options.references }; if (e.target.files?.[0]) next[view] = e.target.files[0]; else delete next[view]; change(key, { references: next }) }} /></label>)}
          </Flex>
        </details>)}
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
        {job.raw && <Button type="link" onClick={() => download(job.raw!, job.raw!.name)}>{job.raw.name}</Button>}
        {job.file && <Button type="link" onClick={() => download(job.file!, job.file!.name)}>{job.file.name}</Button>}
        {['running', 'uncertain', 'failed'].includes(job.status) && !busy && <Button disabled={!canRun} onClick={() => void execute('run', i)}>{c.retry}</Button>}
      </li>)}</ol>}
      {plan && <MaxBatchResults jobs={plan.jobs} busy={busy} background={plan.background} onReplace={replaceFile} onAddResult={addResult} onReskin={onReskin} />}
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
