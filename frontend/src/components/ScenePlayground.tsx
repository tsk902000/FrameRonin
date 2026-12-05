import { useEffect, useRef, useState } from 'react'
import { Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { checkArtBudget, maxActors, newScene, openScene, readArt, type Actor, type Point } from '../lib/scenePlayground'
import { type StudioService, useStudioCredentials } from '../lib/modelStudio'
import SceneNpcDialogue from './SceneNpcDialogue'
import { imageTypes } from '../lib/freeImageCanvas'

const clamp = (n: number) => Math.min(100, Math.max(0, n))
const moves: Record<string, [number, number]> = { ArrowLeft: [-2, 0], a: [-2, 0], ArrowRight: [2, 0], d: [2, 0], ArrowUp: [0, -3], w: [0, -3], ArrowDown: [0, 3], s: [0, 3] }

export default function ScenePlayground({ onBack, initialNpc }: { onBack: () => void; initialNpc?: File }) {
  const { lang, t } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const { openGenerator } = useAgentImageGenerator()
  const [scene, setScene] = useState(newScene)
  const [selection, select] = useState('player')
  const [position, setPosition] = useState<Point | null>(null)
  const [credentials,setCredentials]=useStudioCredentials()
  const [provider,setProvider]=useState<StudioService>('ollama')
  const [model,setModel]=useState('gemma3')
  const [useModel,setUseModel] = useState(false)
  const [talking,setTalking] = useState<Actor>()
  const [speech, setSpeech] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef('background')
  const project = useRef<HTMLInputElement>(null)
  const actor = scene.actors.find(a => a.id === selection)!
  useEffect(() => {
    if (!initialNpc) return
    let mounted = true
    setBusy(true)
    readArt(initialNpc).then(art => {
      if (!mounted) return
      const id = crypto.randomUUID()
      setScene(s => ({ ...s, actors: [...s.actors, { id, art, name: 'NPC', dialogue: '', x: 60, y: 55 }] }))
      select(id)
    }).catch(e => { if (mounted) setError(String(e)) }).finally(() => { if (mounted) setBusy(false) })
    return () => { mounted = false }
  }, [initialNpc])
  const title = l('Scene Playground', '场景游乐场', 'シーンプレイグラウンド')
  function edit(patch: Partial<Actor>) {
    setScene(s => ({ ...s, actors: s.actors.map(a => a.id === selection ? { ...a, ...patch } : a) }))
  }
  async function handle(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  async function setArt(file: File, id: string) {
    const data = await readArt(file)
    const next = id === 'background' ? { ...scene, background: data } :
      { ...scene, actors: scene.actors.map(a => a.id === id ? { ...a, art: data } : a) }
    checkArtBudget(next)
    setScene(next)
  }
  function artControls(id: string, label: string) {
    const bg = id === 'background'
    return <Flex gap={6} wrap="wrap"><Button onClick={() => { target.current = id; input.current?.click() }}>
      {l('Import ', '导入', '読み込み：') + label}</Button>
      <Button onClick={() => openGenerator({ title: label, initialPrompt: bg ? 'Top-down game scene background, without characters.' : 'Single full-body game character on a transparent background.',
        onUseImage: file => setArt(file, id) })}>{l('Generate ', '生成', '生成：') + label}</Button></Flex>
  }
  function play() {
    setSpeech('');setTalking(undefined)
    setPosition(position ? null : { x: scene.actors[0].x, y: scene.actors[0].y })
    stage.current?.focus()
  }
  function talk() {
    if (!position) return
    const nearby = scene.actors.slice(1).map(a => ({ a, distance: Math.hypot(a.x - position.x, (a.y - position.y) * 9 / 16) }))
      .filter(n => (useModel || n.a.dialogue.trim()) && n.distance <= 12).sort((a,b) => a.distance - b.distance)[0]
    setTalking(nearby?.a)
    setSpeech(nearby ? nearby.a.name + (nearby.a.dialogue ? ' — ' + nearby.a.dialogue : '') : l('No one nearby has dialogue.', '附近没有可交谈的角色。', '近くに会話できる相手がいません。'))
  }
  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(scene)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'scene-playground.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Card><Button type="text" onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={3}>{title}</Typography.Title>
    <Flex vertical gap={10}>
      <Flex gap={8} wrap="wrap"><Button type="primary" disabled={busy} onClick={play}>{position ? l('Edit scene','编辑场景','編集') : l('Play scene','试玩场景','プレイ')}</Button>
        {position && <Button onClick={() => { talk(); stage.current?.focus() }}>{l('Talk','交谈','話す')}</Button>}
        <Button disabled={busy} onClick={save}>{l('Save scene','保存场景','シーンを保存')}</Button>
        <Button disabled={busy} onClick={() => project.current?.click()}>{l('Open scene','打开场景','シーンを開く')}</Button></Flex>
      <input hidden ref={project} type="file" accept=".json" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (file) void handle(async () => { const loaded = await openScene(file); setScene(loaded); setTalking(undefined); select('player'); setPosition(null); setSpeech('') })
      }} />
      {position ? l('Move with arrow keys or WASD. Press E near a character to talk.', '方向键或 WASD 移动，靠近角色按 E 交谈。','矢印キーまたは WASD で移動。キャラクターの近くで E を押して会話。') :
        l('Select a character, then click the scene to place it.', '选择角色，再点击场景放置。','キャラクターを選び、シーンをクリックして配置します。')}
      <div tabIndex={0} ref={stage} role="region" aria-label={l('Scene stage','场景舞台','シーンステージ')} onKeyDown={e => {
        if (!position || e.ctrlKey || e.metaKey || e.altKey) return
        const move = moves[e.key]
        if (move) { e.preventDefault(); e.stopPropagation(); setPosition(p => p && ({ x: clamp(p.x + move[0]), y: clamp(p.y + move[1]) })); setSpeech('');setTalking(undefined) }
        if (e.key.toLowerCase() === 'e') { e.preventDefault(); e.stopPropagation(); talk() }
      }} onClick={e => {
        if (position || busy) return
        const r = e.currentTarget.getBoundingClientRect()
        edit({ x: clamp(100 * (e.clientX-r.left)/r.width), y: clamp(100 * (e.clientY-r.top)/r.height) })
      }} style={{ position: 'relative', overflow: 'hidden', width: '100%', maxWidth: 800, aspectRatio: '16/9', borderRadius: 8,
        background: '#334743', backgroundImage: scene.background ? 'url(' + scene.background + ')' : undefined, backgroundSize: '100% 100%', cursor: position ? 'default' : 'crosshair' }}>
        {scene.actors.map(a => { const p = a.id === 'player' && position ? position : a
          return <span key={a.id} data-actor={a.id} style={{ position: 'absolute', left: p.x + '%', top: p.y + '%', transform: 'translate(-50%, -50%)',
            width: '7%', height: '14%', display: 'grid', placeItems: 'center', color: 'white', zIndex: Math.round(p.y) + 1,
            background: a.art ? 'transparent' : a.id === 'player' ? '#345faa' : '#815328', borderRadius: '50%', pointerEvents: 'none' }} title={a.name}>
            {a.art ? <img alt={a.name} src={a.art} style={{ width:'100%', height:'100%', objectFit:'contain', imageRendering:'pixelated' }} /> : a.name.slice(0,2)}</span>
        })}
      </div>
      {position && <label><input type="checkbox" checked={useModel} onChange={e=>{setUseModel(e.target.checked);setTalking(undefined)}}/> {l('Enable model dialogue','启用模型对话','モデル会話を有効にする')}</label>}
      {position && useModel && talking && <SceneNpcDialogue key={talking.id} actor={talking} credentials={credentials} setCredentials={setCredentials} provider={provider} setProvider={setProvider} model={model} setModel={setModel}/>}
      {speech && <p role="status">{speech}</p>}
      {error && <p role="alert">{error}</p>}
      <input hidden ref={input} type="file" accept={imageTypes.join(',')} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (file) void handle(() => setArt(file, target.current))
      }} />
      {!position && <fieldset disabled={busy} style={{ margin:0, padding:12, border:'1px solid #ccc', borderRadius:8 }}><Flex vertical gap={10}>
        {artControls('background', l('background','背景','背景'))}
        <Flex gap={8} wrap="wrap" align="center"><label>{l('Character','角色','キャラクター')} <select value={selection} onChange={e => select(e.target.value)}>
          {scene.actors.map((a,i) => <option key={a.id} value={a.id}>{a.name || 'NPC ' + i}</option>)}</select></label>
          <Button disabled={scene.actors.length >= maxActors} onClick={() => {
            const npc: Actor = { id: crypto.randomUUID(), name: 'NPC ' + scene.actors.length, dialogue:'', art:null, x:60, y:55 }
            setScene({ ...scene, actors:[...scene.actors,npc] }); select(npc.id)
          }}>{l('Add NPC','添加 NPC','NPC を追加')}</Button>
          {selection !== 'player' && <Button onClick={() => { setScene({ ...scene, actors: scene.actors.filter(a => a.id !== selection) }); select('player') }}>{l('Remove NPC','移除 NPC','NPC を削除')}</Button>}</Flex>
        <label>{l('Character name','角色名','キャラクター名')} <input maxLength={80} value={actor.name} onChange={e => edit({ name:e.target.value })} /></label>
        {selection !== 'player' && <label>{l('Dialogue','对白','セリフ')} <textarea aria-label={l('Dialogue','对白','セリフ')} maxLength={600} value={actor.dialogue} onChange={e => edit({ dialogue:e.target.value })} /></label>}
        {artControls(selection,l('character art','角色图像','キャラクター画像'))}
      </Flex></fieldset>}
    </Flex></Card>
}
