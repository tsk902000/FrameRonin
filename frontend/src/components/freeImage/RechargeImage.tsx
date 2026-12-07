import { useRef, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useAgentImageSession } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { buildGenerationPrompt, checkCapacity, type ImageProject } from '../../lib/freeImageCanvas'
import { returnToCanvas } from './canvasSink'

const lines = {domestic: 'grsai.dakka.com.cn', global: 'grsaiapi.com'}
const labels = {
  en: ['Free Image with recharge credits', 'GrsAI recharge key', 'Local connection token', 'Provider destination', 'Image model', 'I authorize one paid image at the provider’s current price, without a spending cap.', 'Submit one paid image', 'Check existing task', 'GrsAI task ID', 'View current model prices', 'Choose 1K, 2K or 4K and a supported aspect ratio in the canvas.', 'Saved to the canvas.', 'Open provider image', 'Submission outcome unknown. Check the provider’s history before trying again.', 'Pending. Save this ID and check the same task.', 'The provider reported a failed task.', 'Run the local app to use the recharge route.'],
  zh: ['代充自由生图', 'GrsAI 代充 Key', '本地连接令牌', '服务地址', '图片模型', '授权按服务商当前价格生成一张付费图片，无金额上限。', '提交一张付费图片', '查询已有任务', 'GrsAI 任务 ID', '查看当前模型价格', '请选择 1K、2K 或 4K，以及支持的画面比例。', '已保存至画布。', '打开服务商图片', '提交结果未知，请先检查服务商任务记录。', '等待中。请保存 ID 并查询原任务。', '服务商报告任务失败。', '请在本地应用使用代充线路。'],
  ja: ['チャージで画像生成', 'GrsAI チャージキー', 'ローカル接続トークン', '送信先', '画像モデル', '上限を設定せず、現在のプロバイダー料金で1枚の有料生成を承認します。', '有料画像を1枚送信', '既存のタスクを確認', 'GrsAI タスク ID', '現在のモデル料金を確認', 'キャンバスで1K、2K、4Kと対応する縦横比を選択してください。', 'キャンバスに保存しました。', 'プロバイダー画像を開く', '送信結果が不明です。再試行前にプロバイダーの履歴を確認してください。', '保留中です。ID を保存して同じタスクを確認してください。', 'プロバイダーが失敗を返しました。', 'ローカルアプリでチャージ経路を使用してください。'],
}

export default function RechargeImage({project}: {project: ImageProject}) {
  const {lang} = useLanguage()
  const t = labels[lang]
  const {connection, recharge} = useAgentImageSession()
  const [token, setToken] = useState(connection.token)
  const [key, setKey] = useState(recharge.apiKey)
  const [route, setRoute] = useState<keyof typeof lines>(recharge.route)
  const [model, setModel] = useState<string>(recharge.model)
  const [approved, setApproved] = useState(false)
  const [id, setId] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const source = useRef<{id: string; prompt: string; parent: string | null} | undefined>(undefined)
  const ready = !busy && !!key.trim() && !!token.trim() && key.trim() !== token.trim()
  const native = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const supported = project.resolution !== '1.5K' && ['', '1:1','16:9','9:16','4:3','3:4','3:2','2:3','21:9'].includes(project.aspect)
  function resetAccount() { setId(''); setApproved(false); setMessage(''); setLink(''); source.current = undefined }
  async function run(generate: boolean) {
    if (!ready || active.current || (generate && (!approved || !supported))) return
    active.current = true
    setBusy(true)
    setMessage('')
    setLink('')
    let submitted = false
    try {
      const prepared = buildGenerationPrompt(project)
      const meta = generate ? {prompt: prepared.prompt, parent: project.content ?? project.styles[0] ?? null}
        : source.current?.id === id ? source.current : {prompt: '', parent: null}
      const body = generate ? {route, model, requestId: crypto.randomUUID(), prompt: prepared.prompt, images: prepared.references.map(i => i.data),
        aspectRatio: project.aspect || 'auto', imageSize: project.resolution || '1K', authorizedOnePaidImage: true} : {route}
      if (generate) {
        checkCapacity(project.cards, 1)
        setApproved(false)
        setId('')
      }
      submitted = generate
      const response = await fetch('/api/studio/recharge-image' + (generate ? '' : '/' + encodeURIComponent(id)), {
        method: 'POST', redirect: 'error', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', 'X-GrsAI-Key': key.trim(), 'X-SpriteBook-Image-Agent-Token': token.trim()},
        body: JSON.stringify(body),
      })
      const result = await response.json()
      if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : 'HTTP ' + response.status)
      if (result.id) { setId(result.id); source.current = {id: result.id, ...meta} }
      if (result.status === 'pending') setMessage(t[14])
      else if (result.status === 'failed') setMessage(t[15])
      else if (result.providerLink) setLink(result.providerLink)
      else if (result.image) {
        const blob = await (await fetch(result.image)).blob()
        const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
        const identity = JSON.stringify(['grsai', route, key.trim(), result.id || body.requestId])
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
        const cardId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
        await returnToCanvas(new File([blob], 'recharge-' + (result.id || model) + '.' + ext, {type: blob.type}), {...meta, cardId})
        setMessage(t[11])
      } else throw Error(t[13])
    } catch (cause) {
      setMessage(submitted && (cause instanceof TypeError || cause instanceof SyntaxError) ? t[13] : String(cause))
    } finally { active.current = false; setBusy(false) }
  }
  return <details><summary>{t[0]}</summary>{native ? <Flex vertical gap={8}>
    <label>{t[1]} <input type="password" autoComplete="off" value={key} disabled={busy} onChange={e => { resetAccount(); setKey(e.target.value) }} /></label>
    <label>{t[2]} <input type="password" autoComplete="off" value={token} disabled={busy} onChange={e => {resetAccount(); setToken(e.target.value)}} /></label>
    <label>{t[3]} <select value={route} disabled={busy} onChange={e => {resetAccount(); setRoute(e.target.value as keyof typeof lines)}}>
      {Object.entries(lines).map(([region, host]) => <option key={region} value={region}>{host}</option>)}
    </select></label>
    <label>{t[4]} <select value={model} disabled={busy} onChange={e => {setApproved(false); setModel(e.target.value)}}>
      {['nano-banana-2.1', 'nano-banana-2', 'nano-banana-pro'].map(name => <option key={name}>{name}</option>)}
    </select></label>
    <a href="https://grsai.ai/models" rel="noreferrer" target="_blank">{t[9]}</a>
    {!supported && <span>{t[10]}</span>}
    <label><input type="checkbox" checked={approved} disabled={busy} onChange={e => setApproved(e.target.checked)} /> {t[5]}</label>
    <Button disabled={!ready || !approved || !supported || !project.prompt.trim()} onClick={() => void run(true)}>{t[6]}</Button>
    <label>{t[8]} <input value={id} disabled={busy} onChange={e => {setId(e.target.value); setMessage(''); setLink('')}} /></label>
    <Button disabled={!ready || !/^[A-Za-z0-9_-]{1,128}$/.test(id)} onClick={() => void run(false)}>{t[7]}</Button>
    {message && <Alert role="status" title={message} />}
    {link && <a href={link} rel="noreferrer" target="_blank">{t[12]}</a>}
  </Flex> : <p>{t[16]}</p>}</details>
}
