import LocalAiCutout from './LocalAiCutout'
import { localMatteLabel } from '../lib/localMatte'
import { useEffect, useState } from 'react'
import { Alert, Button, Checkbox, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { segmentHd2dForeground, type SegmentationQuality } from '../lib/hd2dSegmentation'
import { applyHd2dCutout } from '../lib/hd2dCutout'

const labels = {
  en: ['Background removal', 'Background color', 'Tolerance', 'Only background connected to the top-left corner', 'Preview cutout', 'Download processed PNG'],
  zh: ['背景处理', '背景颜色', '容差', '仅移除与左上角连通的背景', '预览抠图', '下载处理后的 PNG'],
  ja: ['背景除去', '背景色', '許容値', '左上に連結した背景のみ除去', '切り抜きをプレビュー', '処理した PNG を保存'],
}

export default function Hd2dCutout({ url, background, grid, onUseResult }: {
  url: string
  grid?: {columns:number; rows:number}
  background: string
  onUseResult?: (file: File) => void | Promise<void>
}) {
  const {lang}=useLanguage()
  const words=labels[lang]
  const extra=lang==='zh'?['自动采样边缘背景色','保护前景颜色','前景颜色','保护小块封闭高光（如眼白）','去除孤立像素（最大面积）','检测到的背景色']:lang==='ja'?['外周から背景色を取得','前景色を保護','前景色','小さい閉じたハイライト（白目など）を保護','孤立部分を除去（最大面積）','検出した背景色']:['Sample background color from edges','Protect foreground color','Foreground color','Protect small enclosed highlights (such as eyes)','Remove isolated components up to (px)','Detected background']
  const options = {
    en: ['Method', 'Color key', 'Automatic foreground (local GrabCut)', 'Fast', 'Quality'],
    zh: ['处理方式', '按颜色抠图', '自动分割前景（本地 GrabCut）', '快速', '精细'],
    ja: ['処理方法', '色で切り抜く', '前景を自動抽出（ローカル GrabCut）', '高速', '高品質'],
  }[lang]
  const [method, setMethod] = useState<'color' | 'ai' | SegmentationQuality>('color')
  const [autoColor,setAutoColor]=useState(false)
  const [protect,setProtect]=useState(false)
  const [foreground,setForeground]=useState('#000000')
  const [eyes,setEyes]=useState(true)
  const [specks,setSpecks]=useState(0)
  const [detected,setDetected]=useState('')
  const [color, setColor] = useState(background)
  const [tolerance, setTolerance] = useState(24)
  const [connected, setConnected] = useState(true)
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File>()
  const [result, setResult] = useState('')
  useEffect(() => {
    if (!file) { setResult(''); return }
    const preview = URL.createObjectURL(file)
    setResult(preview)
    return () => URL.revokeObjectURL(preview)
  }, [file])
  const [error, setError] = useState('')
  async function process() {
    if (method === 'ai') return
    setBusy(true)
    setError('')
    setFile(undefined)
    try {
      const input = new Image()
      input.src=url
      await input.decode()
      const canvas=document.createElement('canvas')
      canvas.width=input.naturalWidth;canvas.height=input.naturalHeight
      const ctx=canvas.getContext('2d')!
      ctx.drawImage(input,0,0)
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
      if (method !== 'color') await segmentHd2dForeground(pixels, method)
      else setDetected(applyHd2dCutout(pixels,{background:color,autoColor,tolerance,connected,
        protectColor:protect?foreground:undefined,protectEyes:eyes,speckArea:specks}))
      ctx.putImageData(pixels,0,0)
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Could not encode the cutout.')), 'image/png'))
      setFile(new File([png], 'cutout.png', {type:'image/png'}))
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function useResult() {
    if (!file || !onUseResult) return
    setBusy(true)
    setError('')
    try {
      await onUseResult(file)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  return <details>
    <summary>{words[0]}</summary>
    <Flex vertical align="start" gap={8}>
      <label>{options[0]} <select value={method} disabled={busy} onChange={e => {
        setMethod(e.target.value as typeof method)
        setFile(undefined)
        setError('')
      }}>
        <option value="ai">{localMatteLabel[lang]}</option>
        <option value="color">{options[1]}</option>
        <option value="fast">{options[2]} · {options[3]}</option>
        <option value="quality">{options[2]} · {options[4]}</option>
      </select></label>
      {method === 'color' && <><label>{words[1]} <input disabled={busy} type="color" value={color} onChange={e => { setColor(e.target.value); setResult('') }} /></label>
      <label>{words[2]} <input disabled={busy} type="range" min="0" max="255" value={tolerance} onChange={e => { setTolerance(Number(e.target.value)); setResult('') }} /> {tolerance}</label>
      <Checkbox disabled={busy} checked={connected} onChange={e => { setConnected(e.target.checked); setResult('') }}>{autoColor?{en:'Only background connected to an outer edge',zh:'仅去除与外边缘连通的背景',ja:'外周につながる背景のみ除去'}[lang]:words[3]}</Checkbox>
      <Checkbox disabled={busy} checked={autoColor} onChange={e=>{setAutoColor(e.target.checked);setResult('')}}>{extra[0]}</Checkbox>
      <Checkbox disabled={busy} checked={protect} onChange={e=>{setProtect(e.target.checked);setResult('')}}>{extra[1]}</Checkbox>
      {protect&&<label>{extra[2]} <input type="color" disabled={busy} value={foreground} onChange={e=>{setForeground(e.target.value);setResult('')}}/></label>}
      {!connected&&<Checkbox disabled={busy} checked={eyes} onChange={e=>{setEyes(e.target.checked);setResult('')}}>{extra[3]}</Checkbox>}
      <label>{extra[4]} <input type="number" min={0} max={64} disabled={busy} value={specks} onChange={e=>{setSpecks(Math.min(64,Math.max(0,Math.round(Number(e.target.value)))));setResult('')}}/></label>
      {autoColor&&result&&<span>{extra[5]} {detected}</span>}</>}
      {method === 'ai' ? <LocalAiCutout key={url} url={url} grid={grid} onUseResult={onUseResult}/> : <Button loading={busy} onClick={process}>{words[4]}</Button>}
      {result && <><img src={result} alt={words[4]} style={{ maxHeight: 320, maxWidth: '100%', imageRendering: 'pixelated' }} /><Button href={result} download="max-cutout.png">{words[5]}</Button>{onUseResult && <Button disabled={busy} onClick={useResult}>
        {{en:'Use cutout', zh:'使用抠图结果', ja:'切り抜き結果を使う'}[lang]}
      </Button>}</>}
      {error && <Alert type="error" title={error} />}
    </Flex>
  </details>
}
