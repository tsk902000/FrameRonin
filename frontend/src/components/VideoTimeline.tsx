import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import AgentImageGenerator from './AgentImageGenerator'
import { lengthOf, loadClip, loadSound, playTimeline, recordingType, release, still, validate, type Clip, type Effect, type Sound } from '../lib/videoTimeline'

export default function VideoTimeline({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const l = (en:string, zh:string, ja:string) => lang === 'en' ? en : lang === 'ja' ? ja : zh
  const [clips,setClips] = useState<Clip[]>([])
  const [selected,select] = useState('')
  const [sound,setSound] = useState<Sound | null>(null)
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
    void still(canvas.current,clips,time,() => valid).catch(e => {if(valid) report(e)})
    return () => {valid=false}
  },[clips,time,mode])
  function discard(source: Clip['source'] | HTMLAudioElement) {resources.current.delete(source); release(source)}
  function change(next: Clip[]) {
    try { validate(next); setClips(next); setTime(t => Math.min(t,lengthOf(next))); setError(''); return true }
    catch (e) { report(e); return false }
  }
  async function importFiles(files: File[], audio = false) {
    if (busy || importing.current || !files.length) return false
    importing.current=true; setMode('import'); setError('')
    const pending: Clip[] = []
    try {
      if (audio) {
        const next = await loadSound(files[0])
        if (!alive.current) {release(next.source); return false}
        resources.current.add(next.source); setSound(next)
        if (sound) discard(sound.source)
      } else {
        if (clips.length + files.length > 24) throw new Error('Maximum 24 clips.')
        for (const file of files) {
          const added = await loadClip(file)
          pending.push(added)
          // A long take can use the remaining timeline while retaining its full trim range.
          const available = 120 - lengthOf(clips) - lengthOf(pending.slice(0,-1))
          if (available >= 0.1) added.end = Math.min(added.end,available)
          validate([...clips,...pending])
          if (!alive.current) throw new Error('Editor closed.')
        }
        pending.forEach(c => resources.current.add(c.source))
        setClips([...clips,...pending]); select(pending[0].id); setTime(total)
      }
      return true
    } catch(e) {pending.forEach(c => release(c.source)); if (alive.current) report(e); return false}
    finally {importing.current=false; if (alive.current) setMode('idle')}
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
      const blob = await playTimeline(canvas.current,clips,sound,exporting || time >= total-0.01 ? 0 : time,controller.signal,setTime,exporting ? mime : undefined)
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
  const mediaInput = (audio:boolean) => <label>{audio ? l('Audio track','音轨','音声トラック') : l('Add clips','添加片段','クリップを追加')} <input type="file" disabled={busy} multiple={!audio}
    accept={audio ? 'audio/*' : 'video/*,image/png,image/jpeg,image/webp'} onChange={e => {
      const files=Array.from(e.target.files ?? []); e.target.value=''; void importFiles(files,audio)
    }}/></label>
  return <Card style={{maxWidth:980,margin:'16px auto'}}>
    <Flex vertical gap={12}>
      <Flex justify="space-between"><Typography.Title level={3} style={{margin:0}}>RoninCut · {l('Video Timeline','视频时间线','動画タイムライン')}</Typography.Title>
        {button('Back','返回','戻る',onBack)}</Flex>
      <Flex gap={12} wrap align="center">{mediaInput(false)}
        {button('Generate still','生成静帧','静止画を生成',()=>showGenerator(!generator),busy)}</Flex>
      {generator && <AgentImageGenerator initialPrompt="Create a cinematic still frame for a short film." onUseImage={file=>importFiles([file])}/>}
      <canvas ref={canvas} width={640} height={360} aria-label={l('Timeline preview','时间线预览','タイムラインプレビュー')} style={{width:'100%',maxWidth:640,background:'#111',alignSelf:'center'}}/>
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
        <label>{l('Caption','字幕','字幕')} <input maxLength={140} value={clip.caption} onChange={e=>patch({caption:e.target.value})}/></label>
        <label>{l('Effect','特效','エフェクト')} <select value={clip.effect} onChange={e=>patch({effect:e.target.value as Effect})}>
          <option value="none">{l('None','无','なし')}</option><option value="grayscale">{l('Grayscale','灰度','グレースケール')}</option><option value="sepia">{l('Sepia','怀旧','セピア')}</option></select></label>
      </Flex></fieldset>}
      <Flex gap={12} wrap align="center">{mediaInput(true)}
        {sound && <><span>{sound.name}</span><label>{l('Offset (s)','偏移（秒）','オフセット（秒）')} <InputNumber disabled={busy} value={sound.offset} min={0} max={120} step={0.1} onChange={v=>v!==null&&setSound({...sound,offset:v})}/></label>
        <label>{l('Volume','音量','音量')} <input type="range" min={0} max={1} step={0.01} value={sound.volume} disabled={busy} onChange={e=>setSound({...sound,volume:Number(e.target.value)})}/></label>
        {button('Remove audio','移除音轨','音声を削除',()=>{setSound(null);discard(sound.source)},busy)}</>}
      </Flex>
      <Flex gap={12} align="center"><Button type="primary" disabled={busy||!clips.length} onClick={()=>void play(true)}>
        {mime ? l('Export','导出','書き出し')+' '+format : l('Export video','导出视频','動画を書き出す')}</Button>
        {mode==='export'&&l('Rendering in real time. Keep this tab active.','正在实时渲染，请保持此页面在前台。','書き出し中はこのタブを開いたままにしてください。')}
        {mime&&format==='WebM'&&l('Your browser supports WebM export.','此浏览器支持 WebM 导出。','このブラウザーは WebM の書き出しに対応しています。')}</Flex>
      {error&&<Alert type="error" showIcon title={error}/>}
    </Flex>
  </Card>
}
