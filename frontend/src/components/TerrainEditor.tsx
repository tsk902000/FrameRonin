import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Button, Card, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import AgentImageGenerator from './AgentImageGenerator'
import ModelPreview from './ModelPreview'
import PlantAssetDock from './PlantAssetDock'
import TerrainExportBar from './TerrainExportBar'
import TerrainMaterialSlots from './TerrainMaterialSlots'
import TerrainPlantOverlay from './TerrainPlantOverlay'
import TerrainPluginSwitch, { type TerrainPluginView } from './TerrainPluginSwitch'
import TerrainRegionList from './TerrainRegionList'
import TerrainToolPanel from './TerrainToolPanel'
import { terrainCopy } from './terrainEditorCopy'
import { DEFAULT_TOOL_SETTINGS, hexToRgb, isPaintTool, type ToolSettings } from './terrainTools'
import { useTerrainHistory } from './useTerrainHistory'
import { blendLayer, erode, type Surface, applyBrush, generateTerrain, importHeightmap, renderTerrain, sides, terrainGLB, withHeights, withPaint, type Terrain } from '../lib/terrain'
import { addRegion, applyPaint, autoMaterials, forStroke, regionRect, removeRegion, renameRegion, type GridPoint, type TerrainPaint, type TerrainRegion } from '../lib/terrainPaint'
import { paintPlants } from '../lib/terrainPlants'
import { hasAssets } from '../lib/plantAssets'
import { finishRefinement, RefineSpanError, type Refinement, type RefineSession } from '../lib/worldRefine'
import type { WorldOptions } from '../lib/worldTypes'

interface Stroke { id: number; last: GridPoint; field: Terrain }
interface RegionDrag { id: number; start: GridPoint; end: GridPoint }

/** Region rectangles (and the one being dragged) drawn over the relief map; the list below is the accessible view. */
function RegionOverlay({ regions, side }: { regions: readonly Pick<TerrainRegion, 'id' | 'name' | 'x0' | 'z0' | 'x1' | 'z1'>[]; side: number }) {
  const pct = (v: number) => `${v / (side - 1) * 100}%`
  return <>{regions.map(r => <div key={r.id} aria-hidden style={{ position: 'absolute', left: pct(r.x0), top: pct(r.z0), width: pct(r.x1 - r.x0), height: pct(r.z1 - r.z0),
    minWidth: 2, minHeight: 2, border: '2px dashed rgba(255,255,255,0.92)', boxShadow: '0 0 0 1px rgba(0,0,0,0.45)', borderRadius: 2, pointerEvents: 'none' }}>
    <span style={{ font: '600 11px/1.2 system-ui, sans-serif', color: '#fff', textShadow: '0 1px 2px #000', padding: 2 }}>{r.name}</span>
  </div>)}</>
}

/** Where an edited terrain goes back to when the editor was opened from a world, and what it was opened with. */
export interface TerrainApply {
  target: 'worldGenerator' | 'wuxiaDream'
  session: RefineSession
  options: WorldOptions
  onApply: (refinement: Refinement) => void
}

interface Props {
  onBack: () => void
  initialTerrain?: Terrain
  /** Switches to the World Generator DLC (terrain plugin view switch). */
  onSwitchView?: (view: TerrainPluginView) => void
  /** Present when the terrain came from the World Generator or Wuxia Dream and can be applied back. */
  applyTo?: TerrainApply
}

