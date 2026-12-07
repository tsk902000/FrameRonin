import LocalAiCutout from './LocalAiCutout'
import { localMatteLabel } from '../lib/localMatte'
import { useEffect, useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { segmentHd2dForeground, type SegmentationQuality } from '../lib/hd2dSegmentation'
import { applyHd2dCutout, initialCutoutSettings, type CutoutSettings } from '../lib/hd2dCutout'
import Hd2dCutoutSettings from './Hd2dCutoutSettings'

const labels = {
  en: ['Background removal', 'Preview cutout', 'Download processed PNG', 'Detected background'],
  zh: ['背景处理', '预览抠图', '下载处理后的 PNG', '检测到的背景色'],
  ja: ['背景除去', '切り抜きをプレビュー', '処理した PNG を保存', '検出した背景色'],
}

const options = {
  en: ['Method', 'Color key', 'Automatic foreground (local GrabCut)', 'Fast', 'Quality'],
  zh: ['处理方式', '按颜色抠图', '自动分割前景（本地 GrabCut）', '快速', '精细'],
  ja: ['処理方法', '色で切り抜く', '前景を自動抽出（ローカル GrabCut）', '高速', '高品質'],
}

async function cutoutFile(url: string, method: 'color' | SegmentationQuality, settings: CutoutSettings): Promise<{ file: File; detected: string }> {
  const input = new Image()
  input.src = url
  await input.decode()
  const canvas = document.createElement('canvas')
  canvas.width = input.naturalWidth
  canvas.height = input.naturalHeight
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(input, 0, 0)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let detected = ''
  if (method !== 'color') await segmentHd2dForeground(pixels, method)
  else detected = applyHd2dCutout(pixels, settings)
  ctx.putImageData(pixels, 0, 0)
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Could not encode the cutout.')), 'image/png'))
  return { file: new File([png], 'cutout.png', { type: 'image/png' }), detected }
}

type CutoutMethod = 'color' | 'ai' | SegmentationQuality

function MethodSelect({ value, disabled, onChange }: { value: CutoutMethod; disabled: boolean; onChange: (method: CutoutMethod) => void }) {
  const { lang } = useLanguage()
  const choices = options[lang]
  return <label>{choices[0]} <select value={value} disabled={disabled} onChange={e => onChange(e.target.value as CutoutMethod)}>
    <option value="ai">{localMatteLabel[lang]}</option>
    <option value="color">{choices[1]}</option>
    <option value="fast">{choices[2]} · {choices[3]}</option>
    <option value="quality">{choices[2]} · {choices[4]}</option>
  </select></label>
}

function CutoutPreview({ url, busy, onUse }: { url: string; busy: boolean; onUse?: () => void }) {
  const { lang } = useLanguage()
  const words = labels[lang]
  return <><img src={url} alt={words[1]} style={{ maxHeight: 320, maxWidth: '100%', imageRendering: 'pixelated' }} /><Button href={url} download="max-cutout.png">{words[2]}</Button>{onUse && <Button disabled={busy} onClick={onUse}>
    {{en:'Use cutout', zh:'使用抠图结果', ja:'切り抜き結果を使う'}[lang]}
  </Button>}</>
}

export default function Hd2dCutout({ url, background, grid, onUseResult }: {
  url: string
  grid?: {columns:number; rows:number}
  background: string
  onUseResult?: (file: File) => void | Promise<void>
}) {
  const { lang } = useLanguage()
  const words = labels[lang]
  const [method, setMethod] = useState<CutoutMethod>('color')
  const [settings, setSettings] = useState<CutoutSettings>(() => initialCutoutSettings(background))
  const [detected, setDetected] = useState('')
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File>()
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!file) { setResult(''); return }
    const preview = URL.createObjectURL(file)
    setResult(preview)
    return () => URL.revokeObjectURL(preview)
  }, [file])
  async function process() {
    if (method === 'ai') return
    setBusy(true)
    setError('')
    setFile(undefined)
    try {
      const output = await cutoutFile(url, method, settings)
      setDetected(output.detected)
      setFile(output.file)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function applyResult() {
    if (!file || !onUseResult) return
    setBusy(true)
    setError('')
    try {
      await onUseResult(file)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  return <details style={{ marginBlock: 8, padding: '8px 12px', border: '1px solid rgba(154, 139, 120, 0.45)', borderRadius: 6, background: 'rgba(255, 255, 255, 0.35)' }}>
    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{words[0]}</summary>
    <Flex vertical align="start" gap={8} style={{ marginTop: 10 }}>
      <MethodSelect value={method} disabled={busy} onChange={next => { setMethod(next); setFile(undefined); setError('') }} />
      {method === 'color' && <>
        <Hd2dCutoutSettings value={settings} disabled={busy} onChange={next => { setSettings(next); setResult('') }} />
        {(settings.autoColor || settings.smart) && result && <span>{words[3]} {detected}</span>}
      </>}
      {method === 'ai' ? <LocalAiCutout key={url} url={url} grid={grid} onUseResult={onUseResult}/> : <Button loading={busy} onClick={process}>{words[1]}</Button>}
      {result && <CutoutPreview url={result} busy={busy} onUse={onUseResult && (() => void applyResult())} />}
      {error && <Alert type="error" title={error} />}
    </Flex>
  </details>
}
