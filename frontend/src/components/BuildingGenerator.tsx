import { useEffect, useMemo, useRef, useState } from 'react'
import JSZip from 'jszip'
import { useAgentImageGenerator } from '../agentImage/context'
import { Button, InputNumber, Select, Space } from 'antd'
import { useLanguage } from '../i18n/context'
import { buildGeometry, buildingPresets, defaultBuildingRecipe, layouts, readBuildingRecipe, renderBuildingScene, roofs, type BuildingRecipe } from '../lib/buildingGenerator'

type View = 'iso' | 'front' | 'top'
function paint(canvas: HTMLCanvasElement, buildings: ReturnType<typeof buildGeometry>, view: View, texture: HTMLCanvasElement | null) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const project = (x:number,y:number,z:number) => view === 'front' ? [x,-y] : view === 'top' ? [x,-z] : [(x-z)*.866,(x+z)*.42-y]
  const faces: {points:number[][]; color:string; shade:number; wall:boolean}[] = []
  const sorted = [...buildings].sort((a,b) => view === 'front' ? a.z-b.z : a.x+a.z-b.x-b.z)
  for (const building of sorted) {
    const parts = [...building.parts].sort((a,b) => {
      if (view === 'front') return (a.z+a.d/2)-(b.z+b.d/2)
      // Draw the supporting body first, then trim, projecting details and roof courses.
      const layer = (name:string) => name === 'Foundation' ? 0 : name === 'Walls' ? 1 : 2
      if (layer(a.name) !== layer(b.name)) return layer(a.name) - layer(b.name)
      return a.y+a.h/2-b.y-b.h/2
    })
    for (const p of parts) {
      const x = building.x+p.x, z = building.z+p.z
      const corner = (dx:number,dy:number,dz:number) => project(x+dx*p.w/2,p.y+dy*p.h/2,z+dz*p.d/2)
      const face = (points:number[][],shade:number) => faces.push({points,color:p.color,shade,wall:p.name === 'Walls'})
      if (view !== 'top') face([corner(-1,-1,1),corner(1,-1,1),corner(1,1,1),corner(-1,1,1)],.1)
      if (view === 'iso') face([corner(1,-1,-1),corner(1,-1,1),corner(1,1,1),corner(1,1,-1)],.28)
      if (view !== 'front') face([corner(-1,1,-1),corner(1,1,-1),corner(1,1,1),corner(-1,1,1)],0)
    }
  }
  let minX = Infinity,minY = Infinity,maxX = -Infinity,maxY = -Infinity
  for (const {points} of faces) for (const [x,y] of points) {
    minX=Math.min(x,minX); minY=Math.min(y,minY); maxX=Math.max(x,maxX); maxY=Math.max(y,maxY)
  }
  ctx.fillStyle = '#202a31'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  const scale = Math.min((canvas.width-64)/(maxX-minX),(canvas.height-56)/(maxY-minY))
  for (const {points,color,shade,wall} of faces) {
    ctx.beginPath()
    points.forEach(([x,y],i) => {
      const u=canvas.width/2+(x-(minX+maxX)/2)*scale,v=canvas.height/2+(y-(minY+maxY)/2)*scale
      if (i===0) ctx.moveTo(u,v); else ctx.lineTo(u,v)
    })
    ctx.closePath(); ctx.fillStyle=color; ctx.fill()
    if (texture && wall) {
      const screen = ([x,y]:number[]) => [canvas.width/2+(x-(minX+maxX)/2)*scale,canvas.height/2+(y-(minY+maxY)/2)*scale]
      const [origin,right,,down] = points.map(screen)
      ctx.save()
      ctx.transform((right[0]-origin[0])/texture.width,(right[1]-origin[1])/texture.width,
        (down[0]-origin[0])/texture.height,(down[1]-origin[1])/texture.height,origin[0],origin[1])
      ctx.globalCompositeOperation = 'multiply'
      ctx.translate(0,texture.height)
      ctx.scale(1,-1)
      ctx.drawImage(texture,0,0)
      ctx.restore()
    }
    if (shade) { ctx.fillStyle='rgba(0,0,0,'+shade+')'; ctx.fill() }
  }
}

function download(name:string, data:string | Blob,type:string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data],{type}))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
}

