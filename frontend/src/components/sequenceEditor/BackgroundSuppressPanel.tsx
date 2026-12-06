import { useDeferredValue, useMemo, useState } from 'react'
import { Button, Flex, Select, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { dominantChannels, hexToRgb, suppressBackgroundCast } from '../../lib/chromaMatte'
import { frameImage, mapFramePixels } from '../../lib/sequenceFrameOps'
import { detectSheetBackground } from '../../lib/sequenceOneClick'
import { fill } from './sequenceEditorCopy'
import { ImagePreview, NumberField, type AdjustPanelProps } from './PanelParts'
import type { SequenceSource } from './EffectCutoutPanel'
import { frameAt } from './editorUtils'
import { resultToolsCopy } from './resultToolsCopy'
import { useSourceCells } from './useSourceCells'

type Choice = 'auto' | 'green' | 'blue' | 'magenta' | 'custom'
const NAMED: Record<Exclude<Choice, 'auto' | 'custom'>, string> = { green: '#00ff00', blue: '#0000ff', magenta: '#ff00ff' }
/** Cells sampled for the backdrop colour; the first one with a solid border wins. */
const DETECT_CELLS = 8

function detectBackdrop(images: readonly ImageData[]): string | null {
  for (const image of images.slice(0, DETECT_CELLS)) {
    const found = detectSheetBackground(image, [{ x: 0, y: 0, width: image.width, height: image.height }])
    if (found) return found
  }
  return null
}

export interface BackgroundSuppressPanelProps extends AdjustPanelProps {
  source?: SequenceSource
}

/** 0–100 % whole-sprite removal of the generation backdrop's colour cast, previewed before and after. */
export function BackgroundSuppressPanel({ frames, cursor, busy, apply, run, copy, source }: BackgroundSuppressPanelProps) {
  const { lang } = useLanguage()
  const t = resultToolsCopy[lang]
  const cells = useSourceCells(source)
  const detected = useMemo(() => detectBackdrop(cells.images), [cells.images])
  const [choice, setChoice] = useState<Choice>('auto')
  const [custom, setCustom] = useState('#00ff00')
  const [strength, setStrength] = useState(60)
  const active: Choice = choice === 'auto' && !detected ? 'green' : choice
  const color = active === 'auto' ? detected! : active === 'custom' ? custom : NAMED[active]
  const deferredColor = useDeferredValue(color)
  const deferredStrength = useDeferredValue(strength)
  const frame = frameAt(frames, cursor)
  const before = useMemo(() => (frame ? frameImage(frame) : null), [frame])
  const after = useMemo(() => (before ? suppressBackgroundCast(before, hexToRgb(deferredColor), deferredStrength / 100) : null),
    [before, deferredColor, deferredStrength])
  const neutral = dominantChannels(hexToRgb(color)).length === 0
  const options = [
    ...(detected ? [{ value: 'auto' as const, label: fill(t.suppressAuto, { color: detected }) }] : []),
    { value: 'green' as const, label: t.suppressGreen }, { value: 'blue' as const, label: t.suppressBlue },
    { value: 'magenta' as const, label: t.suppressMagenta }, { value: 'custom' as const, label: t.suppressCustom },
  ]
  const applyAll = () => run(() => apply(mapFramePixels(frames, image => suppressBackgroundCast(image, hexToRgb(color), strength / 100))))
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.suppressHint}</Typography.Text>
    <Flex gap={12} wrap="wrap" align="center">
      <label>{t.suppressColor} <Select<Choice> aria-label={t.suppressColor} size="small" value={active} onChange={setChoice} options={options}
        style={{ minWidth: 160 }} disabled={busy} /></label>
      {active === 'custom' && <input type="color" aria-label={t.suppressCustomColor} value={custom} disabled={busy} onChange={event => setCustom(event.target.value)} />}
      <Typography.Text code>{color}</Typography.Text>
    </Flex>
    <NumberField label={t.suppressStrength} min={0} max={100} value={strength} disabled={busy} onChange={setStrength} />
    {neutral && <Typography.Text type="warning">{t.suppressNeutral}</Typography.Text>}
    <Flex gap={16} wrap="wrap">
      <ImagePreview image={before} label={copy.before} />
      <ImagePreview image={after} label={copy.after} />
    </Flex>
    <div><Button type="primary" loading={busy} disabled={neutral || strength === 0} onClick={applyAll}>{t.suppressApply}</Button></div>
  </Flex>
}