export default function TerrainEditor({onBack, initialTerrain, onSwitchView, applyTo}: Props) {
  const {lang} = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const c = terrainCopy[lang]
  const history = useTerrainHistory(() => initialTerrain ?? generateTerrain('Highlands',65))
  const terrain = history.terrain
  const [seed,setSeed] = useState(terrain.seed), [size,setSize] = useState(terrain.side)
  const [tools,setTools] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS)
  const [layerWeight,setLayerWeight] = useState(35)
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [showAI,setShowAI] = useState(false)
  const [model,setModel] = useState<Uint8Array<ArrayBuffer>>()
  const [drag,setDrag] = useState<RegionDrag | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<Stroke | null>(null)
  useEffect(() => { if (canvas.current) renderTerrain(canvas.current,terrain) }, [terrain])
  function replace(t: Terrain) {
    history.commit(t); setSeed(t.seed); setSize(t.side); setModel(undefined)
  }
  function updatePaint(update: (paint: TerrainPaint) => TerrainPaint, series?: string) {
    history.commit(t => { const painted = withPaint(t, c.slotNames); return {...painted, paint: update(painted.paint)} }, series); setModel(undefined)
  }
  function stepTo(target: Terrain | undefined) {
    if (target) { setSeed(target.seed); setSize(target.side); setModel(undefined) }
  }
  async function run(fn: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await fn(); return true } catch {
      setError(l('Could not process this terrain or file.','无法处理此地形或文件。','地形またはファイルを処理できませんでした。')); return false
    } finally { setBusy(false) }
  }
  function loadHeightmap(file: File) {
    return run(async () => {
      const heights = await importHeightmap(file,size)
      history.commit(t => withHeights(t,size,heights)); setModel(undefined)
    })
  }
  function gridPoint(e: PointerEvent<HTMLCanvasElement>): GridPoint {
    const r=e.currentTarget.getBoundingClientRect()
    const grid = (v:number, origin:number, length:number) => Math.min(terrain.side-1, Math.max(0,(v-origin)/length*(terrain.side-1)))
    return {x:grid(e.clientX,r.left,r.width), z:grid(e.clientY,r.top,r.height)}
  }
  function dabs(field: Terrain, from: GridPoint, to: GridPoint) {
    const {tool, radius, strength, target} = tools
    const settings = {slot:tools.slot, color:hexToRgb(tools.color), erase:tools.erase}
    const plantSettings = {kind:tools.plantKind, density:tools.plantDensity, erase:tools.erase}
    const steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.z-from.z)/Math.max(1,radius/2)))
    for (let i=1;i<=steps;i++) {
      const x=from.x+(to.x-from.x)*i/steps, z=from.z+(to.z-from.z)*i/steps
      if (tool === 'plant' && field.paint) field.paint = {...field.paint, plants:paintPlants(field.paint.plants,{side:field.side,span:field.span,holes:field.paint.holes},x,z,radius,plantSettings)}
      else if (isPaintTool(tool)) applyPaint(field.paint!,field.side,x,z,tool,radius,strength/100,settings)
      else if (tool !== 'region' && tool !== 'plant') applyBrush(field,x,z,tool,radius,strength/100,target/100)
    }
  }
  /** A working copy for one stroke: only the array the brush writes is copied. */
  function strokeField(): Terrain {
    if (tools.tool === 'plant') { const painted = withPaint(terrain, c.slotNames); return {...painted, paint:{...painted.paint}} }
    if (!isPaintTool(tools.tool)) return {...terrain,heights:terrain.heights.slice()}
    const painted = withPaint(terrain, c.slotNames)
    return {...painted, paint:forStroke(painted.paint,tools.tool)}
  }
  const showStroke = (field: Terrain) => history.preview(field.paint ? {...field, paint:{...field.paint}} : {...field})
  function pointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (busy || !e.isPrimary || e.button !== 0) return
    const p = gridPoint(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tools.tool === 'region') { setDrag({id:e.pointerId,start:p,end:p}); return }
    history.checkpoint(); setModel(undefined)
    const field = strokeField()
    dabs(field,p,p)
    stroke.current = {id:e.pointerId,last:p,field}
    showStroke(field)
  }
  function pointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (drag?.id === e.pointerId) { setDrag({...drag,end:gridPoint(e)}); return }
    const s = stroke.current
    if (busy || !s || s.id !== e.pointerId) return
    const p = gridPoint(e)
    dabs(s.field,s.last,p)
    stroke.current = {...s,last:p}
    showStroke(s.field)
  }
  function pointerUp(e: PointerEvent<HTMLCanvasElement>) {
    if (drag?.id !== e.pointerId) return
    const rect = regionRect(drag.start,gridPoint(e),terrain.side)
    setDrag(null)
    if (rect.x0 === rect.x1 && rect.z0 === rect.z1) return
    updatePaint(p => addRegion(p,rect,c.defaultRegion(p.regions.length+1)))
  }
  function setScale(key:'span'|'relief', v:number|null) {
    if (v === null || !Number.isFinite(v) || v < (key === 'span' ? 1 : 0) || v > (key === 'span' ? 4096 : 1024)) return
    history.commit(t => ({...t,[key]:v})); setModel(undefined)
  }
  const importLabel=l('Import heightmap','导入高度图','高さマップを読み込む')
  const sculptNames = {raise:l('Raise','抬高','隆起'),lower:l('Lower','降低','掘削'),smooth:l('Smooth','平滑','平滑化'),flatten:l('Flatten','整平','平坦化')}
  const toolLabels = {brush:l('Brush','笔刷','ブラシ'), radius:l('Radius (cells)','半径（格）','半径（セル）'), strength:l('Strength','强度','強さ'), target:l('Target height','目标高度','目標の高さ'), sculptNames}
  const draft = drag ? [{id:'draft', name:'', ...regionRect(drag.start,drag.end,terrain.side)}] : []
  return <main style={{maxWidth:1080,margin:'0 auto',padding:20}}>
    <Button onClick={onBack}>{l('Back','返回','戻る')}</Button>
    <Typography.Title level={2}>{l('Terrain Editor','地形编辑器','地形エディター')}</Typography.Title>
    {onSwitchView && <div style={{ marginBottom: 12 }}><TerrainPluginSwitch view="terrain" onSwitch={onSwitchView}/></div>}
    {applyTo && <Card size="small" style={{ marginBottom: 12 }}><Flex gap={12} wrap align="center">
      <Button type="primary" disabled={busy} onClick={()=>{
        // Wuxia Dream exports at scale 1, so it cannot keep a width outside the World Generator's span range.
        try { applyTo.onApply(finishRefinement(applyTo.session, terrain, applyTo.options, {fixedScale: applyTo.target === 'wuxiaDream'})) }
        catch (e) { setError(e instanceof RefineSpanError ? c.spanOutOfRange(e.min, e.max) : l('Could not apply this terrain to the world.','无法把此地形应用到世界。','この地形をワールドに適用できませんでした。')) }
      }}>{applyTo.target === 'wuxiaDream' ? c.applyToWuxia : c.applyToWorld}</Button>
      <Typography.Text type="secondary">{c.applyHint}</Typography.Text>
    </Flex></Card>}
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
        <Button onClick={()=>replace({...withHeights(terrain,size,generateTerrain(seed,size).heights), seed})}>{l('Generate terrain','生成地形','地形を生成')}</Button>
        <label>{l('Noise layer strength','噪声层强度','ノイズレイヤーの強度')} <input type="range" min={1} max={100} value={layerWeight} onChange={e=>setLayerWeight(+e.target.value)}/> {layerWeight}%</label>
        <Button onClick={()=>replace(blendLayer(terrain,seed,layerWeight/100))}>{l('Bake noise layer','烘焙噪声层','ノイズレイヤーを適用')}</Button>
        <Button onClick={()=>setShowAI(!showAI)}>{l('CLI heightmap','CLI 高度图','CLI 高さマップ')}</Button>
        <label>{importLabel} <input aria-label={importLabel} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0]; e.target.value=''; if(f) void loadHeightmap(f)}}/></label>
      </Flex></Card>
      {showAI && <Card size="small"><AgentImageGenerator initialPrompt="Generate a square grayscale terrain heightmap viewed from directly overhead. White is high elevation, black is low elevation. Smooth continuous landforms, no shadows, labels, or perspective." onUseImage={loadHeightmap}/></Card>}
      <Flex gap={16} wrap align="start">
        <div style={{position:'relative',width:'min(100%, 480px)'}}>
          <canvas ref={canvas} aria-label={l('Terrain relief','地形晕渲','地形陰影図')} style={{width:'100%',display:'block',aspectRatio:'1',touchAction:'none',cursor:'crosshair',borderRadius:6}}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onLostPointerCapture={()=>{stroke.current=null; setDrag(null)}}/>
          {!!terrain.paint?.plants.length && <TerrainPlantOverlay plants={terrain.paint.plants}/>}
          <RegionOverlay regions={[...(terrain.paint?.regions ?? []), ...draft]} side={terrain.side}/>
        </div>
        <Card size="small" style={{flex:'1 1 260px',maxWidth:420,minWidth:0}}><Flex vertical gap={12}>
          <label title={terrain.paint ? c.paletteLocked : undefined}>{l('Surface palette','地表配色','地表カラー')} <select value={terrain.surface??'highlands'} disabled={!!terrain.paint} onChange={e=>replace({...terrain,surface:e.target.value as Surface})}>
            <option value="highlands">{l('Highlands','高地','高地')}</option><option value="desert">{l('Desert','沙漠','砂漠')}</option><option value="alpine">{l('Alpine','高山','高山')}</option>
          </select></label>
          <Button onClick={()=>replace(erode(terrain))}>{l('Apply thermal erosion','应用热侵蚀','熱侵食を適用')}</Button>
          <TerrainToolPanel settings={tools} onChange={patch=>setTools({...tools,...patch})} slotNames={terrain.paint?.slots.map(s=>s.name) ?? c.slotNames} labels={toolLabels} c={c}/>
          {!!terrain.paint?.plants.length && <small>{c.plantCount(terrain.paint.plants.length)}</small>}
          <label>{l('Width (m)','宽度（米）','幅（m）')} <InputNumber min={1} max={4096} value={terrain.span} onChange={v=>setScale('span',v)}/></label>
          <label>{l('Height range (m)','高度范围（米）','高さ範囲（m）')} <InputNumber min={0} max={1024} value={terrain.relief} onChange={v=>setScale('relief',v)}/></label>
          <Flex gap={8}>
            <Button disabled={!history.canUndo} onClick={()=>stepTo(history.undo())}>{l('Undo','撤销','元に戻す')}</Button>
            <Button disabled={!history.canRedo} onClick={()=>stepTo(history.redo())}>{c.redo}</Button>
          </Flex>
          <Button onClick={()=>void run(async()=>{setModel(await terrainGLB(terrain))})}>{l('3D preview','3D 预览','3D プレビュー')}</Button>
        </Flex></Card>
      </Flex>
      <Flex gap={16} wrap align="start">
        <div style={{flex:'2 1 520px',minWidth:0}}>
          <TerrainMaterialSlots paint={terrain.paint} c={c} onUpdate={updatePaint} onError={setError}
            onStart={()=>updatePaint(p=>p)}
            onAutoAssign={()=>{history.commit(t=>{const p=withPaint(t,c.slotNames); return {...p,paint:{...p.paint,material:autoMaterials(p,p.paint.slots.length)}}}); setModel(undefined)}}/>
        </div>
        <div style={{flex:'1 1 280px',minWidth:0}}>
          <TerrainRegionList regions={terrain.paint?.regions ?? []} c={c}
            onRename={(id,name)=>updatePaint(p=>renameRegion(p,id,name))} onDelete={id=>updatePaint(p=>removeRegion(p,id))}/>
        </div>
      </Flex>
      <PlantAssetDock assets={terrain.plantAssets ?? {}} onChange={assets=>history.commit(t=>({...t,plantAssets:hasAssets(assets) ? assets : undefined}))}/>
      {model && <ModelPreview bytes={model} label={l('Terrain orbit preview','地形环绕预览','地形の回転プレビュー')} still="" unavailable={l('WebGL unavailable','WebGL 不可用','WebGL を利用できません')}/>}
      <TerrainExportBar terrain={terrain} model={model} c={c} l={l} run={run} onLoad={replace}/>
    </Flex></fieldset>
    {error && <p role="alert">{error}</p>}
  </main>
}
