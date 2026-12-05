import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import AgentImageGenerator from './AgentImageGenerator'
import { openTimeline, saveTimeline, resolutions } from '../lib/videoProject'
import { lengthOf, loadClip, loadSound, playTimeline, recordingType, release, still, validate, type Clip, type Effect, type Sound, type Title, type Overlay } from '../lib/videoTimeline'

export default function VideoTimeline({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const l = (en:string, zh:string, ja:string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const [clips,setClips] = useState<Clip[]>([])
  const [selected,select] = useState('')
  const [sound,setSound] = useState<Sound | null>(null)
  const [voiceover,setVoiceover] = useState<Sound | null>(null)
  const [width,setWidth] = useState(640)
  const [titles,setTitles] = useState<Title[]>([])
  const [overlays,setOverlays] = useState<Overlay[]>([])
  const [time,setTime] = useState(0)
  const [mode,setMode] = useState<'idle' | 'import' | 'preview' | 'export'>('idle')
  const [error,setError] = useState('')
  const [generator,showGenerator] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const run = useRef<AbortController | null>(null)
  const resources = useRef(new Set<Clip['source'] | HTMLAudioElement>())
  const alive = useRef(false)
  const importing = useRef(false)
  const index = clips.findIndex(c => c.id === selected), clip = clips[index]
  const total = lengthOf(clips), busy = mode !== 'idle'
  const mime = recordingType()
  const format = mime?.startsWith('video/mp4') ? 'MP4' : 'WebM'
  function report(e: unknown) { setError(e instanceof Error ? e.message : String(e)) }
  useEffect(() => {
    alive.current = true
    const pool = resources.current
    return () => {alive.current = false; run.current?.abort(); pool.forEach(release); pool.clear()}
  },[])
  useEffect(() => {
    if (mode !== 'idle' || !canvas.current) return
    let valid = true
    void still(canvas.current,clips,time,() => valid,titles,overlays).catch(e => {if(valid) report(e)})
    return () => {valid=false}
  },[clips,time,mode,titles,width,overlays])
  function discard(source: Clip['source'] | HTMLAudioElement) {resources.current.delete(source); release(source)}
  function change(next: Clip[]) {
    try { validate(next,overlays); setClips(next); setTime(t => Math.min(t,lengthOf(next))); setError(''); return true }
    catch (e) { report(e); return false }
  }
  async function importFiles(files: File[], target: 'clips'|'music'|'voiceover'|'overlays' = 'clips') {
    if (busy || importing.current || !files.length) return false
    importing.current=true; setMode('import'); setError('')
    const pending: Clip[] = []
    try {
      if (target==='music' || target==='voiceover') {
        const previous = target==='music' ? sound : voiceover
        const next = await loadSound(files[0])
        if (!alive.current) {release(next.source); return false}
        resources.current.add(next.source)
        if (target==='music') setSound(next); else setVoiceover(next)
        if (previous) discard(previous.source)
      } else if (target==='overlays') {
        if (!clips.length || overlays.length+files.length>8) throw new Error('Add a base clip first. Maximum 8 overlays.')
        const next = [...overlays]
        const start = Math.max(0,Math.min(time,total-0.1))
        for (const file of files) {
          const asset = await loadClip(file)
          pending.push(asset)
          next.push({...asset,start,end:Math.min(total,start+asset.end),x:50,y:50,size:40})
          validate(clips,next)
          if (!alive.current) throw new Error('Editor closed.')
        }
        pending.forEach(o=>resources.current.add(o.source))
        setOverlays(next); setTime(start)
      } else {
        if (clips.length + files.length > 24) throw new Error('Maximum 24 clips.')
        for (const file of files) {
          const added = await loadClip(file)
          pending.push(added)
          // A long take can use the remaining timeline while retaining its full trim range.
          const available = 120 - lengthOf(clips) - lengthOf(pending.slice(0,-1))
          if (available >= 0.1) added.end = Math.min(added.end,available)
          validate([...clips,...pending],overlays)
          if (!alive.current) throw new Error('Editor closed.')
        }
        pending.forEach(c => resources.current.add(c.source))
        setClips([...clips,...pending]); select(pending[0].id); setTime(total)
      }
      return true
    } catch(e) {pending.forEach(c => release(c.source)); if (alive.current) report(e); return false}
    finally {importing.current=false; if (alive.current) setMode('idle')}
  }
  async function open(file: File) {
    if (busy || importing.current) return
    importing.current=true; setMode('import'); setError('')
    try {
      const project=await openTimeline(file)
      const sources=[...[...project.clips,...project.overlays].map(c=>c.source),...[project.sound,project.voiceover].flatMap(track=>track?[track.source]:[])]
      if (!alive.current) { sources.forEach(release); return }
      resources.current.forEach(release); resources.current.clear()
      sources.forEach(s=>resources.current.add(s))
      setClips(project.clips); select(project.clips[0]?.id ?? ''); setTime(0)
      setTitles(project.titles); setWidth(project.width); setSound(project.sound); setVoiceover(project.voiceover); setOverlays(project.overlays)
    } catch(e) { if(alive.current) report(e) }
    finally { importing.current=false; if(alive.current) setMode('idle') }
  }
  function save() {
    const url=URL.createObjectURL(saveTimeline(clips,sound,titles,width,overlays,voiceover))
    const a=document.createElement('a')
    a.download='timeline.ronincut'; a.href=url; a.click()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  function editTitle(id:string, update:Partial<Title>) {
    setTitles(current=>current.map(t=>t.id===id?{...t,...update}:t))
  }
  function editOverlay(id:string,update:Partial<Overlay>) {
    const next=overlays.map(o=>o.id===id?{...o,...update}:o)
    try { validate(clips,next); setOverlays(next); setError('') } catch(e) { report(e) }
  }
  function moveOverlay(index:number,by:number) {
    const next=[...overlays]
    next.splice(index+by,0,...next.splice(index,1))
    setOverlays(next)
  }
  function patch(update: Partial<Clip>) { change(clips.map(c => c.id===selected ? {...c,...update} : c)) }
  function move(by: number) {
    const next = [...clips]
    const clipOffset = time - lengthOf(clips.slice(0,index))
    const position = clipOffset >= 0 && clipOffset < clip.end - clip.start ? clipOffset : 0
    next.splice(index,1); next.splice(index+by,0,clip)
    if (change(next)) setTime(lengthOf(next.slice(0,index+by)) + position)
  }
  async function play(exporting: boolean) {
    if (busy || !canvas.current) return
    if (exporting && !mime) {setError(l('This browser cannot encode video.','此浏览器无法编码视频。','このブラウザーは動画をエンコードできません。')); return}
    const controller = new AbortController()
    run.current=controller; setMode(exporting ? 'export' : 'preview'); setError('')
    try {
      const blob = await playTimeline(canvas.current,clips,sound,exporting || time >= total-0.01 ? 0 : time,controller.signal,setTime,exporting ? mime : undefined,titles,overlays,voiceover)
      if (blob && alive.current && !controller.signal.aborted) {
        const a = document.createElement('a')
        a.href=URL.createObjectURL(blob); a.download='ronincut.'+format.toLowerCase(); a.click()
        setTimeout(() => URL.revokeObjectURL(a.href),60000)
      }
    } catch(e) {if (!controller.signal.aborted && alive.current) report(e)}
    finally {run.current=null; if (alive.current) setMode('idle')}
  }
  const button = (en:string,zh:string,ja:string,fn:()=>void,disabled=false) =>
    <Button disabled={disabled} onClick={fn}>{l(en,zh,ja)}</Button>
  function audioTrack(role:'music'|'voiceover', label:string, track:Sound|null, update:(track:Sound|null)=>void) {
    return <fieldset disabled={busy}><legend>{label}</legend><Flex gap={12} wrap align="center">
      <label>{label} <input type="file" accept="audio/*" onChange={e=>{
        const files=Array.from(e.target.files??[]); e.target.value=''; void importFiles(files,role)
      }}/></label>
      {track && <><span>{track.name}</span><label>{l('Offset (s)','偏移（秒）','オフセット（秒）')} <InputNumber disabled={busy} value={track.offset} min={0} max={120} step={0.1} onChange={v=>v!==null&&v>=0&&v<=120&&update({...track,offset:v})}/></label>
        <label>{l('Volume','音量','音量')} <input type="range" min={0} max={1} step={0.01} value={track.volume} onChange={e=>update({...track,volume:Number(e.target.value)})}/></label>
        {button('Remove audio','移除音轨','音声を削除',()=>{update(null);discard(track.source)},busy)}</>}
    </Flex></fieldset>
  }
  return <Card style={{maxWidth:980,margin:'16px auto'}}>
    <Flex vertical gap={12}>
      <Flex justify="space-between"><Typography.Title level={3} style={{margin:0}}>RoninCut · {l('Video Timeline','视频时间线','動画タイムライン')}</Typography.Title>
        {button('Back','返回','戻る',onBack)}</Flex>
      <Flex gap={12} wrap align="center">
        {button('Save project','保存项目','プロジェクトを保存',save,busy||(!clips.length&&!overlays.length))}
        <label>{l('Open project','打开项目','プロジェクトを開く')} <input type="file" disabled={busy} accept=".ronincut" onChange={e=>{const f=e.target.files?.[0]; e.target.value=''; if(f) void open(f)}}/></label>
      </Flex>
      <Flex gap={12} wrap align="center"><label>{l('Add clips','添加片段','クリップを追加')} <input type="file" disabled={busy} multiple accept="video/*,image/png,image/jpeg,image/webp" onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void importFiles(files)}}/></label>
        {button('Generate still','生成静帧','静止画を生成',()=>showGenerator(!generator),busy)}</Flex>
      {generator && <AgentImageGenerator initialPrompt="Create a cinematic still frame for a short film." onUseImage={file=>importFiles([file])}/>}
      <canvas ref={canvas} width={width} height={width*9/16} aria-label={l('Timeline preview','时间线预览','タイムラインプレビュー')} style={{width:'100%',maxWidth:640,background:'#111',alignSelf:'center'}}/>
      <Flex align="center" gap={10}>
        {mode==='preview'||mode==='export' ? button('Stop','停止','停止',()=>run.current?.abort()) :
          button('Play','播放','再生',()=>void play(false),busy||!clips.length)}
        <input aria-label={l('Playhead','播放位置','再生位置')} type="range" min={0} max={total} step={0.01} value={time} disabled={busy||!clips.length}
          style={{flex:1}} onChange={e=>setTime(Number(e.target.value))}/>
        <output>{time.toFixed(2)} / {total.toFixed(2)} s</output>
      </Flex>
      <Flex gap={6} wrap>{clips.map((c,i)=><Button key={c.id} type={c.id===selected?'primary':'default'} disabled={busy}
        onClick={()=>{select(c.id);setTime(lengthOf(clips.slice(0,i)))}}>{i+1}. {c.name}</Button>)}</Flex>
      {clip && <fieldset disabled={busy}><legend>{clip.name}</legend><Flex gap={10} align="center" wrap>
        {button('Earlier','前移','前へ',()=>move(-1),busy||index===0)}
        {button('Later','后移','後へ',()=>move(1),busy||index===clips.length-1)}
        {button('Remove clip','移除片段','クリップを削除',()=>{const next=clips.filter(c=>c!==clip);change(next);select(next[Math.min(index,next.length-1)]?.id??'');discard(clip.source)},busy)}
        <label>{l('In (s)','入点（秒）','開始（秒）')} <InputNumber disabled={busy} value={clip.start} min={0} max={clip.end-0.1} step={0.1} onChange={v=>v!==null&&patch({start:v})}/></label>
        <label>{l('Out (s)','出点（秒）','終了（秒）')} <InputNumber disabled={busy} value={clip.end} min={clip.start+0.1} max={clip.duration} step={0.1} onChange={v=>v!==null&&patch({end:v})}/></label>
        {index>0 && <label><input type="checkbox" checked={clip.transition} onChange={e=>patch({transition:e.target.checked})}/>{l('Fade through black','淡至黑色转场','黒を介してフェード')}</label>}
        <label>{l('Caption','字幕','字幕')} <input maxLength={140} value={clip.caption} onChange={e=>patch({caption:e.target.value})}/></label>
        <label>{l('Effect','特效','エフェクト')} <select value={clip.effect} onChange={e=>patch({effect:e.target.value as Effect})}>
          <option value="none">{l('None','无','なし')}</option><option value="grayscale">{l('Grayscale','灰度','グレースケール')}</option><option value="sepia">{l('Sepia','怀旧','セピア')}</option></select></label>
      </Flex></fieldset>}
      <fieldset disabled={busy}><legend>{l('Visual overlays','画中画图层','映像レイヤー')}</legend>
        <label>{l('Add overlay images or videos','添加图像或视频图层','画像・動画レイヤーを追加')} <input type="file" multiple accept="video/*,image/png,image/jpeg,image/webp" disabled={busy||!clips.length||overlays.length>=8}
          onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void importFiles(files,'overlays')}}/></label>
        {overlays.length>0 && <p>{l('Layers are listed from back to front. Overlay videos play silently.','图层从后向前排列。视频图层静音播放。','レイヤーは背面から前面の順です。動画レイヤーは無音で再生します。')}</p>}
        {overlays.map((o,i)=><fieldset key={o.id}><legend>{i+1}. {o.name}</legend><Flex gap={10} wrap align="center">
          <label>{l('Layer start (s)','图层开始（秒）','レイヤー開始（秒）')} <InputNumber value={o.start} step={0.1} min={0} max={119.9}
            onChange={v=>v!==null&&editOverlay(o.id,{start:v,end:Math.min(120,v+o.end-o.start)})}/></label>
          <label>{l('Layer end (s)','图层结束（秒）','レイヤー終了（秒）')} <InputNumber value={o.end} step={0.1} min={o.start+0.1} max={Math.min(120,o.start+o.duration)}
            onChange={v=>v!==null&&editOverlay(o.id,{end:v})}/></label>
          {(['x','y','size'] as const).map((key,k)=><label key={key}>{[l('Horizontal position (%)','水平位置（%）','水平位置（%）'),l('Vertical position (%)','垂直位置（%）','垂直位置（%）'),l('Layer size (%)','图层大小（%）','レイヤーサイズ（%）')][k]} <InputNumber
            min={key==='size'?1:0} max={100} step={1} value={o[key]} onChange={v=>v!==null&&editOverlay(o.id,{[key]:v})}/></label>)}
          {button('Bring forward','上移一层','前面へ',()=>moveOverlay(i,1),busy||i===overlays.length-1)}
          {button('Send backward','下移一层','背面へ',()=>moveOverlay(i,-1),busy||i===0)}
          {button('Remove overlay','移除图层','レイヤーを削除',()=>{setOverlays(overlays.filter(layer=>layer.id!==o.id));discard(o.source)},busy)}
        </Flex></fieldset>)}
      </fieldset>
      <fieldset disabled={busy}><legend>{l('Text track','文字轨道','テキストトラック')}</legend>
        {titles.map(t=><Flex key={t.id} gap={8} wrap align="center">
          <label>{l('Overlay text','叠加文字','重ねる文字')} <input value={t.text} maxLength={140} onChange={e=>editTitle(t.id,{text:e.target.value})}/></label>
          <label>{l('Start (s)','开始（秒）','開始（秒）')} <InputNumber min={0} max={t.end-0.01} value={t.start} step={0.1} onChange={v=>v!==null&&v>=0&&v<t.end&&editTitle(t.id,{start:v})}/></label>
          <label>{l('End (s)','结束（秒）','終了（秒）')} <InputNumber min={t.start+0.01} max={120} value={t.end} step={0.1} onChange={v=>v!==null&&v>t.start&&v<=120&&editTitle(t.id,{end:v})}/></label>
          {button('Remove title','移除文字','文字を削除',()=>setTitles(titles.filter(item=>item.id!==t.id)),busy)}
        </Flex>)}
        {button('Add title','添加文字','文字を追加',()=>{const start=Math.max(0,Math.min(time,total-0.1)); setTitles([...titles,{id:crypto.randomUUID(),text:l('Title','标题','タイトル'),start,end:Math.min(total,start+3)}])},busy||!clips.length||titles.length>=32)}
      </fieldset>
      {audioTrack('music',l('Music','音乐','音楽'),sound,setSound)}
      {audioTrack('voiceover',l('Voiceover','配音','ナレーション'),voiceover,setVoiceover)}
      <Flex gap={12} align="center" wrap><label>{l('Resolution','分辨率','解像度')} <select disabled={busy} value={width} onChange={e=>setWidth(+e.target.value)}>{resolutions.map(w=><option key={w} value={w}>{w} × {w*9/16}</option>)}</select></label><Button type="primary" disabled={busy||!clips.length} onClick={()=>void play(true)}>
        {mime ? l('Export','导出','書き出し')+' '+format : l('Export video','导出视频','動画を書き出す')}</Button>
        {mode==='export'&&l('Rendering in real time. Keep this tab active.','正在实时渲染，请保持此页面在前台。','書き出し中はこのタブを開いたままにしてください。')}
        {mime&&format==='WebM'&&l('Your browser supports WebM export.','此浏览器支持 WebM 导出。','このブラウザーは WebM の書き出しに対応しています。')}</Flex>
      {error&&<Alert type="error" showIcon title={error}/>}
    </Flex>
  </Card>
}
