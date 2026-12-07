import BrowserImageSettings from '../agentImage/BrowserImageSettings'
import { browserKeyOwner, generateBrowserImage } from '../agentImage/browserImage'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input } from 'antd'
import { generateAgentImage, getImageAgents, type ImageAgent } from '../api'
import { useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { applyChromaKeyContiguousFromTopLeft } from './ParamsStep/utils'
import { downloadPublicFile } from '../lib/downloadPublicFile'
import OfficialWeaponPicker from './OfficialWeaponPicker'
import { PublisherAssetPicker } from './PublisherAssets'

interface Props {
  onBack: () => void
  initialOperation?: 'hold' | 'replace'
  /** A character frame handed over from another tool, e.g. a Perfect Directions cell. */
  initialCharacter?: File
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

async function fitReplacement(image: Blob, width: number, height: number, background?: string) {
  const bitmap = await decodeBoundedRaster(new File([image], 'replacement.png', { type: 'image/png' }), 64 * 1024 * 1024, 32_000_000)
  try {
    if (bitmap.width === width && bitmap.height === height) return image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height) }
    const scale = Math.min(width / bitmap.width, height / bitmap.height)
    const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale))
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(bitmap, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('PNG export failed')), 'image/png'))
  } finally { bitmap.close() }
}

