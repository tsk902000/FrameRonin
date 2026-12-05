import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, Modal, Space } from 'antd'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { battlerPrompt, battlerRows, prepareBattler } from '../lib/rpgBattler'

const labels = {
  en: ['Side-view battler', 'Describe the actor', 'Character reference (optional)', 'Generate battler', 'Import a sheet', 'Original image', 'Export PNG', 'Review the poses in grid order, then save the PNG in img/sv_actors/.', 'Each cell must contain an actor on a transparent background.', 'Use a 3:2 sheet arranged in 9 columns and 6 rows.', 'Could not read this image.', 'Show motion order', 'Use a PNG, JPEG or WebP reference up to 8 MiB.'],
  zh: ['侧视战斗角色', '描述角色', '角色参考图（可选）', '生成战斗角色', '导入图集', '原始图像', '导出 PNG', '按网格顺序检查姿势，然后将 PNG 保存到 img/sv_actors/。', '每格需包含角色并保留透明背景。', '请使用 3:2 比例、9 列 6 行的图集。', '无法读取此图像。', '查看动作顺序', '请选择不超过 8 MiB 的 PNG、JPEG 或 WebP 参考图。'],
  ja: ['サイドビュー戦闘キャラ', 'キャラクターの説明', '参考画像（任意）', '戦闘キャラを生成', 'シートを読み込む', '元の画像', 'PNG 書き出し', '各コマのポーズを確認し、PNG を img/sv_actors/ に保存してください。', '各コマにキャラクターと透明な背景が必要です。', '9 列 6 行、縦横比 3:2（横:縦）のシートを選んでください。', '画像を読み込めません。', 'モーションの順番', '8 MiB 以下の PNG、JPEG、WebP を選んでください。'],
}
function useObjectUrlCleanup(url?: string) {
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
}
export default function RpgBattlerStudio() {
  const { lang } = useLanguage()
  const l = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [variant, setVariant] = useState('')
  const [motion,setMotion]=useState(0)
  const [frame,setFrame]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [fps,setFps]=useState(6)
  const row=Math.floor(motion/3), col=(motion%3)*3+frame
  useEffect(()=>{
    if(!playing||!variant)return
    const timer=window.setInterval(()=>setFrame(v=>(v+1)%3),1000/fps)
    return ()=>window.clearInterval(timer)
  },[fps,playing,variant])
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState<File>()
  const [clearBackground, setClearBackground] = useState(true)
  const [rejected, setRejected] = useState<{ file: File; url: string }>()
  const rejectedUrl = rejected?.url

  const [result, setResult] = useState<{ width: number; height: number; file: File; original: string; atlas: string }>()
  const [error, setError] = useState('')
  const ticket = useRef(0)
  const raw = result?.file
  const original = result?.original
  const atlas = result?.atlas
  useObjectUrlCleanup(original)
  useObjectUrlCleanup(atlas)
  useObjectUrlCleanup(rejectedUrl)

  async function accept(file: File, repair?: { clearBackground: boolean }) {
    const current = ++ticket.current
    setRejected(undefined)
    setError('')
    try {
      const sheet = await prepareBattler(file, repair)
      if (current === ticket.current) {
        setResult({ width: sheet.width, height: sheet.height, file, original: URL.createObjectURL(file), atlas: URL.createObjectURL(sheet.png) })
      }
    } catch (e) {
      if (current === ticket.current) {
        setRejected({ file, url: URL.createObjectURL(file) })
        setError(e instanceof Error ? e.message : 'PNG')
      }
    }
  }

  return <>
    {['V3A', 'V3B'].map(version => (
      <Button key={version} type="primary" size="small" title={l[0]} onClick={() => setVariant(version)}>
        {version}
      </Button>
    ))}
    <Modal open={!!variant} title={'RPG Maker ' + variant + ' · ' + l[0]} onCancel={() => setVariant('')} footer={null} width={680}>
      <Flex vertical gap={12}>
        <div>MV / MZ · 576 × 384 px · 9 × 6 · 64 × 64 px</div>
        <Input.TextArea aria-label={l[1]} placeholder={l[1]} value={description} onChange={e => setDescription(e.target.value)} />
        <label>{l[2]} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0]
          if (file && (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)) {
            e.target.value = ''
            setReference(undefined)
            setError('reference')
          } else {
            setReference(file)
            setError(current => current === 'reference' ? '' : current)
          }
        }} /></label>
        <Space wrap>
          <Button type="primary" onClick={() => openGenerator({
            title: 'RPG Maker ' + variant, initialPrompt: battlerPrompt(description), referenceImage: reference, onUseImage: accept,
          })}>{l[3]}</Button>
          <label>{l[4]} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void accept(file)
          }} /></label>
        </Space>
        <details><summary>{l[11]}</summary><ol>{battlerRows.map(row => <li key={row[0]}>{row.join(' · ')}</li>)}</ol></details>
        {error && <Alert type="warning" title={error === 'reference' ? l[12] : error === '3:2' ? l[9] : error.startsWith('empty:') ? l[8] + ' (row,col) ' + error.slice(6) : error === 'alpha' ? l[8] : l[10]} />}
        {rejected && (error === '3:2' || error === 'alpha' || error.startsWith('empty:')) && <Flex vertical gap={6}>
          <Checkbox checked={clearBackground} onChange={e => setClearBackground(e.target.checked)}>
            {{en: 'Remove solid edge background', zh: '移除边缘相连的纯色背景', ja: '端につながる単色背景を除去'}[lang]}
          </Checkbox>
          <Button onClick={() => void accept(rejected.file, { clearBackground })}>
            {{en: 'Fit to 9×6 grid', zh: '适配 9×6 网格', ja: '9×6 グリッドに合わせる'}[lang]}
          </Button>
        </Flex>}
        {result && atlas && <>
          <Flex gap={8} align="center" wrap="wrap">
            <label>{lang==='en'?'Motion preview':lang==='zh'?'动作预览':'モーション確認'} <select aria-label={lang==='en'?'Motion preview':lang==='zh'?'动作预览':'モーション確認'} value={motion} onChange={e=>{setMotion(Number(e.target.value));setFrame(0)}}>
              {battlerRows.flat().map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label>
            <label>FPS <input type="number" min={1} max={30} value={fps} onChange={e=>setFps(Math.max(1,Math.min(30,Math.round(Number(e.target.value)))))}/></label>
            <Button onClick={()=>setPlaying(!playing)}>{playing?{en:'Pause',zh:'暂停',ja:'一時停止'}[lang]:{en:'Play motion',zh:'播放动作',ja:'モーション再生'}[lang]}</Button>
            <svg aria-label={battlerRows.flat()[motion]} width={96} height={96} viewBox={`${col*64} ${row*64} 64 64`} style={{imageRendering:'pixelated'}}>
              <image href={atlas} width={576} height={384}/>
            </svg>
          </Flex>
          <p>{result.width} × {result.height} → 576 × 384 px. {l[7]}</p>
          <div style={{ position: 'relative', maxWidth: 576, background: '#dcd6cd' }}>
            <img src={atlas} alt={l[0]} style={{ width: '100%', display: 'block', imageRendering: 'pixelated' }} />
            <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundSize: 'calc(100% / 9) calc(100% / 6)', backgroundImage: 'linear-gradient(to right,#7778 1px,transparent 1px),linear-gradient(to bottom,#7778 1px,transparent 1px)' }} />
          </div>
        </>}
        <Space wrap>
          {rejected && rejectedUrl && <Button href={rejectedUrl} download={rejected.file.name}>{l[5]} · {rejected.file.name}</Button>}
          {raw && original && <Button href={original} download={raw.name}>{l[5]}</Button>}
          {result && atlas && <Button type="primary" href={atlas} download="Battler.png">{l[6]}</Button>}
        </Space>
      </Flex>
    </Modal>
  </>
}
