import { useEffect, useRef, useState } from 'react'
import { Button, Flex, InputNumber } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import {
  canParent, emptyRig, imagePart, poseAt, localPose, readRig, RIG_ROLES, RIG_SCALE_MAX, RIG_SCALE_MIN, rigFileBytes, rigImageBytes, rigPartLimit, worldPoses,
  type RigPart, type RigPose, type RigRole,
} from '../lib/rig'
import { bindAnatomy, bindRigPart, createPreset, presets, projectClips, selectRigClip, type MotionPreset } from '../lib/rigMotions'
import { exportRigGodot, exportRigSpine } from '../lib/skeletalExport'
import RigMaterialsPicker from './skeletalAnimator/RigMaterialsPicker'
import { fillRigCopy, RIG_PART_COPY, RIG_ROLE_LABELS } from './skeletalAnimator/rigPartCopy'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function SkeletalAnimator({ onBack, onOpenSkelForm }: { onBack: () => void; onOpenSkelForm?: () => void }) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => lang === 'zh' ? zh : lang === 'ja' ? ja : en
  const partCopy = RIG_PART_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [project, setProject] = useState(emptyRig)
  const [selected, select] = useState('')
  const [time, setTime] = useState(0)
  const [animate, setAnimate] = useState(false)
  const [playing, play] = useState(false)
  const [speed,setSpeed]=useState(1)
  const [preset,setPreset]=useState<MotionPreset>('idle')
  const [bones,setBones]=useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState('')
  const partInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const part = project.parts.find(p => p.id === selected)
  const pose = part && (animate ? poseAt(part, time) : part)
  const world = worldPoses(project.parts, animate ? time : null)
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const pointer = (svg: SVGSVGElement, x: number, y: number) => new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()!.inverse())
  const startTime = useRef(0)
  useEffect(() => {
    if (!playing) return
    const start = performance.now() - startTime.current * 1000 / speed
    let frame = 0
    const tick = (now: number) => {
      setTime(((now - start) * speed / 1000) % project.duration)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, project.duration, speed])

  async function run(fn: () => Promise<void>) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError('')
    try { await fn(); return true }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return false }
    finally { lock.current = false; setBusy(false) }
  }
  const latest = useRef(project)
  useEffect(() => { latest.current = project }, [project])
  function addFiles(files: File[]) {
    return run(async () => {
      const base = latest.current
      if (base.parts.length + files.length > rigPartLimit) throw Error(l('Maximum 32 parts', '最多 32 个部件', '最大32パーツ'))
      const parts = [...base.parts]
      let pixels = parts.reduce((n,p) => n + p.width*p.height, 0)
      let bytes = parts.reduce((total, part) => total + part.image.length, 0)
      for (const file of files) {
        const item = await imagePart(file, base, 16_777_216 - pixels)
        pixels += item.width * item.height
        bytes += item.image.length
        if (bytes > rigImageBytes) throw Error('Embedded images exceed 32 MiB')
        parts.push(item)
      }
      const next = { ...base, parts }
      readRig(JSON.stringify(next))
      setProject(next)
      select(parts.at(-1)?.id ?? '')
    })
  }
  function patch(changes: Partial<RigPart>) {
    setProject(p => ({ ...p, parts: p.parts.map(item => item.id === selected ? { ...item, ...changes } : item) }))
  }
  function order(step: number) {
    const parts = [...project.parts]
    const index = parts.findIndex(p => p.id === selected)
    if (!parts[index+step]) return
    ;[parts[index], parts[index+step]] = [parts[index+step], parts[index]]
    setProject({...project, parts})
  }
  const keyTime = Math.min(project.duration, Math.round(time * 100) / 100)
  function key(changes: Partial<RigPose>) {
    if (!part) return
    const current = poseAt(part, keyTime)
    const keys = part.keys.filter(k => k.time !== keyTime)
    if (keys.length >= 2000) { setError(l('Maximum 2000 keys per part', '每个部件最多 2000 个关键帧', '各パーツ最大2000キー')); return }
    keys.push({ ...current, ...changes, time: keyTime })
    patch({ keys: keys.sort((a,b) => a.time - b.time) })
    setTime(keyTime)
  }
  function number(label: string, value: number, min: number, max: number, update: (n: number) => void) {
    return <label key={label}>{label} <InputNumber aria-label={label} value={Number(value.toFixed(3))} min={min} max={max} onChange={n => { if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) update(n) }} /></label>
  }
  const keyLabel = l('Animate', '动画', 'アニメーション')
  const restLabel = l('Rest pose', '静止姿势', 'セットアップ')
  return <main style={{ maxWidth: 1180, margin: 'auto', padding: 18 }}>
    <Button onClick={onBack}>← {l('Back', '返回', '戻る')}</Button>
    {onOpenSkelForm && <Button onClick={onOpenSkelForm}>{l('Open SkelForm', '打开 SkelForm', 'SkelForm を開く')}</Button>}
    <h1>{l('Skeletal Animator', '骨骼动画', 'スケルタルアニメーター')}</h1>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
    <Flex gap={8} wrap>
      <Button onClick={() => partInput.current?.click()}>{l('Import parts', '导入部件', 'パーツを読み込む')}</Button>
      <Button onClick={() => openGenerator({ initialPrompt: 'One isolated character body part on a transparent background.', onUseImage: f => addFiles([f]) })}>{l('Generate part', '生成部件', 'パーツ生成')}</Button>
      <Button disabled={!project.parts.length || playing} onClick={() => {
        try { setProject(bindAnatomy(project)); setBones(true) } catch(e) { setError(String(e)) }
      }}>{l('Bind parts by filename','按文件名绑定部件','ファイル名からボーンを割り当て')}</Button>
      <label><input type="checkbox" checked={bones} onChange={e=>setBones(e.target.checked)}/>{l('Show bones','显示骨骼','ボーンを表示')}</label>
      <Button onClick={() => projectInput.current?.click()}>{l('Open project', '打开工程', 'プロジェクトを開く')}</Button>
      <Button onClick={() => download(new Blob([JSON.stringify(project)], { type: 'application/json' }), 'animation.rig.json')}>{l('Save project', '保存工程', 'プロジェクトを保存')}</Button>
      {([['Godot', exportRigGodot], ['Spine 4.2', exportRigSpine]] as const).map(([label, fn]) => <Button key={label} disabled={!part && !project.parts.length} onClick={() => void run(async () => download(await fn(project), 'animation-' + label.split(' ')[0].toLowerCase() + '.zip'))}>{label} ZIP</Button>)}
    </Flex>
    <RigMaterialsPicker lang={lang} disabled={busy} onImport={files => void addFiles(files)} onError={setError} />
    <input ref={partInput} aria-label="Part images" hidden type="file" multiple accept="image/png,image/webp,image/jpeg" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) void addFiles(files) }} />
    <input ref={projectInput} aria-label="Rig project" hidden type="file" accept=".json" onChange={e => {
      const file = e.target.files?.[0]; e.target.value = ''
      if (file) void run(async () => {
        if (file.size > rigFileBytes) throw Error(l('Project exceeds 48 MiB', '工程超过 48 MiB', 'プロジェクトが48 MiBを超えています'))
        const next = readRig(await file.text())
        for (const p of next.parts) { const img = new Image(); img.src = p.image; await img.decode() }
        play(false); setTime(0); setAnimate(false); select(next.parts[0]?.id ?? ''); setProject(next)
      })
    }} />
    <Flex gap={20} wrap style={{ marginTop: 16 }} align="start">
      <svg aria-label={l('Pose preview', '姿势预览', 'ポーズプレビュー')} viewBox={'0 0 ' + project.width + ' ' + project.height} style={{ flex: '2 1 340px', minWidth: 0, width: '100%', height: 420, background: '#30343b', touchAction:'none' }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onPointerMove={e => {
          if (!part || drag.current?.id !== part.id || !e.buttons || playing || busy) return
          const pt = pointer(e.currentTarget,e.clientX,e.clientY)
          const pos = localPose({ x:pt.x+drag.current.dx, y:pt.y+drag.current.dy, rotation:0 }, part.parentId ? world.get(part.parentId) : undefined)
          const offset = { x:Math.max(-65536,Math.min(65536,Math.round(pos.x))), y:Math.max(-65536,Math.min(65536,Math.round(pos.y))) }
          if (animate) key(offset); else patch(offset)
        }}>
        {project.parts.filter(p => p.visible !== false).map(p => { const w = world.get(p.id)!; return <g key={p.id} data-rig-part={p.name}
          transform={`translate(${w.x} ${w.y}) rotate(${w.rotation}) scale(${w.scaleX ?? 1} ${w.scaleY ?? 1})`} onPointerDown={e => {
          if (playing || busy) return
          const svg = e.currentTarget.ownerSVGElement!
          const pt = pointer(svg,e.clientX,e.clientY)
          drag.current = {id:p.id, dx:w.x-pt.x, dy:w.y-pt.y}
          svg.setPointerCapture(e.pointerId)
          select(p.id)
        }}>
          <image href={p.image} x={-p.pivotX} y={-p.pivotY} width={p.width} height={p.height} style={{ imageRendering: 'pixelated' }} />
        </g> })}
        {bones && project.parts.map(p => {
          const w=world.get(p.id)!, parent=p.parentId?world.get(p.parentId):undefined
          return <g key={p.id} pointerEvents="none">{parent&&<line x1={parent.x} y1={parent.y} x2={w.x} y2={w.y} stroke="#69cbff" strokeWidth={2}/>}
            <circle cx={w.x} cy={w.y} r={3} fill="#69cbff"/></g>
        })}
        {part && !playing && <circle cx={world.get(part.id)!.x} cy={world.get(part.id)!.y} r={3} fill="#ffbf38" stroke="#171717" pointerEvents="none" />}
      </svg>
      <section style={{ flex: '1 1 280px' }}>
      <Flex gap={8} wrap>{number(l('Canvas width', '画布宽', 'キャンバス幅'), project.width, 1, 4096, n => setProject(p => ({ ...p, width: Math.round(n) })))}
      {number(l('Canvas height', '画布高', 'キャンバス高'), project.height, 1, 4096, n => setProject(p => ({ ...p, height: Math.round(n) })))}</Flex>
      <h2>{l('Parts', '部件', 'パーツ')}</h2>
      {!part && <p>{l('Import transparent images in back-to-front order.', '按从后到前的顺序导入透明图片。', '奥から手前の順に透明画像を追加します。')}</p>}
      <Flex gap={6} wrap>{project.parts.map(p => <Button key={p.id} type={p.id === selected ? 'primary' : 'default'} onClick={() => select(p.id)}>{p.name}</Button>)}</Flex>
      {part && pose && <fieldset disabled={playing} style={{ marginTop: 12 }}>
        <legend>{animate ? keyLabel : restLabel}</legend>
        <label>{l('Part name','部件名称','パーツ名')} <input maxLength={128} value={part.name} onChange={e => patch({name:e.target.value})} /></label>
        <Flex gap={6} wrap style={{ margin:'8px 0' }}>
          <Button disabled={project.parts[0] === part} onClick={() => order(-1)}>{l('Send backward','后移一层','背面へ')}</Button>
          <Button disabled={project.parts.at(-1) === part} onClick={() => order(1)}>{l('Bring forward','前移一层','前面へ')}</Button>
          <Button disabled={project.parts.some(p => p.parentId === part.id)} title={l('Detach child parts first','请先解除子部件绑定','先に子パーツを切り離します')} onClick={() => {
            const parts = project.parts.filter(p => p.id !== part.id)
            setProject({...project,parts,clips:project.clips?.map(clip=>({...clip,tracks:Object.fromEntries(Object.entries(clip.tracks).filter(([id])=>id!==part.id))}))}); select(parts.at(-1)?.id ?? '')
          }}>{l('Remove part','移除部件','パーツ削除')}</Button>
        </Flex>
        <label>{l('Parent', '父关节', '親関節')} <select aria-label={l('Parent','父关节','親関節')} value={part.parentId ?? ''} disabled={animate} onChange={e => { try { setProject(bindRigPart(project,part.id,e.target.value || null)) } catch (e) { setError(String(e)) } }}>
          <option value="">{l('Scene root', '场景根节点', 'ルート')}</option>
          {project.parts.filter(p => canParent(project.parts, part.id, p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <Flex gap={10} wrap align="center" style={{ marginTop: 8 }}>
          <label>{partCopy.role} <select aria-label={partCopy.role} value={part.role ?? 'unknown'}
            onChange={e => patch({ role: e.target.value as RigRole })}>
            {RIG_ROLES.map(role => <option key={role} value={role}>{RIG_ROLE_LABELS[lang][role]}</option>)}</select></label>
          <label><input type="checkbox" checked={part.visible !== false} onChange={e => patch({ visible: e.target.checked })} /> {partCopy.visible}</label>
        </Flex>
        <Flex gap={10} wrap style={{ marginTop: 12 }}>
        {!animate && <>{number(l('Pivot X', '枢轴 X', '支点 X'), part.pivotX, 0, part.width, n => patch({ pivotX: n }))}
        {number(l('Pivot Y', '枢轴 Y', '支点 Y'), part.pivotY, 0, part.height, n => patch({ pivotY: n }))}</>}
        {(['x','y','rotation'] as const).map(k => number(k === 'rotation' ? l('Rotation °', '旋转 °', '回転 °') : k.toUpperCase(), pose[k], k === 'rotation' ? -36000 : -65536, k === 'rotation' ? 36000 : 65536, n => animate ? key({ [k]: n }) : patch({ [k]: n })))}
        {(['scaleX','scaleY'] as const).map(k => number(partCopy[k], pose[k] ?? 1, RIG_SCALE_MIN, RIG_SCALE_MAX, n => animate ? key({ [k]: n }) : patch({ [k]: n })))}
        </Flex>
        <output data-testid="spine-pose-readout" style={{ display: 'block', marginTop: 8 }}>{fillRigCopy(partCopy.poseOffset, {
          x: (pose.x - part.x).toFixed(1), y: (pose.y - part.y).toFixed(1), rotation: (pose.rotation - part.rotation).toFixed(1),
        })}</output>
      </fieldset>}
      </section>
    </Flex>
    <h2>{l('Timeline', '时间线', 'タイムライン')}</h2>
    <Flex gap={8} wrap align="center">
      <label>{l('Motion preset','预设动作','モーションプリセット')} <select aria-label={l('Motion preset','预设动作','モーションプリセット')} value={preset} onChange={e=>setPreset(e.target.value as MotionPreset)}>
        {presets.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
      <Button disabled={!part||playing} onClick={()=>{try {setProject(createPreset(project,preset));setTime(0);setAnimate(true)}catch(e){setError(String(e))}}}>{l('Add preset animation','添加预设动画','プリセットアニメを追加')}</Button>
      <label>{l('Current animation','当前动画','現在のアニメーション')} <select aria-label={l('Current animation','当前动画','現在のアニメーション')} value={project.activeClip??'motion'} onChange={e=>{
        const clip=projectClips(project).find(c=>c.name===e.target.value)!
        play(false);setTime(0);setAnimate(true);setProject(selectRigClip(project,clip))
      }}>{projectClips(project).map(clip=><option key={clip.name}>{clip.name}</option>)}</select></label>
      {number(l('Preview speed','预览倍速','再生速度'),speed,0.1,4,n=>{startTime.current=time;setSpeed(n)})}
      <Button type={!animate ? 'primary' : 'default'} onClick={() => { play(false); setAnimate(false) }}>{restLabel}</Button>
      <Button type={animate ? 'primary' : 'default'} onClick={() => setAnimate(true)}>{keyLabel}</Button>
      <Button disabled={!project.parts.length} onClick={() => { startTime.current = time; setAnimate(true); play(!playing) }}>{playing ? l('Pause', '暂停', '一時停止') : l('Play', '播放', '再生')}</Button>
      {number(l('Duration (s)', '时长（秒）', '長さ（秒）'), project.duration, Math.max(0.1, ...project.parts.map(p => p.keys.at(-1)?.time ?? 0)), 60, n => { play(false); setTime(Math.min(time,n)); setProject(p => ({ ...p, duration:n })) })}
      <output>{time.toFixed(2)} s</output>
    </Flex>
    <input type="range" aria-label={l('Timeline time', '时间线位置', '再生位置')} step="0.01" min="0" max={project.duration} value={time} style={{ width: '100%' }} onChange={e => { play(false); setAnimate(true); setTime(Number(e.target.value)) }} />
    <Flex gap={8} wrap><Button disabled={!part || playing} onClick={() => { setAnimate(true); key({}) }}>{l('Set key', '设置关键帧', 'キーを設定')}</Button>
    <Button disabled={playing || !part?.keys.some(k => k.time === keyTime)} onClick={() => part && patch({ keys: part.keys.filter(k => k.time !== keyTime) })}>{l('Remove key', '删除关键帧', 'キー削除')}</Button>
    {part?.keys.map(k => <Button key={k.time} onClick={() => { play(false); setAnimate(true); setTime(k.time) }}>◆ {k.time.toFixed(2)} s</Button>)}</Flex>
    </fieldset>
  </main>
}
