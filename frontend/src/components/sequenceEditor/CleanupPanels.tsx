import { useDeferredValue, useMemo, useState } from 'react'
import { Button, Checkbox, Flex, InputNumber, Select, Typography } from 'antd'
import { frameImage, mapFramePixels } from '../../lib/sequenceFrameOps'
import { cleanEdges, defaultEdgeCleanup, EDGE_LIMITS, type EdgeCleanupOptions } from '../../lib/edgeCleanup'
import { downscaleNearest, MAX_SCALE_DIVISOR, SCALE_DIVISORS, scaledSize } from '../../lib/sequenceAdjust'
import { ImagePreview, NumberField, type AdjustPanelProps } from './PanelParts'
import { frameAt } from './editorUtils'

/** Fringe / spill / speck cleanup compared before and after on any frame, then applied to all. */
export function EdgeCleanupPanel({ frames, cursor, busy, apply, run, copy }: AdjustPanelProps) {
  const [options, setOptions] = useState<EdgeCleanupOptions>(defaultEdgeCleanup)
  const [picked, setPicked] = useState(cursor)
  const deferred = useDeferredValue(options)
  const frame = frameAt(frames, picked)
  const before = useMemo(() => (frame ? frameImage(frame) : null), [frame])
  const after = useMemo(() => (before ? cleanEdges(before, deferred) : null), [before, deferred])
  const set = (patch: Partial<EdgeCleanupOptions>) => setOptions({ ...options, ...patch })
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.edgeHint}</Typography.Text>
    <Flex gap={16} wrap="wrap" align="center">
      <NumberField label={copy.edgeRadius} {...EDGE_LIMITS.radius} value={options.radius} disabled={busy} onChange={radius => set({ radius })} />
      <NumberField label={copy.edgeAlpha} {...EDGE_LIMITS.alphaThreshold} value={options.alphaThreshold} disabled={busy} onChange={alphaThreshold => set({ alphaThreshold })} />
      <NumberField label={copy.edgeStrength} {...EDGE_LIMITS.strength} value={options.strength} disabled={busy} onChange={strength => set({ strength })} />
      <Checkbox checked={options.isolated} disabled={busy} onChange={event => set({ isolated: event.target.checked })}>{copy.edgeIsolated}</Checkbox>
    </Flex>
    <label>{copy.edgeFrame} <InputNumber aria-label={copy.edgeFrame} size="small" min={1} max={frames.length} precision={0}
      value={Math.min(frames.length, picked + 1)} onChange={value => value && setPicked(Math.min(frames.length, Math.max(1, value)) - 1)} /> / {frames.length}</label>
    <Flex gap={16} wrap="wrap">
      <ImagePreview image={before} label={copy.before} />
      <ImagePreview image={after} label={copy.after} />
    </Flex>
    <div><Button type="primary" loading={busy} onClick={() => run(() => apply(mapFramePixels(frames, image => cleanEdges(image, options))))}>{copy.edgeApply}</Button></div>
  </Flex>
}

export interface ScalePanelProps extends AdjustPanelProps {
  /** Frames that will be exported and the columns of the exported sheet, for the size read-out. */
  exportCount: number
  columns: number
}

type ScaleChoice = (typeof SCALE_DIVISORS)[number] | 'custom'

/** Hard-edge downscale with frame and sheet size read-outs before applying. */
export function ScalePanel({ frames, busy, apply, run, copy, exportCount, columns }: ScalePanelProps) {
  const [choice, setChoice] = useState<ScaleChoice>(2)
  const [custom, setCustom] = useState(1.5)
  const divisor = choice === 'custom' ? custom : choice
  const first = frames[0]?.canvas
  const size = first ? scaledSize(first.width, first.height, divisor) : { width: 0, height: 0 }
  const used = Math.max(1, Math.min(columns, exportCount))
  const sheet = { width: size.width * used, height: size.height * Math.ceil(Math.max(1, exportCount) / used) }
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.scaleHint}</Typography.Text>
    <Flex gap={16} wrap="wrap" align="center">
      <label>{copy.scaleRatio} <Select<ScaleChoice> aria-label={copy.scaleRatio} size="small" value={choice} onChange={setChoice} style={{ width: 110 }} disabled={busy}
        options={[...SCALE_DIVISORS.map(value => ({ value, label: `1/${value}` })), { value: 'custom' as const, label: copy.scaleCustom }]} /></label>
      {choice === 'custom' && <label>{copy.scaleDivisor} <InputNumber aria-label={copy.scaleDivisor} size="small" min={1} max={MAX_SCALE_DIVISOR} step={0.5}
        value={custom} disabled={busy} onChange={value => typeof value === 'number' && setCustom(Math.min(MAX_SCALE_DIVISOR, Math.max(1, value)))} /></label>}
    </Flex>
    <Typography.Text data-testid="scale-readout">
      {copy.scaleFrame}: {first?.width} × {first?.height} → <strong>{size.width} × {size.height}</strong> px · {copy.scaleSheet}: <strong>{sheet.width} × {sheet.height}</strong> px
    </Typography.Text>
    <div><Button type="primary" loading={busy} disabled={divisor <= 1}
      onClick={() => run(() => apply(mapFramePixels(frames, image => downscaleNearest(image, divisor))))}>{copy.scaleApply}</Button></div>
  </Flex>
}
