import { useState } from 'react'
import { Alert, Button, Card, Checkbox, Flex, Select } from 'antd'
import { useLanguage } from '../i18n/context'
import { godotEffect, renderLibraryEffect, type LibraryEffect } from '../lib/effectLibrary'
import { useAgentImageGenerator } from '../agentImage/context'
import { readSequenceSheet, sequenceAtlas, type SequenceFrame } from '../lib/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'

const labels = {
  en: { customize: 'Customize selected effect', library: 'Effects library', choose: 'Library effect', nova: 'Amber shockwave', comet: 'Orbiting comet', frost: 'Frost bloom', loop: 'Loop in Godot', zip: 'Download Godot 4 scene (ZIP)' },
  zh: { customize: '定制所选特效', library: '特效库', choose: '选择特效', nova: '琥珀冲击波', comet: '环绕彗星', frost: '冰晶绽放', loop: '在 Godot 中循环', zip: '下载 Godot 4 场景 (ZIP)' },
  ja: { customize: '選択したエフェクトをカスタマイズ', library: 'エフェクトライブラリ', choose: 'エフェクトを選択', nova: '琥珀の衝撃波', comet: '軌道を描く彗星', frost: '氷の結晶', loop: 'Godot でループ', zip: 'Godot 4 シーンをダウンロード (ZIP)' },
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
    {error && <Alert type="error" title={error} />}
  </Flex>
}

export function EffectsLibrary() {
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
      <Select aria-label={copy.choose} value={effect} virtual={false} options={effects.map(value => ({ value, label: copy[value] }))}
        onChange={value => { setEffect(value); setFrames(renderLibraryEffect(value)) }} />
      <Button loading={preparing} onClick={customize}>{copy.customize}</Button>
      {error && <Alert type="error" title={error} />}
      <EffectExports key={effect} name={effect} frames={frames} change={setFrames} loopDefault={effect === 'comet'} />
    </Flex>
  </Card>
}
