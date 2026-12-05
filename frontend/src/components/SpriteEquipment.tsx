import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input } from 'antd'
import { generateAgentImage, getImageAgents, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { applyChromaKeyContiguousFromTopLeft } from './ParamsStep/utils'

interface Props {
  onBack: () => void
  onContinue: (mode: 'turnaround' | 'freeSequence', file: File) => void
}

const presets = [
  ['Star lantern', '星灯', '星のランタン', 'a tiny brass lantern containing a glowing star'],
  ['Crystal staff', '水晶法杖', '水晶の杖', 'a curled wooden staff topped with a violet crystal'],
  ['Moon parasol', '月纹纸伞', '月柄の傘', 'a folded indigo parasol with a silver crescent motif'],
]
const backgrounds = [
  ['#ffffff', 'White', '白色', '白'],
  ['#00ff00', 'Green', '绿色', '緑'],
  ['#ff00ff', 'Magenta', '品红', 'マゼンタ'],
]

function Preview({ file, label }: {file: File; label: string}) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={ref} alt={label} width={112} height={112} style={{objectFit:'contain',imageRendering:'pixelated'}}/>
}

export default function SpriteEquipment({onBack, onContinue}: Props) {
  const {lang, t} = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const {provider, setProvider, connection, setConnection} = useAgentImageSession()
  const [character, setCharacter] = useState<File>()
  const [item, setItem] = useState<File>()
  const [description, setDescription] = useState('')
  const [preset, setPreset] = useState('')
  const [background, setBackground] = useState('#ffffff')
  const [matte, setMatte] = useState(false)
  const [count, setCount] = useState(1)
  const [results, setResults] = useState<File[]>([])
  const [selected, setSelected] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  const controller = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => controller.current?.abort(), [])
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  const connected = connection.agents?.[provider]
  const hasItem = Boolean(item || preset || description.trim())

  async function work(action: (signal: AbortSignal) => Promise<void>) {
    if (lock.current) return
    lock.current = true
    controller.current = new AbortController()
    setBusy(true)
    setError('')
    try { await action(controller.current.signal) }
    catch (e) { if (!controller.current.signal.aborted) setError(e instanceof Error ? e.message : String(e)) }
    finally { lock.current = false; setBusy(false); setProgress('') }
  }

  async function generate(signal: AbortSignal) {
    if (!character || !hasItem || !connected) return
    const refs = item ? [character, item] : [character]
    for (const file of refs) {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
        throw new Error(l('Choose a PNG, JPEG or WebP under 20 MB.', '请选择 20 MB 以内的 PNG、JPEG 或 WebP。','20 MB 以下の PNG、JPEG、WebP を選んでください。'))
      }
      const bitmap = await createImageBitmap(file)
      bitmap.close()
    }
    for (let i = 1; i <= count; i++) {
      signal.throwIfAborted()
      setProgress(i + ' / ' + count)
      const prompt = [
        'Edit the single character sprite in reference 1 to visibly hold the requested game prop.',
        'Preserve the original pose, facing, pixel art style, scale, outfit and identity. Show the entire sprite and prop in one frame.',
        item && 'Reference 2 shows the requested prop.',
        preset, description.trim(),
        'Use one flat solid ' + background + ' background, edge to edge, without lettering, shadows or a grid.',
        'Variation ' + i + ' of ' + count + ': make a distinct subtle adjustment to the grip or placement.',
      ].filter(Boolean).join('\n')
      const raw = await generateAgentImage(provider, prompt, connection.token.trim(), signal, refs)
      let output = raw
      if (matte) {
        const url = URL.createObjectURL(raw)
        const rgb = Number.parseInt(background.slice(1), 16)
        try { output = (await applyChromaKeyContiguousFromTopLeft(url, rgb >> 16, (rgb >> 8) & 255, rgb & 255, 32, 0)).blob }
        finally { URL.revokeObjectURL(url) }
      }
      signal.throwIfAborted()
      const file = new File([output], character.name.replace(/\.[^.]+$/, '') + '-equipped-' + (results.length + i) + '.png', {type:'image/png'})
      setResults(prev => [...prev, file])
      setSelected(file)
    }
  }

  function download(file: File) {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <Card><Flex vertical align="start" gap={14}>
    <Button onClick={onBack} disabled={busy}>{l('Back','返回','戻る')}</Button>
    <h2>{t('spriteEquipmentTitle')}</h2>
    <label>{l('Character frame','角色单帧','キャラクターの1コマ')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => setCharacter(e.target.files?.[0])}/></label>
    {character && <Preview file={character} label={character.name}/>}
    <label>{l('Item image','道具参考图','アイテム画像')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => setItem(e.target.files?.[0])}/></label>
    {item && <Preview file={item} label={item.name}/>}
    <label>{l('Prop preset','道具预设','アイテムのプリセット')} <select value={preset} disabled={busy} onChange={e => setPreset(e.target.value)}>
      <option value="">{l('Choose a preset','选择预设','プリセットを選択')}</option>
      {presets.map(([en,zh,ja,prompt]) => <option key={prompt} value={prompt}>{l(en,zh,ja)}</option>)}
    </select></label>
    <label>{l('Item description','道具描述','アイテムの説明')} <Input.TextArea value={description} onChange={e => setDescription(e.target.value)} disabled={busy}/></label>
    <label>{l('Output background','输出背景','出力背景')} <select value={background} disabled={busy} onChange={e => setBackground(e.target.value)}>
      {backgrounds.map(([hex,en,zh,ja]) => <option key={hex} value={hex}>{l(en,zh,ja)}</option>)}
    </select></label>
    <label><input type="checkbox" checked={matte} disabled={busy} onChange={e => setMatte(e.target.checked)}/> {l('Remove connected background','去除连通背景','連続した背景を削除')}</label>
    <label>{l('Variations','生成数量','生成数')} <select aria-label={l('Variations','生成数量','生成数')} value={count} disabled={busy} onChange={e => setCount(Number(e.target.value))}>
      {[1,2,3,4].map(n => <option key={n}>{n}</option>)}
    </select></label>
    <label>{t('agentImageProvider')} <select aria-label={t('agentImageProvider')} value={provider} disabled={busy} onChange={e => setProvider(e.target.value as ImageAgent)}>
      {['codex','antigravity','claude'].map(p => <option key={p}>{p}</option>)}
    </select></label>
    <label>{t('agentImageToken')} <Input.Password autoComplete="off" disabled={busy} value={connection.token} onChange={e => setConnection({token:e.target.value, agents:null})}/></label>
    <Flex wrap gap={8}>
      <Button disabled={!local || busy || !connection.token.trim()} onClick={() => void work(async signal => {
        const agents = await getImageAgents(connection.token.trim(),signal)
        setConnection({...connection, agents})
      })}>{t('agentImageConnect')}</Button>
      <Button type="primary" disabled={!local || busy || !connected || !character || !hasItem} onClick={() => void work(generate)}>{l('Generate variations','生成方案','バリエーションを生成')}</Button>
      {busy && <Button onClick={() => controller.current?.abort()}>{l('Cancel','取消','キャンセル')}</Button>}
      {progress && <span role="status">{progress}</span>}
    </Flex>
    {!local && <Alert type="info" title={l('Open FrameRonin on localhost to connect to your CLI.','请在 localhost 打开 FrameRonin 以连接本地 CLI。','CLI に接続するには localhost で FrameRonin を開いてください。')}/>}
    {connection.agents && !connected && <Alert type="warning" title={l('Selected CLI is unavailable.','所选 CLI 不可用。','選択した CLI は使用できません。')}/>}
    {error && <Alert type="error" title={error}/>}
    {results.length > 0 && <Flex wrap gap={8}>{results.map((file,index) => <label key={file.name}>
      <input type="radio" name="equipment-result" checked={file === selected} onChange={() => setSelected(file)}/>
      {l('Variation','方案','バリエーション')} {index+1}<br/><Preview file={file} label={file.name}/>
    </label>)}</Flex>}
    {selected && <Flex gap={8} wrap>
      <Button onClick={() => download(selected)}>{l('Download PNG','下载 PNG','PNG を保存')}</Button>
      <Button disabled={busy} onClick={() => onContinue('turnaround', selected)}>{t('sequenceTurnaroundTitle')}</Button>
      <Button disabled={busy} onClick={() => onContinue('freeSequence', selected)}>{t('sequenceFreeSequenceTitle')}</Button>
    </Flex>}
  </Flex></Card>
}