export default function BuildingGenerator({onBack}:{onBack?:()=>void}) {
  const {openGenerator} = useAgentImageGenerator()
  const artInput = useRef<HTMLInputElement>(null)
  const [texture,setTexture] = useState<HTMLCanvasElement|null>(null)
  const {lang} = useLanguage()
  const tr = (en:string,zh:string,ja:string) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const [recipe,setRecipe] = useState<BuildingRecipe>(defaultBuildingRecipe)
  const [view,setView] = useState<View>('iso')
  const [error,setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const geometry = useMemo(() => buildGeometry(recipe),[recipe])
  useEffect(() => { if (canvas.current) paint(canvas.current,geometry,view,texture) },[geometry,view,texture])
  function update<K extends keyof BuildingRecipe>(key:K,value:BuildingRecipe[K]) {
    setRecipe(previous => ({...previous,[key]:value}))
  }
  async function decodeTexture(input: Blob) {
    if (input.size > 16*1024*1024) throw Error()
    const bitmap = await createImageBitmap(input)
    try {
      const target = document.createElement('canvas')
      const scale = Math.min(1,512/Math.max(bitmap.width,bitmap.height))
      target.width = Math.max(1,Math.round(bitmap.width*scale))
      target.height = Math.max(1,Math.round(bitmap.height*scale))
      const ctx = target.getContext('2d')
      if (!ctx) throw Error()
      ctx.fillStyle='white'
      ctx.fillRect(0,0,target.width,target.height)
      ctx.drawImage(bitmap,0,0,target.width,target.height)
      return target
    } finally { bitmap.close() }
  }
  async function applyTexture(input: File) {
    try { setTexture(await decodeTexture(input)); setError(''); return true }
    catch { setError(tr('Choose a readable image under 16 MB.','请选择 16 MB 以内的有效图片。','16 MB 以下の画像を選択してください。')); return false }
  }
  async function exportScene() {
    const scene = renderBuildingScene(recipe,!!texture)
    if (!texture) { download('settlement.tscn',scene,'text/plain'); return }
    try {
      const zip = new JSZip()
      zip.file('settlement.tscn',scene)
      zip.file('wall.png',texture.toDataURL('image/png').split(',')[1],{base64:true})
      download('settlement.zip',await zip.generateAsync({type:'blob'}),'application/zip')
      setError('')
    } catch { setError(tr('Could not package this scene.','场景打包失败。','シーンを書き出せませんでした。')) }
  }
  async function load(input: File | undefined) {
    if (!input) return
    try {
      if (input.size > 2*1024*1024) throw Error()
      const parsed = JSON.parse(await input.text())
      const next = readBuildingRecipe(parsed)
      let art = null
      if (parsed.wallTexture !== undefined) {
        if (typeof parsed.wallTexture !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(parsed.wallTexture)) throw Error()
        art = await decodeTexture(await (await fetch(parsed.wallTexture)).blob())
      }
      setTexture(art)
      setRecipe(next); setError('')
    } catch { setError(tr('Choose a valid local building recipe (.json).','请选择有效的本地建筑参数 JSON。','有効なローカル建物設定 JSON を選択してください。')) }
  }
  const labelStyle = {display:'grid',gap:5}
  const field = (key:'seed'|'count'|'width'|'depth'|'floors',label:string,min:number,max:number) =>
    <label style={labelStyle}>{label}<InputNumber aria-label={label} min={min} max={max} precision={0} value={recipe[key]} onChange={v => {if(typeof v==='number' && Number.isInteger(v) && v>=min && v<=max) update(key,v)}} /></label>
  const presets = [tr('Timber inn','木屋旅馆','木造の宿'),tr('Townhouse','联排住宅','町家'),tr('Pavilion','亭阁','楼閣')]
  const layoutLabels = [tr('Single building','单栋建筑','建物単体'),tr('Main street','沿路长镇','街道'),tr('Street grid','横纵街网','格子状'),tr('Staggered village','错落聚落','集落'),tr('Winding lane','自然曲径','曲がり道')]
  const roofLabels = [tr('Gabled','双坡','切妻'),tr('Flat','平顶','陸屋根'),tr('Pavilion','亭顶','宝形')]
  return <section style={{maxWidth:1100,margin:'0 auto',padding:'24px',width:'100%',boxSizing:'border-box'}}>
    {onBack && <Button onClick={onBack}>← {tr('Home','首页','ホーム')}</Button>}
    <h1>{tr('Building generator','建筑生成器','建物ジェネレーター')}</h1>
    <p>{tr('Build with original local geometry. The publisher’s Godot plugin and preset library are licensed separately.','使用本地原创几何模型生成建筑。官方 Godot 插件及预设库另行授权。','独自のローカル形状から生成します。公式 Godot プラグインとプリセット集には別途ライセンスが必要です。')} <a href="https://frameronin.com/building-generator" target="_blank" rel="noreferrer">{tr('Official showcase ↗','官方展示 ↗','公式紹介 ↗')}</a></p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,290px),1fr))',gap:24,alignItems:'start'}}>
      <div>
        <canvas aria-label={tr('Building preview','建筑预览','建物プレビュー')} width={800} height={540} ref={canvas} style={{width:'100%',borderRadius:8}}/>
        <Space wrap>{(['iso','front','top'] as const).map((v,i) => <Button key={v} aria-pressed={view===v} type={view===v?'primary':'default'} onClick={()=>setView(v)}>{[tr('Isometric','等距','等角'),tr('Front','正面','正面'),tr('Top','俯视','上面')][i]}</Button>)}</Space>
      </div>
      <div style={{display:'grid',gap:15}}>
        <Space wrap>{presets.map((name,i)=><Button key={name} onClick={()=>setRecipe(r=>({...r,...buildingPresets[i],seed:r.seed,count:r.count,layout:r.layout}))}>{name}</Button>)}</Space>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:12}}>
          <label style={labelStyle}>{tr('Layout','布局','配置')}<Select aria-label="Layout" value={recipe.layout} options={layouts.map((value,i)=>({value,label:layoutLabels[i]}))} onChange={v=>update('layout',v)} /></label>
          <label style={labelStyle}>{tr('Roof','屋顶','屋根')}<Select aria-label="Roof" value={recipe.roof} options={roofs.map((value,i)=>({value,label:roofLabels[i]}))} onChange={v=>update('roof',v)} /></label>
          {field('width',tr('Width (m)','宽度（米）','幅（m）'),4,14)}
          {field('depth',tr('Depth (m)','深度（米）','奥行（m）'),4,14)}
          {field('floors',tr('Floors','层数','階数'),1,5)}
          {field('seed',tr('Seed','种子','シード'),0,999999)}
          {recipe.layout!=='single' && field('count',tr('Buildings','建筑数量','建物数'),1,20)}
          {(['wall','tile'] as const).map(key=><label key={key} style={labelStyle}>{key==='wall'?tr('Wall color','墙体颜色','壁の色'):tr('Roof color','屋顶颜色','屋根の色')}<input type="color" value={recipe[key]} onChange={e=>update(key,e.target.value)} /></label>)}
        </div>
        <Space wrap>
          <Button onClick={()=>artInput.current?.click()}>{tr('Upload wall texture','上传墙面贴图','壁の画像を開く')}</Button>
          <Button onClick={()=>openGenerator({initialPrompt:'Create a square seamless architectural wall texture, evenly lit, straight-on, no doors or windows. Material: ',onUseImage:applyTexture})}>{tr('Generate wall texture','生成墙面贴图','壁の画像を生成')}</Button>
          {texture && <Button onClick={()=>setTexture(null)}>{tr('Remove texture','移除贴图','画像を外す')}</Button>}
          <input hidden ref={artInput} type="file" accept="image/*" onChange={e=>{const image=e.target.files?.[0];if(image) void applyTexture(image);e.target.value=''}}/>
        </Space>
        <Space wrap>
          <Button type="primary" onClick={()=>void exportScene()}>{tr('Export Godot scene','导出 Godot 场景','Godot シーンを書き出す')}</Button>
          <Button onClick={()=>download('building-recipe.json',JSON.stringify({...recipe,wallTexture:texture?.toDataURL()},null,2),'application/json')}>{tr('Save recipe','保存参数','設定を保存')}</Button>
          <Button onClick={()=>file.current?.click()}>{tr('Load recipe','读取参数','設定を開く')}</Button>
        </Space>
        <input hidden type="file" ref={file} accept=".json,application/json" onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/>
        {error && <div role="alert">{error}</div>}
        {texture && <small>{tr('Unzip both files together in your Godot project.','请将压缩包中的两个文件一同解压至 Godot 项目。','ZIP の両ファイルを Godot プロジェクトの同じフォルダーに展開します。')}</small>}
        <small>{tr('Place the .tscn in a Godot 4 project and drag it into a 3D level. Each building contains editable meshes, materials and solid exterior collision.','将 .tscn 放入 Godot 4 工程并拖入 3D 关卡。每栋建筑包含可编辑网格、材质和实体外壳碰撞。','生成した .tscn を Godot 4 プロジェクトに入れ、3D レベルに配置します。各建物には編集可能なメッシュ、マテリアル、外壁の衝突形状があります。')}</small>
      </div>
    </div>
  </section>
}

