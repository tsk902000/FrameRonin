import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, InputNumber, Select } from 'antd'
import { generateAgentImage, type ImageAgent } from '../api'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import SpinDirectionPicker from './SpinDirectionPicker'
import NpcDirectionalRegister from './npcLibrary/NpcDirectionalRegister'
import { actionPackSources } from '../lib/npcDirectionalSources'
import { ACTION_PROMPT_LIMIT, actionPrompt, actions, defaultActionPrompt, directions, outputDirections, packArchive, packCheckpoint, readJob, requestedCellSide, splitTurnaround, type Action, type Direction, type Pack, type SpinSelection } from '../lib/actionPack'

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Preview({ file }: {file: File}) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const next = URL.createObjectURL(file)
    if (image.current) image.current.src = next
    return () => URL.revokeObjectURL(next)
  }, [file])
  return <img ref={image} width={64} height={64} alt={file.name} style={{objectFit:'contain',imageRendering:'pixelated'}} />
}

export default function ActionPackStudio({onBack}: {onBack: () => void}) {
  const {lang, t} = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const {provider, setProvider, connection, setConnection} = useAgentImageSession()
  const {openGenerator} = useAgentImageGenerator()
  const [spin, setSpin] = useState<SpinSelection>()
  const [sheet, setSheet] = useState<File>()
  const [independent, setIndependent] = useState(false)
  const [selected, setSelected] = useState<Action[]>([...actions])
  const [exportAction, setExportAction] = useState<Action | 'all'>('all')
  const [exportDirection, setExportDirection] = useState<Direction | 'all'>('all')
  const [delay, setDelay] = useState(100)
  const [pack, setPack] = useState<Pack>()
  const [draftPrompts, setDraftPrompts] = useState<Partial<Record<Action, string>>>({})
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const active = useRef(false)
  const stop = useRef(false)
  const lastSaved = useRef<string | undefined>(undefined)
  const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname)
  const actionNames = {walk:l('Walk','行走','歩行'),run:l('Run','奔跑','走行'),idle:l('Idle','待机','待機'),attack:l('Attack','攻击','攻撃')}
  const compassKeys: Record<Direction, string> = {front:'hd2dSouth', back:'hd2dNorth', left:'hd2dWest', right:'hd2dEast', frontLeft:'hd2dSouthwest', backLeft:'hd2dNorthwest', frontRight:'hd2dSoutheast', backRight:'hd2dNortheast'}
  const directionName = (direction: Direction) => lang === 'en' ? direction : t(compassKeys[direction])
  const statusNames = {pending:l('pending','待处理','未実行'),running:l('running','已提交','実行中'),failed:l('failed','失败','失敗'),done:l('done','已完成','完了')}
  useEffect(() => {
    let mounted = true
    packCheckpoint().then(value => {
      if (mounted) { setPack(value); lastSaved.current = value?.revision; setReady(true) }
    }).catch(e => { if (mounted) setError(String(e)) })
    return () => { mounted = false; stop.current = true }
  }, [])

  async function work(fn: () => Promise<unknown>, readOnly = false) {
    if (!ready || active.current) return
    active.current = true
    stop.current = false
    setBusy(true)
    setError('')
    try {
      if (readOnly) { await fn(); return }
      await navigator.locks.request('spritebook-action-pack', {ifAvailable:true}, async lock => {
        if (!lock) throw new Error(l('Another tab is using this pack.','其他标签页正在使用此动作包。','別のタブが使用中です。'))
        const latest = await packCheckpoint()
        if (latest?.revision !== lastSaved.current) {
          if (!unsaved) {lastSaved.current = latest?.revision; setPack(latest)}
          throw new Error(l('The saved pack changed in another tab.','其他标签页已更新动作包。','別のタブで更新されました。'))
        }
        await fn()
      })
    } catch (e) {setError(e instanceof Error ? e.message : String(e))}
    finally {active.current = false; setBusy(false)}
  }

  async function save(value: Pack): Promise<Pack> {
    const next = {...value, revision:crypto.randomUUID(), jobs:value.jobs.map(j => ({...j}))}
    setPack(next)
    try {await packCheckpoint(next); lastSaved.current = next.revision; setUnsaved(false); return next}
    catch (e) {setUnsaved(true); throw e}
  }

  async function prepare() {
    if ((!sheet && !spin) || !selected.length) return
    const refs = spin?.refs ?? await splitTurnaround(sheet!, independent)
    const jobs: Pack['jobs'] = selected.flatMap(action => directions.filter(d => refs[d]).map(direction => ({action,direction,status:'pending'})))
    const prompts = Object.fromEntries(selected.map(action => [action, (draftPrompts[action] ?? defaultActionPrompt(action)).slice(0, ACTION_PROMPT_LIMIT)]))
    await save({id:crypto.randomUUID(), revision:'', provider, delay, refs, jobs, spin:spin?.metadata, prompts})
    setDraftPrompts({})
  }

  /** Persist edited prompts first, so a run always sends the text shown in the prompt fields. */
  async function savePrompts(): Promise<Pack | undefined> {
    if (!pack || !Object.keys(draftPrompts).length) return pack
    const saved = await save({...pack, prompts: {...pack.prompts, ...draftPrompts}})
    setDraftPrompts({})
    return saved
  }

  async function run(index?: number) {
    if (!pack || unsaved || !local || !connection.token.trim()) return
    const base = await savePrompts()
    if (!base) return
    const next = {...base, jobs:base.jobs.map(j => ({...j}))}
    for (const [i, job] of next.jobs.entries()) {
      if (stop.current) break
      if (index === undefined ? job.status !== 'pending' : i !== index || job.status === 'done') continue
      const reference = next.refs[job.direction]!
      const size = await createImageBitmap(reference)
      const side = requestedCellSide(size.width, job.action)
      size.close()
      const rows = job.action === 'attack' ? 4 : 6
      const prompt = [
        'Animate the referenced character facing ' + job.direction + ' throughout a ' + job.action + ' action.',
        'Return one transparent PNG atlas, exactly 6 columns by ' + rows + ' rows, equal square cells of ' + side + ' pixels.',
        'Use all ' + (rows * 6) + ' frames in row-major chronological order. Show distinct natural motion phases, consistent scale, feet anchor and facing. No text, grid lines or shadows.',
        actionPrompt(next.prompts, job.action)
      ].join(' ')
      job.status = 'running'
      job.detail = undefined
      await save(next)
      try {
        const result = await generateAgentImage(next.provider, prompt, connection.token.trim(), undefined, reference)
        const file = new File([result],job.action + '-' + job.direction + '.png',{type:'image/png'})
        job.rejectedSheet = file
        const frames = await readJob(file, job.action)
        job.frameSide = frames[0].canvas.width
        job.rejectedSheet = undefined
        job.sheet = file
        job.status = 'done'
      } catch (e) {job.status = 'failed'; job.detail = e instanceof Error ? e.message : String(e)}
      await save(next)
      if (job.status === 'failed') break
    }
  }

  async function download() {
    if (!pack) return
    const subset = exportAction === 'all' ? pack : {...pack, jobs: pack.jobs.filter(job => job.action === exportAction)}
    downloadFile(await packArchive(subset, exportDirection === 'all' ? undefined : exportDirection), 'action-pack.zip')
  }
  const canRun = ready && !busy && !unsaved && local && !!connection.token.trim()
  const promptActions = pack ? actions.filter(a => pack.jobs.some(j => j.action === a)) : selected
  const promptFields = promptActions.map(a => <label key={a} style={{display:'block',width:'100%'}}>{l('Action prompt','动作提示词','アクションプロンプト')} · {actionNames[a]}
    <Input.TextArea aria-label={l('Action prompt','动作提示词','アクションプロンプト') + ' · ' + actionNames[a]} disabled={busy} maxLength={ACTION_PROMPT_LIMIT} autoSize={{minRows:1,maxRows:4}}
      value={draftPrompts[a] ?? (pack ? actionPrompt(pack.prompts, a) : defaultActionPrompt(a))}
      onChange={e => setDraftPrompts(current => ({...current, [a]: e.target.value}))}/></label>)
  return <Card><Flex vertical gap={12} align="start">
    <Button disabled={busy} onClick={onBack}>{l('Back','返回','戻る')}</Button>
    <h2>{l('Eight-direction action pack','八方向角色动作包','8方向アクションパック')}</h2>
    {!pack && <>
      <p>{l('Import a 3×3 compass sheet. North faces away, south faces forward. The center cell is ignored.','导入 3×3 方位图。上排朝后，下排朝前，中心格忽略。','3×3の方位シートを読み込みます。上は背面、下は正面、中央は未使用です。')}</p>
      <label>{l('Turnaround PNG','方向图 PNG','方位シート PNG')} <input type="file" accept="image/png" disabled={busy} onChange={e => { setSheet(e.target.files?.[0]); setSpin(undefined) }}/></label>
      <Button disabled={busy} onClick={() => openGenerator({initialPrompt:'Create a transparent 3 by 3 pixel art character turnaround compass grid: backLeft, back, backRight / left, empty, right / frontLeft, front, frontRight. Equal square cells; no labels. Character: ',onUseImage:file => {setSheet(file);setSpin(undefined);return true}})}>{l('Generate turnaround','生成方向图','方位シートを生成')}</Button>
      <SpinDirectionPicker disabled={busy} directionName={directionName} onSelect={selection => { setSpin(selection); if (selection) setSheet(undefined) }} />
      {sheet && <Preview file={sheet}/>}
      <Flex gap={12} wrap>{actions.map(a => <label key={a}><input type="checkbox" checked={selected.includes(a)} disabled={busy}
        onChange={e => setSelected(e.target.checked ? [...selected,a] : selected.filter(v => v !== a))}/>{actionNames[a]}</label>)}</Flex>
      <label><input type="checkbox" checked={spin ? true : independent} disabled={busy || !!spin} onChange={e => setIndependent(e.target.checked)}/>{l('Generate all eight directions independently (default mirrors the three right views)','八向独立生成（默认逐帧镜像补齐右侧三向）','8方向を個別生成（既定では右側3方向を反転）')}</label>
      <label>{l('Frame duration (ms)','帧时长（毫秒）','フレーム時間（ms）')} <InputNumber min={10} max={2000} step={10} value={delay} onChange={v => setDelay(Math.max(10,Math.min(2000,Math.round((v ?? 100)/10)*10)))}/></label>
      {promptFields}
    </>}
    <label>{t('agentImageProvider')} <Select<ImageAgent> aria-label={t('agentImageProvider')} disabled={!!pack || busy} value={pack?.provider ?? provider} onChange={setProvider}
      options={['codex','claude','antigravity'].map(value => ({value,label:value}))}/></label>
    {!pack && <Button type="primary" disabled={!ready || busy || (!sheet && !spin) || !selected.length} onClick={() => void work(prepare)}>{l('Prepare jobs','准备任务','ジョブを準備')} ({selected.length*(spin ? Object.keys(spin.refs).length : independent?8:5)})</Button>}
    {pack && <>
      <Flex wrap gap={8}>{directions.map(d => pack.refs[d] && <figure key={d} style={{margin:0}}><Preview file={pack.refs[d]!}/><figcaption>{directionName(d)}</figcaption></figure>)}</Flex>
      <label>{t('agentImageToken')}<Input.Password autoComplete="off" disabled={busy} value={connection.token} onChange={e => setConnection({token:e.target.value,agents:null})}/></label>
      <Flex gap={8} wrap>
        <Button type="primary" disabled={!canRun || !pack.jobs.some(j => j.status === 'pending')} onClick={() => void work(() => run())}>{l('Run pending jobs','运行待处理任务','未実行ジョブを開始')}</Button>
        {busy && <Button onClick={() => {stop.current=true}}>{l('Stop after current job','当前任务完成后暂停','現在のジョブの後に停止')}</Button>}
        <Select aria-label={l('Export action','导出动作','出力アクション')} value={exportAction} disabled={busy} onChange={setExportAction} options={[{value:'all',label:l('All actions','全部动作','全アクション')},...actions.filter(a => pack.jobs.some(j => j.action === a)).map(a => ({value:a,label:actionNames[a]}))]}/>
        <Select aria-label={l('Export direction','导出方向','出力方向')} value={exportDirection} disabled={busy} onChange={setExportDirection} options={[{value:'all',label:l('All directions','全部方向','全方向')},...directions.map(d => ({value:d,label:directionName(d)}))]}/>
        <Button disabled={busy || !pack.jobs.some(j => j.sheet && (exportAction === 'all' || exportAction === j.action) && (exportDirection === 'all' || outputDirections(pack, j.direction).includes(exportDirection)))} onClick={() => void work(download, true)}>{l('Export completed animations (ZIP)','导出已完成动画（ZIP）','完了したアニメを出力（ZIP）')}</Button>
        {unsaved && <Button disabled={busy} onClick={() => void work(() => save(pack))}>{l('Retry saving','重新保存','保存を再試行')}</Button>}
      </Flex>
      <details style={{width:'100%'}}><summary>{l('Action prompts','动作提示词','アクションプロンプト')}</summary>
        <Flex vertical gap={8} align="start">{promptFields}
          <Button disabled={busy || unsaved || !Object.keys(draftPrompts).length} onClick={() => void work(savePrompts)}>{l('Save prompts','保存提示词','プロンプトを保存')}</Button>
        </Flex>
      </details>
      <ol>{pack.jobs.map((j,i) => <li key={j.action+j.direction}>{actionNames[j.action]} · {directionName(j.direction)} · {j.status === 'running' && !busy ? l('interrupted — check before retry','中断，请核对后重试','中断。確認後に再実行') : statusNames[j.status]}
        {j.frameSide && <span> · {j.frameSide}×{j.frameSide} px</span>}
        {j.rejectedSheet && <Button onClick={() => downloadFile(j.rejectedSheet!, j.rejectedSheet!.name)}>{l('Download rejected sheet','下载未通过检查的图集','検査に失敗したシートを保存')}</Button>}
        {j.detail && <span> · {j.detail}</span>}
        {j.status !== 'done' && <Button size="small" disabled={!canRun} onClick={() => void work(() => run(i))}>{j.status === 'pending' ? l('Run job','运行此项','開始') : l('Retry job','重新提交','再実行')}</Button>}
      </li>)}</ol>
      {pack.jobs.some(j => j.status === 'done' && j.sheet) && <NpcDirectionalRegister animated pack="action-pack" disabled={busy}
        mirrorCopies={pack.jobs.some(j => j.status === 'done' && j.sheet && outputDirections(pack, j.direction).length > 1)}
        defaultName={l('Action pack NPC','动作包 NPC','アクションパック NPC')} sources={() => actionPackSources(pack)}/>}
      <Button disabled={busy || unsaved} onClick={() => {if (window.confirm(l('Replace the saved pack? Export completed animations first.','替换已保存的动作包？请先导出已完成的动画。','保存済みパックを消去しますか？先に完了分を出力してください。'))) void work(async () => {await packCheckpoint(null);lastSaved.current=undefined;setPack(undefined);setExportAction('all');setExportDirection('all')})}}>{l('New pack','新建动作包','新規パック')}</Button>
    </>}
    {error && <Alert type="error" title={error}/>}
  </Flex></Card>
}
