import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Button, Card, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import AgentImageGenerator from './AgentImageGenerator'
import ModelPreview from './ModelPreview'
import { blendLayer, erode, type Surface, applyBrush, generateTerrain, importHeightmap, readProject, renderTerrain, sides, terrainGLB, type Terrain, type Brush } from '../lib/terrain'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function TerrainEditor({onBack, initialTerrain}: {onBack: () => void; initialTerrain?: Terrain}) {
  const {lang} = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const [terrain,setTerrain] = useState(() => initialTerrain ?? generateTerrain('Highlands',65))
  const [seed,setSeed] = useState(terrain.seed), [size,setSize] = useState(terrain.side)
  const [brush,setBrush] = useState<Brush>('raise'), [radius,setRadius] = useState(5), [strength,setStrength] = useState(20)
  const [layerWeight,setLayerWeight] = useState(35)
  const [target,setTarget] = useState(50)
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [showAI,setShowAI] = useState(false)
  const [model,setModel] = useState<Uint8Array<ArrayBuffer>>()
  const history = useRef<Terrain[]>([]), canvas = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<{id:number; x:number; z:number; field:Terrain} | null>(null)
  useEffect(() => { if (canvas.current) renderTerrain(canvas.current,terrain) }, [terrain])
  function remember() {
    history.current.push(terrain)
    if (history.current.length > 20) history.current.shift()
  }
  function replace(t: Terrain) {
    remember(); setTerrain(t); setSeed(t.seed); setSize(t.side); setModel(undefined)
  }
  async function run(fn: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await fn(); return true } catch {
      setError(l('Could not process this terrain or file.','无法处理此地形或文件。','地形またはファイルを処理できませんでした。')); return false
    } finally { setBusy(false) }
  }
  function loadHeightmap(file: File) {
    return run(async () => { replace({...terrain,side:size, heights: await importHeightmap(file,size)}) })
  }
  function paint(e: PointerEvent<HTMLCanvasElement>, first=false) {
    if (busy || !e.isPrimary || (first ? e.button !== 0 : stroke.current?.id !== e.pointerId)) return
    const r=e.currentTarget.getBoundingClientRect()
    const grid = (v:number, origin:number, length:number) => Math.min(terrain.side-1, Math.max(0,(v-origin)/length*(terrain.side-1)))
    const x=grid(e.clientX,r.left,r.width), z=grid(e.clientY,r.top,r.height)
    if (first) {
      remember(); setModel(undefined); e.currentTarget.setPointerCapture(e.pointerId)
      stroke.current={id:e.pointerId,x,z,field:{...terrain,heights:terrain.heights.slice()}}
    }
    const s=stroke.current!
    const steps=Math.max(1,Math.ceil(Math.hypot(x-s.x,z-s.z)/Math.max(1,radius/2)))
    for (let i=1;i<=steps;i++) applyBrush(s.field,s.x+(x-s.x)*i/steps,s.z+(z-s.z)*i/steps,brush,radius,strength/100,target/100)
    s.x=x; s.z=z; setTerrain({...s.field})
  }
  function setScale(key:'span'|'relief', v:number|null) {
    if (v === null || !Number.isFinite(v) || v < (key === 'span' ? 1 : 0) || v > (key === 'span' ? 4096 : 1024)) return
    remember(); setTerrain({...terrain,[key]:v}); setModel(undefined)
  }
  const importLabel=l('Import heightmap','导入高度图','高さマップを読み込む'), loadLabel=l('Load project','载入工程','プロジェクトを開く')
  const toolNames = {raise:l('Raise','抬高','隆起'),lower:l('Lower','降低','掘削'),smooth:l('Smooth','平滑','平滑化'),flatten:l('Flatten','整平','平坦化')}
  return <main style={{maxWidth:1080,margin:'0 auto',padding:20}}>
    <Button onClick={onBack}>{l('Back','返回','戻る')}</Button>
    <Typography.Title level={2}>{l('Terrain Editor','地形编辑器','地形エディター')}</Typography.Title>
    {['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && <details style={{ marginBottom: 12 }}>
      <summary>{l('Full OpenTerrain studio', '完整 OpenTerrain 工作室', 'OpenTerrain フルエディター')}</summary>
      <p>{l('Start the studio from the checkout with', '在本地项目中运行', 'リポジトリで起動するコマンド')} <code>npm run terrain:studio</code>.
        {' '}{l('The first launch installs the upstream editor and its terrain assets.', '首次运行会安装上游编辑器和地形素材。', '初回起動時にエディターと地形素材をインストールします。')}</p>
      <a href="http://127.0.0.1:6061/" target="_blank" rel="noreferrer">{l('Open local terrain studio', '打开本机地形工作室', 'ローカル地形エディターを開く')}</a>
    </details>}
    <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}><Flex vertical gap={14}>
      <Card size="small"><Flex gap={12} wrap align="center">
        <label>{l('Seed','种子','シード')} <input value={seed} maxLength={128} onChange={e=>setSeed(e.target.value)}/></label>
        <label>{l('Grid size','网格尺寸','グリッドサイズ')} <select value={size} onChange={e=>setSize(+e.target.value)}>{sides.map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>
        <Button onClick={()=>replace({...generateTerrain(seed,size), span:terrain.span, relief:terrain.relief, surface:terrain.surface})}>{l('Generate terrain','生成地形','地形を生成')}</Button>
        <label>{l('Noise layer strength','噪声层强度','ノイズレイヤーの強度')} <input type="range" min={1} max={100} value={layerWeight} onChange={e=>setLayerWeight(+e.target.value)}/> {layerWeight}%</label>
        <Button onClick={()=>replace(blendLayer(terrain,seed,layerWeight/100))}>{l('Bake noise layer','烘焙噪声层','ノイズレイヤーを適用')}</Button>
        <Button onClick={()=>setShowAI(!showAI)}>{l('CLI heightmap','CLI 高度图','CLI 高さマップ')}</Button>
        <label>{importLabel} <input aria-label={importLabel} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0]; e.target.value=''; if(f) void loadHeightmap(f)}}/></label>
      </Flex></Card>
      {showAI && <Card size="small"><AgentImageGenerator initialPrompt="Generate a square grayscale terrain heightmap viewed from directly overhead. White is high elevation, black is low elevation. Smooth continuous landforms, no shadows, labels, or perspective." onUseImage={loadHeightmap}/></Card>}
      <Flex gap={16} wrap align="start">
        <canvas ref={canvas} aria-label={l('Terrain relief','地形晕渲','地形陰影図')} style={{width:'min(100%, 480px)',aspectRatio:'1',touchAction:'none',cursor:'crosshair',borderRadius:6}} onPointerDown={e=>paint(e,true)} onPointerMove={e=>paint(e)} onLostPointerCapture={()=>{stroke.current=null}}/>
        <Card size="small"><Flex vertical gap={12}>
          <label>{l('Surface palette','地表配色','地表カラー')} <select value={terrain.surface??'highlands'} onChange={e=>replace({...terrain,surface:e.target.value as Surface})}>
            <option value="highlands">{l('Highlands','高地','高地')}</option><option value="desert">{l('Desert','沙漠','砂漠')}</option><option value="alpine">{l('Alpine','高山','高山')}</option>
          </select></label>
          <Button onClick={()=>replace(erode(terrain))}>{l('Apply thermal erosion','应用热侵蚀','熱侵食を適用')}</Button>
          <label>{l('Brush','笔刷','ブラシ')} <select value={brush} onChange={e=>setBrush(e.target.value as Brush)}>{(Object.keys(toolNames) as Brush[]).map(b=><option key={b} value={b}>{toolNames[b]}</option>)}</select></label>
          <label>{l('Radius (cells)','半径（格）','半径（セル）')} <input type="range" min={1} max={32} value={radius} onChange={e=>setRadius(+e.target.value)}/> {radius}</label>
          <label>{l('Strength','强度','強さ')} <input type="range" min={1} max={100} value={strength} onChange={e=>setStrength(+e.target.value)}/> {strength}%</label>
          {brush==='flatten' && <label>{l('Target height','目标高度','目標の高さ')} <input type="range" value={target} onChange={e=>setTarget(+e.target.value)}/> {target}%</label>}
          <label>{l('Width (m)','宽度（米）','幅（m）')} <InputNumber min={1} max={4096} value={terrain.span} onChange={v=>setScale('span',v)}/></label>
          <label>{l('Height range (m)','高度范围（米）','高さ範囲（m）')} <InputNumber min={0} max={1024} value={terrain.relief} onChange={v=>setScale('relief',v)}/></label>
          <Button disabled={!history.current.length} onClick={()=>{const prev=history.current.pop()!; setTerrain(prev); setSize(prev.side); setSeed(prev.seed); setModel(undefined)}}>{l('Undo','撤销','元に戻す')}</Button>
          <Button onClick={()=>void run(async()=>{setModel(await terrainGLB(terrain))})}>{l('3D preview','3D 预览','3D プレビュー')}</Button>
        </Flex></Card>
      </Flex>
      {model && <ModelPreview bytes={model} label={l('Terrain orbit preview','地形环绕预览','地形の回転プレビュー')} still="" unavailable={l('WebGL unavailable','WebGL 不可用','WebGL を利用できません')}/>}
      <Flex gap={10} wrap align="center">
        <Button onClick={()=>download(new Blob([JSON.stringify({...terrain, format:'frameronin-terrain-1',heights:Array.from(terrain.heights)})],{type:'application/json'}),'terrain.project.json')}>{l('Save project','保存工程','プロジェクトを保存')}</Button>
        <label>{loadLabel} <input type="file" aria-label={loadLabel} accept=".json" onChange={e=>{const f=e.target.files?.[0]; e.target.value=''; if(f) void run(async()=>{if(f.size>2_000_000) throw new Error(); replace(readProject(await f.text()))})}}/></label>
        <Button onClick={()=>void run(async()=>{const c=document.createElement('canvas'); renderTerrain(c,terrain,true); const blob=await new Promise<Blob|null>(resolve=>c.toBlob(resolve)); if(!blob) throw new Error(); download(blob,'terrain-heightmap.png')})}>{l('Export heightmap PNG','导出高度图 PNG','高さマップ PNG を出力')}</Button>
        <Button type="primary" onClick={()=>void run(async()=>{download(new Blob([model ?? await terrainGLB(terrain)],{type:'model/gltf-binary'}),'terrain.glb')})}>{l('Export mesh GLB','导出网格 GLB','メッシュ GLB を出力')}</Button>
      </Flex>
    </Flex></fieldset>
    {error && <p role="alert">{error}</p>}
  </main>
}
