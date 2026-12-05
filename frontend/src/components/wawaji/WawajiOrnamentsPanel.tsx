import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input } from 'antd'
import { useLanguage } from '../../i18n/context'
import { encodePng } from '../../lib/imageFileInput'
import { buildOrnamentZip, parseOrnaments, type SliceMargins } from '../../lib/wawajiOrnaments'
import { canvasPixels, errorMessage, saveBlob, WAWAJI_COPY } from './wawajiCopy'

interface Props { canvas: HTMLCanvasElement; stem: string }
type Drag = { x0: number; y0: number; x1: number; y1: number }

function imagePoint(event: React.PointerEvent<HTMLCanvasElement>, canvas: HTMLCanvasElement): [number, number] {
  const bounds = event.currentTarget.getBoundingClientRect()
  const x = Math.floor((event.clientX - bounds.left) * canvas.width / bounds.width)
  const y = Math.floor((event.clientY - bounds.top) * canvas.height / bounds.height)
  return [Math.max(0, Math.min(canvas.width, x)), Math.max(0, Math.min(canvas.height, y))]
}

export default function WawajiOrnamentsPanel({ canvas, stem }: Props) {
  const { lang } = useLanguage()
  const c = WAWAJI_COPY[lang]
  const [text, setText] = useState('')
  const [margins, setMargins] = useState<SliceMargins>({ left: 4, top: 4, right: 4, bottom: 4 })
  const [resDir, setResDir] = useState('res://ui/frame/')
  const [drag, setDrag] = useState<Drag>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const view = useRef<HTMLCanvasElement>(null)
  const rects = (() => { try { return parseOrnaments(text, canvas.width, canvas.height) } catch { return [] } })()

  useEffect(() => {
    const target = view.current
    if (!target) return
    target.width = canvas.width
    target.height = canvas.height
    const ctx = target.getContext('2d')!
    ctx.clearRect(0, 0, target.width, target.height)
    ctx.drawImage(canvas, 0, 0)
    ctx.lineWidth = Math.max(1, canvas.width / 200)
    ctx.strokeStyle = '#ff2d55'
    for (const r of rects) ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
    if (drag) {
      ctx.strokeStyle = '#2d9cff'
      ctx.strokeRect(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0))
    }
  })

  function finish() {
    if (!drag) return
    const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1)
    const w = Math.abs(drag.x1 - drag.x0), h = Math.abs(drag.y1 - drag.y0)
    setDrag(undefined)
    if (w < 1 || h < 1) return
    const taken = new Set(rects.map(r => r.name))
    let n = rects.length + 1
    while (taken.has('ornament_' + n)) n++
    setText(value => (value.trim() ? value.trimEnd() + '\n' : '') + `ornament_${n}, ${x}, ${y}, ${w}, ${h}`)
  }

  async function download() {
    setBusy(true); setError('')
    try {
      const parsed = parseOrnaments(text, canvas.width, canvas.height)
      saveBlob(await buildOrnamentZip(canvasPixels(canvas), parsed, margins, resDir, stem, encodePng), `${stem}-ornaments.zip`)
    } catch (cause) {
      setError(errorMessage(c, cause))
    } finally {
      setBusy(false)
    }
  }

  return <Flex vertical gap={8}>
    <span>{c.ornamentHint}</span>
    <canvas ref={view} aria-label={c.ornamentCanvas} style={{ maxWidth: '100%', maxHeight: 360, imageRendering: 'pixelated', cursor: 'crosshair', touchAction: 'none', alignSelf: 'flex-start' }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = imagePoint(e, canvas); setDrag({ x0: x, y0: y, x1: x, y1: y }) }}
      onPointerMove={e => { if (drag) { const [x, y] = imagePoint(e, canvas); setDrag({ ...drag, x1: x, y1: y }) } }}
      onPointerUp={finish} />
    <Input.TextArea aria-label={c.ornamentLines} rows={4} value={text} maxLength={8000} placeholder="crest, 40, 0, 16, 12" onChange={e => setText(e.target.value)} />
    <Flex gap={8} wrap="wrap" align="center">
      <span>{c.margins}</span>
      {(['left', 'top', 'right', 'bottom'] as const).map(side => <label key={side}>{c[side]} <input type="number" min={0} max={4096} value={margins[side]} style={{ width: 64 }}
        onChange={e => setMargins(value => ({ ...value, [side]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} /></label>)}
    </Flex>
    <label>{c.resDir} <Input aria-label={c.resDir} value={resDir} maxLength={200} style={{ maxWidth: 320 }} onChange={e => setResDir(e.target.value)} /></label>
    <Button type="primary" loading={busy} disabled={!text.trim()} onClick={() => void download()} style={{ alignSelf: 'flex-start' }}>{c.ornamentZip}</Button>
    {error && <Alert type="error" showIcon title={error} />}
  </Flex>
}