export default function SpriteEquipment({onBack, onContinue, initialOperation = 'hold', initialCharacter}: Props) {
  const {lang, t} = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const {provider, setProvider, connection, setConnection, browserKeys, model} = useAgentImageSession()
  const [browser, setBrowser] = useState(false)
  const [character, setCharacter] = useState<File | undefined>(initialCharacter)
  const [operation,setOperation]=useState<'hold'|'wear'|'stow'|'pose'|'replace'>(initialOperation)
  const [portrait, setPortrait] = useState<File>()
  const [weapon, setWeapon] = useState<{ id: number; file: File }>()
  const [poseRef,setPoseRef]=useState<File>()
  const [poseNote,setPoseNote]=useState('')
  const [rawResults,setRawResults]=useState(new Map<File,File>())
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
  const connected = browser ? Boolean(browserKeys[browserKeyOwner(model)].trim()) : local && connection.agents?.[provider]
  const equipped = operation === 'hold' || operation === 'wear' || operation === 'stow'
  const itemRef = operation === 'hold' && weapon ? weapon.file : item
  const hasItem = equipped ? Boolean(itemRef || preset || description.trim()) : operation === 'replace' ? !!portrait : !!(poseRef || poseNote.trim())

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
    const refs = [character]
    if (operation === 'replace' && portrait) refs.push(portrait)
    if (equipped && itemRef) refs.push(itemRef)
    if (operation !== 'replace' && poseRef) refs.push(poseRef)
    if(refs.reduce((n,f)=>n+f.size,0)>20*1024*1024) throw Error(t('hd2dReferenceTotalLimit'))
    let size = { width: 0, height: 0 }
    for (const file of refs) {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
        throw new Error(l('Choose a PNG, JPEG or WebP under 20 MB.', '请选择 20 MB 以内的 PNG、JPEG 或 WebP。','20 MB 以下の PNG、JPEG、WebP を選んでください。'))
      }
      const bitmap = await decodeBoundedRaster(file,20*1024*1024,16_000_000)
      if (file === character) size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
    }
    const variants = operation === 'replace' ? 1 : count
    for (let i = 1; i <= variants; i++) {
      signal.throwIfAborted()
      setProgress(i + ' / ' + variants)
      const prompt = [
        {hold:'Edit the single character sprite in reference 1 to visibly hold the requested game prop.',
          wear:'Fit the requested wearable equipment onto the character in reference 1. Keep its attachment and occlusion consistent with the body.',
          stow:'Attach the requested item to the belt, back or sling of the character in reference 1, leaving the hands unoccupied.',
          pose:'Repose the character sprite in reference 1 while preserving the costume and existing held items.',
          replace:`Replace the character. Match reference 1's ${size.width} × ${size.height} pixel canvas, framing, pose, scale and pixel style. Reference 2 supplies the new identity, face, hairstyle and costume. Show the entire replacement character.`}[operation],
        operation !== 'replace' && 'Preserve the character identity, scale, pixel art style and facing. Show the entire character and all accessories.',
        equipped && itemRef && 'Reference 2 shows the requested item.',
        operation === 'hold' && weapon && `Use the exact silhouette of publisher weapon ${weapon.id}.`,
        operation !== 'replace' && (poseRef ? `Reference ${refs.length} is only the target pose. Use the body posture, not its identity or costume.` : !poseNote.trim() && 'Keep the original pose.'),
        operation !== 'replace' && poseNote.trim(), equipped && !(operation === 'hold' && weapon) && preset, equipped && description.trim(),
        'Use one flat solid ' + background + ' background, edge to edge, without lettering, shadows or a grid.',
        'Variation ' + i + ' of ' + variants + ': make a subtle variation within the requested edit.',
      ].filter(Boolean).join('\n')
      const raw = browser ? await generateBrowserImage(model, browserKeys, prompt, refs, signal)
        : await generateAgentImage(provider, prompt, connection.token.trim(), signal, refs)
      let output = raw
      if (matte) {
        const url = URL.createObjectURL(raw)
        const rgb = Number.parseInt(background.slice(1), 16)
        try { output = (await applyChromaKeyContiguousFromTopLeft(url, rgb >> 16, (rgb >> 8) & 255, rgb & 255, 32, 0)).blob }
        finally { URL.revokeObjectURL(url) }
      }
      signal.throwIfAborted()
      if (operation === 'replace') output = await fitReplacement(output, size.width, size.height, matte ? undefined : background)
      signal.throwIfAborted()
      const suffix = operation === 'replace' ? '-replacement-' : '-equipped-'
      const file = new File([output], character.name.replace(/\.[^.]+$/, '') + suffix + (results.length + i) + '.png', {type:'image/png'})
      if (matte || operation === 'replace') setRawResults(prev=>new Map(prev).set(file,new File([raw],file.name.replace(/\.png$/,'-original.png'),{type:'image/png'})))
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
    <h2>{operation === 'replace' ? l('Replace character', '换人物', 'キャラクターを交換') : t('spriteEquipmentTitle')}</h2>
    <label>{operation === 'replace' ? l('Size and pose sample','尺寸与姿势样本','サイズとポーズの見本') : l('Character frame','角色单帧','キャラクターの1コマ')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => setCharacter(e.target.files?.[0])}/></label>
    {character && <Preview file={character} label={character.name}/>}
    <label>{l('Equipment mode','配置模式','装備モード')} <select aria-label={l('Equipment mode','配置模式','装備モード')} value={operation} disabled={busy} onChange={e=>setOperation(e.target.value as typeof operation)}>
      <option value="hold">{l('Held item or weapon','手持道具或武器','手持ちアイテム・武器')}</option>
      <option value="wear">{l('Wearable equipment','穿戴装备','装着する装備')}</option>
      <option value="stow">{l('Stowed item','收起或背负道具','携行アイテム')}</option>
      <option value="pose">{l('Change pose','更改姿势','ポーズを変更')}</option>
      <option value="replace">{l('Replace character','换人物','キャラクターを交換')}</option>
    </select></label>
    {operation === 'replace' ? <>
      <label>{l('New character portrait','新角色立绘','新しいキャラクターの立ち絵')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => setPortrait(e.target.files?.[0])}/></label>
      {portrait && <Preview file={portrait} label={portrait.name}/>}
    </> : <><label>{l('Pose reference (optional)','姿势参考图（可选）','ポーズ参考（任意）')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>setPoseRef(e.target.files?.[0])}/></label>
    <label>{l('Pose instructions','姿势描述','ポーズ指示')} <Input value={poseNote} maxLength={1200} disabled={busy} onChange={e=>setPoseNote(e.target.value)}/></label></>}
    {equipped && <><label>{l('Item image','道具参考图','アイテム画像')} <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => { setItem(e.target.files?.[0]); setWeapon(undefined) }}/></label>
    <PublisherAssetPicker kinds={['weapon']} disabled={busy} onChoose={file => { setItem(file); setWeapon(undefined); setPreset('') }} />
    {itemRef && <Preview file={itemRef} label={itemRef.name}/>}
    {operation === 'hold' && <OfficialWeaponPicker disabled={busy} selected={weapon?.id} choose={(id, url) => void work(async signal => {
      const file = await downloadPublicFile(url, signal, 1024 * 1024, `weapon-${id}.png`, 'image/png')
      const bitmap = await decodeBoundedRaster(file, 1024 * 1024, 1_000_000)
      bitmap.close()
      signal.throwIfAborted()
      setWeapon({ id, file }); setPreset(''); setItem(undefined)
    })} />}
    {operation === 'hold' && weapon && <Flex gap={8}>
      <Button onClick={() => download(weapon.file)}>{l('Save silhouette PNG', '保存剪影 PNG', 'シルエット PNG を保存')}</Button>
      <Button disabled={busy} onClick={() => setWeapon(undefined)}>{l('Remove weapon', '移除武器', '武器を外す')} {weapon.id}</Button>
    </Flex>}
    <label>{l('Prop preset','道具预设','アイテムのプリセット')} <select value={preset} disabled={busy} onChange={e => { setPreset(e.target.value); setWeapon(undefined) }}>
      <option value="">{l('Choose a preset','选择预设','プリセットを選択')}</option>
      {presets.map(([en,zh,ja,prompt]) => <option key={prompt} value={prompt}>{l(en,zh,ja)}</option>)}
    </select></label>
    <label>{l('Item description','道具描述','アイテムの説明')} <Input.TextArea value={description} onChange={e => setDescription(e.target.value)} disabled={busy}/></label></>}
    <label>{l('Output background','输出背景','出力背景')} {operation === 'replace' ? <input type="color" value={background} disabled={busy} onChange={e => setBackground(e.target.value)} /> : <select value={background} disabled={busy} onChange={e => setBackground(e.target.value)}>
      {backgrounds.map(([hex,en,zh,ja]) => <option key={hex} value={hex}>{l(en,zh,ja)}</option>)}
      {!backgrounds.some(([hex]) => hex === background) && <option value={background}>{background}</option>}
    </select>}</label>
    <label><input type="checkbox" checked={matte} disabled={busy} onChange={e => setMatte(e.target.checked)}/> {l('Remove connected background','去除连通背景','連続した背景を削除')}</label>
    <label>{l('Variations','生成数量','生成数')} <select aria-label={l('Variations','生成数量','生成数')} value={operation === 'replace' ? 1 : count} disabled={busy || operation === 'replace'} onChange={e => setCount(Number(e.target.value))}>
      {[1,2,3,4].map(n => <option key={n}>{n}</option>)}
    </select></label>
    <label>{t('agentImageProvider')} <select aria-label={t('agentImageProvider')} value={browser ? 'browser' : provider} disabled={busy} onChange={e => {
      setBrowser(e.target.value === 'browser')
      if (e.target.value !== 'browser') setProvider(e.target.value as ImageAgent)
    }}>
      <option value="browser">Browser API (Gemini / HiAi)</option>
      {['codex','antigravity','claude'].map(p => <option key={p}>{p}</option>)}
    </select></label>
    {browser ? <BrowserImageSettings disabled={busy} /> : <label>{t('agentImageToken')} <Input.Password autoComplete="off" disabled={busy} value={connection.token} onChange={e => setConnection({token:e.target.value, agents:null})}/></label>}
    <Flex wrap gap={8}>
      {!browser && <Button disabled={!local || busy || !connection.token.trim()} onClick={() => void work(async signal => {
        const agents = await getImageAgents(connection.token.trim(),signal)
        setConnection({...connection, agents})
      })}>{t('agentImageConnect')}</Button>}
      <Button type="primary" disabled={busy || !connected || !character || !hasItem} onClick={() => void work(generate)}>{l('Generate variations','生成方案','バリエーションを生成')}</Button>
      {busy && <Button onClick={() => controller.current?.abort()}>{l('Cancel','取消','キャンセル')}</Button>}
      {progress && <span role="status">{progress}</span>}
    </Flex>
    {!browser && !local && <Alert type="info" title={l('Open SpriteBook on localhost to connect to your CLI.','请在 localhost 打开 SpriteBook 以连接本地 CLI。','CLI に接続するには localhost で SpriteBook を開いてください。')}/>}
    {!browser && connection.agents && !connected && <Alert type="warning" title={l('Selected CLI is unavailable.','所选 CLI 不可用。','選択した CLI は使用できません。')}/>}
    {error && <Alert type="error" title={error}/>}
    {results.length > 0 && <Flex wrap gap={8}>{results.map((file,index) => <label key={file.name}>
      <input type="radio" name="equipment-result" checked={file === selected} onChange={() => setSelected(file)}/>
      {l('Variation','方案','バリエーション')} {index+1}<br/><Preview file={file} label={file.name}/>
    </label>)}</Flex>}
    {selected && <Flex gap={8} wrap>
      <Button onClick={() => download(selected)}>{l('Download PNG','下载 PNG','PNG を保存')}</Button>
      {rawResults.has(selected) && <Button onClick={()=>download(rawResults.get(selected)!)}>{l('Download original PNG','下载原始 PNG','元の PNG を保存')}</Button>}
      <Button disabled={busy} onClick={() => onContinue('turnaround', selected)}>{t('sequenceTurnaroundTitle')}</Button>
      <Button disabled={busy} onClick={() => onContinue('freeSequence', selected)}>{t('sequenceFreeSequenceTitle')}</Button>
    </Flex>}
  </Flex></Card>
}
