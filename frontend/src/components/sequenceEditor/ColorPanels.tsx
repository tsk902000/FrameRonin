import { useDeferredValue, useMemo, useState } from 'react'
import { Button, Checkbox, Flex, Typography } from 'antd'
import { frameImage, mapAllFramePixels, mapFramePixels } from '../../lib/sequenceFrameOps'
import { countColors, defaultQuantize, quantizeFrames, type QuantizeOptions } from '../../lib/sequencePalette'
import { adjustHsl, neutralHsl, type HslShift } from '../../lib/sequenceAdjust'
import { fill } from './sequenceEditorCopy'
import { ImagePreview, NumberField, type AdjustPanelProps } from './PanelParts'
import { frameAt } from './editorUtils'

/** Shared-palette colour reduction with optional alpha binarization; computed only on apply. */
export function QuantizePanel({ frames, busy, apply, run, copy }: AdjustPanelProps) {
  const [options, setOptions] = useState<QuantizeOptions>(defaultQuantize)
  const [note, setNote] = useState('')
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.quantizeHint}</Typography.Text>
    <Flex gap={16} wrap="wrap" align="center">
      <NumberField label={copy.quantizeColors} min={2} max={256} value={options.colors} disabled={busy} onChange={colors => setOptions({ ...options, colors })} />
      <Checkbox checked={options.binarizeAlpha} disabled={busy} onChange={event => setOptions({ ...options, binarizeAlpha: event.target.checked })}>{copy.quantizeAlpha}</Checkbox>
      {options.binarizeAlpha && <NumberField label={copy.quantizeThreshold} min={1} max={255} value={options.alphaThreshold} disabled={busy}
        onChange={alphaThreshold => setOptions({ ...options, alphaThreshold })} />}
    </Flex>
    <Flex gap={8} align="center" wrap="wrap">
      <Button type="primary" loading={busy} onClick={() => run(() => {
        const next = mapAllFramePixels(frames, images => quantizeFrames(images, options))
        apply(next)
        setNote(fill(copy.quantizeDone, { n: countColors(next.map(frameImage)) }))
      })}>{copy.quantizeApply}</Button>
      {note && <Typography.Text role="status">{note}</Typography.Text>}
    </Flex>
  </Flex>
}

/** Hue / saturation / lightness shift with a live preview of the current frame. */
export function HslPanel({ frames, cursor, busy, apply, run, copy }: AdjustPanelProps) {
  const [shift, setShift] = useState<HslShift>(neutralHsl)
  const deferred = useDeferredValue(shift)
  const frame = frameAt(frames, cursor)
  const preview = useMemo(() => (frame ? adjustHsl(frameImage(frame), deferred) : null), [frame, deferred])
  const neutral = shift.hue === 0 && shift.saturation === 0 && shift.lightness === 0
  return <Flex vertical gap={8}>
    <Flex gap={16} wrap="wrap">
      <NumberField label={copy.hue} min={-180} max={180} value={shift.hue} disabled={busy} onChange={hue => setShift({ ...shift, hue })} />
      <NumberField label={copy.saturation} min={-100} max={100} value={shift.saturation} disabled={busy} onChange={saturation => setShift({ ...shift, saturation })} />
      <NumberField label={copy.lightness} min={-100} max={100} value={shift.lightness} disabled={busy} onChange={lightness => setShift({ ...shift, lightness })} />
    </Flex>
    <ImagePreview image={preview} label={copy.adjustedPreview} />
    <Flex gap={8} wrap="wrap">
      <Button type="primary" loading={busy} disabled={neutral} onClick={() => run(() => {
        apply(mapFramePixels(frames, image => adjustHsl(image, shift)))
        setShift(neutralHsl)
      })}>{copy.hslApply}</Button>
      <Button disabled={busy || neutral} onClick={() => setShift(neutralHsl)}>{copy.reset}</Button>
    </Flex>
  </Flex>
}
