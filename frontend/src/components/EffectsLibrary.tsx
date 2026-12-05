import { useMemo, useState } from 'react'
import OfficialEffects from './OfficialEffects'
import { Alert, Button, Card, Checkbox, Flex, Select } from 'antd'
import { useLanguage } from '../i18n/context'
import { effectBackdrop, godotEffect, renderLibraryEffect, type EffectTemplateHandoff, type LibraryEffect } from '../lib/effectLibrary'
import { useAgentImageGenerator } from '../agentImage/context'
import { readSequenceSheet, sequenceArchive, sequenceGif, sequenceAtlas, type SequenceFrame } from '../lib/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'

const labels = {
  en: { customize: 'Customize selected effect', library: 'Effects library', choose: 'Library effect', nova: 'Amber shockwave', comet: 'Orbiting comet', frost: 'Frost bloom', loop: 'Loop in Godot', zip: 'Download Godot 4 scene (ZIP)' },
  zh: { customize: '定制所选特效', library: '特效库', choose: '选择特效', nova: '琥珀冲击波', comet: '环绕彗星', frost: '冰晶绽放', loop: '在 Godot 中循环', zip: '下载 Godot 4 场景 (ZIP)' },
  ja: { customize: '選択したエフェクトをカスタマイズ', library: 'エフェクトライブラリ', choose: 'エフェクトを選択', nova: '琥珀の衝撃波', comet: '軌道を描く彗星', frost: '氷の結晶', loop: 'Godot でループ', zip: 'Godot 4 シーンをダウンロード (ZIP)' },
}
const effectText = {
  en: ['Enter Free Sequence','Allow motion variation','Background conversion','Keep source alpha','Keyed glow','Key color','Tolerance','Edge softness','Black','Transparent','Godot 4 (black atlas + additive blend)'],
  zh: ['进入自由序列','允许动作随机变化','背景转换','保留原透明度','光晕去背','背景色','容差','边缘柔和度','黑底','透明','Godot 4（黑底图集与加法混合）'],
  ja: ['自由シーケンスへ','動きの変化を許可','背景変換','元のアルファを保持','光彩の背景除去','背景色','許容差','エッジの柔らかさ','黒背景','透明','Godot 4（黒背景・加算合成）'],
}
const effects: LibraryEffect[] = ['nova', 'comet', 'frost']

export function EffectExports({ frames, name, change, initialColumns, loopDefault = false }: {
  frames: SequenceFrame[]
  name: string
  change: (frames: SequenceFrame[]) => void
  initialColumns?: number
  loopDefault?: boolean
}) {
  const { lang } = useLanguage()
  const copy = labels[lang]
  const [loop, setLoop] = useState(loopDefault)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const words = effectText[lang]
  const [keyed, setKeyed] = useState(false)
  const [keyColor, setKeyColor] = useState('#000000')
  const [tolerance, setTolerance] = useState(0)
  const [softness, setSoftness] = useState(255)
  const transparent = useMemo(() => keyed ? effectBackdrop(frames, 'key', keyColor, tolerance, softness) : frames, [keyed, keyColor, tolerance, softness, frames])
  async function exportVariant(black: boolean, format: 'gif' | 'zip' | 'godot') {
    setBusy(true)
    setError('')
    try {
      const version = black ? effectBackdrop(transparent, 'black') : transparent
      const blob = format === 'gif' ? sequenceGif(version) : format === 'godot' ? await godotEffect(version, loop, true) :
        await sequenceArchive(version, initialColumns ?? Math.ceil(Math.sqrt(version.length)))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name.replace(/\.[^.]+$/, '') + (black ? '-black' : '-transparent') + (format === 'godot' ? '-godot.zip' : '.' + format)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(String(cause)) } finally { setBusy(false) }
  }
  async function download() {
    setBusy(true)
    setError('')
    try {
      const url = URL.createObjectURL(await godotEffect(frames, loop))
      const link = document.createElement('a')
      link.href = url
      link.download = name.replace(/\.[^.]+$/, '') + '-godot4.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(String(cause)) }
    finally { setBusy(false) }
  }
  return <Flex vertical gap={8} align="start">
    <SequenceFrameEditor frames={frames} change={change} name={name} initialColumns={initialColumns} />
    <Flex gap={12} align="center" wrap>
      <Checkbox checked={loop} onChange={event => setLoop(event.target.checked)}>{copy.loop}</Checkbox>
      <Button loading={busy} onClick={download}>{copy.zip}</Button>
    </Flex>
    <label>{words[2]} <select value={Number(keyed)} onChange={e => setKeyed(e.target.value === '1')}>
      <option value={0}>{words[3]}</option><option value={1}>{words[4]}</option></select></label>
    {keyed && <Flex gap={8} wrap><label>{words[5]} <input type="color" value={keyColor} onChange={e => setKeyColor(e.target.value)}/></label>
      <label>{words[6]} <input type="range" min={0} max={254} value={tolerance} onChange={e => setTolerance(Number(e.target.value))}/></label>
      <label>{words[7]} <input type="range" min={1} max={255} value={softness} onChange={e => setSoftness(Number(e.target.value))}/></label>
      <img width={80} height={80} style={{background:'#aaa',imageRendering:'pixelated'}} alt={words[4]} src={transparent[0]?.canvas.toDataURL()} /></Flex>}
    <Flex gap={8} wrap>{[true,false].map(black => (['gif','zip'] as const).map(format =>
      <Button disabled={busy} key={String(black)+format} onClick={() => exportVariant(black, format)}>
        {black ? words[8] : words[9]} {format === 'gif' ? 'GIF' : 'PNG ZIP'}</Button>))}
      <Button disabled={busy} onClick={() => exportVariant(true,'godot')}>{words[10]}</Button></Flex>
    {error && <Alert type="error" title={error} />}
  </Flex>
}

export function EffectsLibrary({ onOpenEffectTemplate }: { onOpenEffectTemplate?: (template: EffectTemplateHandoff) => void }) {
  const [variation, setVariation] = useState(false)
  const { lang } = useLanguage()
  const copy = labels[lang]
  const [effect, setEffect] = useState<LibraryEffect>('nova')
  const [frames, setFrames] = useState(() => renderLibraryEffect('nova'))
  const { openGenerator } = useAgentImageGenerator()
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  async function customize() {
    setPreparing(true)
    setError('')
    try {
      let columns = Math.ceil(Math.sqrt(frames.length))
      while (frames.length % columns !== 0) columns--
      const rows = frames.length / columns
      const atlas = await sequenceAtlas(frames, columns)
      const referenceImage = new File([atlas], effect + '-reference.png', { type: 'image/png' })
      openGenerator({
        title: copy.customize,
        referenceImage,
        initialPrompt: [
          'Create a variation of this ' + labels.en[effect] + ' pixel art effect using the attached atlas.',
          'Preserve the origin, frame order, and timing. Return a transparent PNG atlas with exactly ' + columns + ' columns and ' + rows + ' rows.',
          'Frame durations in milliseconds: ' + frames.map(frame => frame.delay).join(', ') + '.',
        ].join('\n'),
        onUseImage: async file => {
          const imported = await readSequenceSheet(file, columns, rows)
          setFrames(imported.map(({ canvas: source }, i) => {
            const canvas = document.createElement('canvas')
            canvas.width = frames[i].canvas.width
            canvas.height = frames[i].canvas.height
            const scale = Math.min(canvas.width / source.width, canvas.height / source.height)
            const width = Math.max(1, Math.round(source.width * scale))
            const height = Math.max(1, Math.round(source.height * scale))
            const ctx = canvas.getContext('2d')!
            ctx.imageSmoothingEnabled = false
            ctx.drawImage(source, Math.floor((canvas.width - width) / 2), Math.floor((canvas.height - height) / 2), width, height)
            return { canvas, delay: frames[i].delay }
          }))
          return true
        },
      })
    } catch (cause) { setError(String(cause)) }
    finally { setPreparing(false) }
  }
  return <Card size="small" title={copy.library}>
    <Flex vertical gap={12} align="start">
      <OfficialEffects />
      <Select aria-label={copy.choose} value={effect} virtual={false} options={effects.map(value => ({ value, label: copy[value] }))}
        onChange={value => { setEffect(value); setFrames(renderLibraryEffect(value)) }} />
      {onOpenEffectTemplate && <Flex gap={8} align="center"><Checkbox checked={variation} onChange={e => setVariation(e.target.checked)}>{effectText[lang][1]}</Checkbox>
        <Button disabled={preparing} onClick={async () => {
          setPreparing(true)
          try {
            let columns = Math.ceil(Math.sqrt(frames.length))
            while (frames.length % columns) columns--
            const reference = new File([await sequenceAtlas(frames, columns)], effect + '-template.png', { type:'image/png' })
            onOpenEffectTemplate({ name: copy[effect], width: frames[0].canvas.width, height: frames[0].canvas.height,
              reference, columns, rows: frames.length / columns, delays: frames.map(f => f.delay), variation })
          } catch (cause) { setError(String(cause)) } finally { setPreparing(false) }
        }}>{effectText[lang][0]}</Button></Flex>}
      <Button loading={preparing} onClick={customize}>{copy.customize}</Button>
      {error && <Alert type="error" title={error} />}
      <EffectExports key={effect} name={effect} frames={frames} change={setFrames} loopDefault={effect === 'comet'} />
    </Flex>
  </Card>
}
