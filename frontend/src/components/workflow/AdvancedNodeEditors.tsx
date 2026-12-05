import { Button, Checkbox, InputNumber, Radio, Slider, Space, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import type { Lang } from '../../i18n/locales'
import { advancedRange } from '../../lib/roninProWorkflowAdvanced'
import { ADVANCED_EDITOR_COPY, PERFECT_MATTE_LABELS } from './advancedEditorCopy'

const { Text } = Typography
const LABEL_STYLE = { color: '#9aa3b5' } as const
const FULL = { width: '100%' } as const
/** Most seed points or copy targets a node keeps (matches the import limit). */
export const MAX_NODE_POINTS = 32

export interface NodePoint { x: number; y: number }

interface ParamEditorProps {
  lang: Lang
  params: Record<string, number>
  onParam: (key: string, value: number) => void
}

const PERFECT_MATTE_SWITCHES = [
  'resize256', 'preCutOnly', 'autoTone', 'edgeProtectionEnabled', 'restoreOldImage', 'restoreOldImage2',
  'additionalEdgeCleanup', 'normalizeFrames64', 'yituProPostprocess',
] as const
const PERFECT_MATTE_RANGES = [
  'tolerance', 'adaptation', 'edgeStrength', 'edgeDepth', 'edgeColorDistance', 'edgeProtection', 'interiorSize', 'speckSize', 'cleanup',
] as const

function RangeRow({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const set = (next: number | null) => onChange(Math.max(min, Math.min(max, Math.round(next ?? value))))
  return (
    <label style={LABEL_STYLE}>{label}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px', gap: 6, alignItems: 'center' }}>
        <Slider min={min} max={max} value={value} onChange={set} style={{ margin: '4px 6px' }} />
        <InputNumber size="small" aria-label={label} min={min} max={max} value={value} onChange={set} style={FULL} />
      </div>
    </label>
  )
}

/** Perfect matte: labelled switches, the 4/8-way background connectivity and labelled ranges. */
export function PerfectMatteEditor({ lang, params, onParam }: ParamEditorProps) {
  const labels = PERFECT_MATTE_LABELS[lang]
  const copy = ADVANCED_EDITOR_COPY[lang]
  return (
    <div style={{ display: 'grid', gap: 5 }}>
      {PERFECT_MATTE_SWITCHES.map(key => (
        <Checkbox key={key} checked={!!params[key]} onChange={event => onParam(key, Number(event.target.checked))}>{labels[key]}</Checkbox>
      ))}
      <Text style={LABEL_STYLE}>{labels.connectivity}</Text>
      <Radio.Group size="small" aria-label={labels.connectivity} value={params.connectivity === 4 ? 4 : 8} optionType="button"
        onChange={event => onParam('connectivity', Number(event.target.value))}
        options={[{ value: 4, label: copy.fourWay }, { value: 8, label: copy.eightWay }]} />
      {PERFECT_MATTE_RANGES.map(key => {
        const [min, max] = advancedRange('perfectMatte', key)
        return <RangeRow key={key} label={labels[key]} min={min} max={max} value={params[key] ?? min} onChange={value => onParam(key, value)} />
      })}
    </div>
  )
}

function hexOf(params: Record<string, number>): string {
  return '#' + ['targetR', 'targetG', 'targetB'].map(key => Math.max(0, Math.min(255, params[key] ?? 255)).toString(16).padStart(2, '0')).join('')
}

interface PointListProps {
  lang: Lang
  points: readonly NodePoint[]
  /** Label of one row, e.g. "Point 1". */
  rowLabel: (index: number) => string
  addLabel: string
  onChange: (points: NodePoint[]) => void
}

/** Rows of X/Y coordinates with add and delete; always keeps at least one row. */
export function PointListEditor({ lang, points, rowLabel, addLabel, onChange }: PointListProps) {
  const copy = ADVANCED_EDITOR_COPY[lang]
  const update = (index: number, axis: 'x' | 'y', value: number | null) =>
    onChange(points.map((point, i) => (i === index ? { ...point, [axis]: Math.round(value ?? point[axis]) } : point)))
  const last = points[points.length - 1] ?? { x: 0, y: 0 }
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      {points.map((point, index) => (
        <div key={index} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr 1fr auto', gap: 4, alignItems: 'center' }}>
          <Text style={{ ...LABEL_STYLE, fontSize: 12 }}>{rowLabel(index)}</Text>
          <InputNumber size="small" aria-label={`${rowLabel(index)} X`} prefix="X" value={point.x} onChange={v => update(index, 'x', v)} style={FULL} />
          <InputNumber size="small" aria-label={`${rowLabel(index)} Y`} prefix="Y" value={point.y} onChange={v => update(index, 'y', v)} style={FULL} />
          <Button size="small" icon={<DeleteOutlined />} aria-label={`${copy.remove} ${rowLabel(index)}`} disabled={points.length <= 1}
            onClick={() => onChange(points.filter((_, i) => i !== index))} />
        </div>
      ))}
      <Button size="small" icon={<PlusOutlined />} disabled={points.length >= MAX_NODE_POINTS}
        onClick={() => onChange([...points, { ...last }])}>{addLabel}</Button>
    </div>
  )
}

interface PointsEditorProps extends ParamEditorProps {
  points: readonly NodePoint[]
  onPoints: (points: NodePoint[]) => void
}

/** Conditional super eraser: seed point list, target colour picker and tolerance. */
export function SuperEraserEditor({ lang, params, onParam, points, onPoints }: PointsEditorProps) {
  const copy = ADVANCED_EDITOR_COPY[lang]
  const setColour = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16)
    onParam('targetR', (value >> 16) & 255)
    onParam('targetG', (value >> 8) & 255)
    onParam('targetB', value & 255)
  }
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <Text style={LABEL_STYLE}>{copy.seedPoints}</Text>
      <PointListEditor lang={lang} points={points} rowLabel={i => `${copy.seed} ${i + 1}`} addLabel={copy.addSeed} onChange={onPoints} />
      <label style={{ ...LABEL_STYLE, display: 'flex', alignItems: 'center', gap: 8 }}>{copy.targetColour}
        <input type="color" aria-label={copy.targetColour} value={hexOf(params)} onChange={event => setColour(event.target.value)} />
        <Text style={{ ...LABEL_STYLE, fontFamily: 'monospace' }}>{hexOf(params).toUpperCase()}</Text>
      </label>
      <RangeRow label={copy.colourTolerance} min={0} max={442} value={params.tolerance ?? 30} onChange={value => onParam('tolerance', value)} />
    </div>
  )
}

/** Complex region copy: one row per copy target, plus "clear target first". */
export function CopyTargetsEditor({ lang, params, onParam, points, onPoints }: PointsEditorProps) {
  const copy = ADVANCED_EDITOR_COPY[lang]
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <Text style={LABEL_STYLE}>{copy.copyTargets}</Text>
      <PointListEditor lang={lang} points={points} rowLabel={i => `${copy.target} ${i + 1}`} addLabel={copy.addTarget} onChange={onPoints} />
      <Checkbox checked={!!params.clearTargetFirst} onChange={event => onParam('clearTargetFirst', Number(event.target.checked))}>{copy.clearTargetFirst}</Checkbox>
    </div>
  )
}

/** `YYYY-MM-DDTHH:mm` in local time, the value format of a datetime-local input. */
function toLocalDateTime(ms: number): string {
  const date = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Time gate: a local date-time picker; "never expires" stores 0. */
export function TimeGateEditor({ lang, params, onParam }: ParamEditorProps) {
  const copy = ADVANCED_EDITOR_COPY[lang]
  const expires = params.expiresAtMs ?? 0
  return (
    <Space direction="vertical" style={FULL}>
      <Checkbox checked={expires === 0} onChange={event => onParam('expiresAtMs', event.target.checked ? 0 : Date.now() + WEEK_MS)}>{copy.noExpiry}</Checkbox>
      {expires > 0 && <label style={LABEL_STYLE}>{copy.expiresAt}
        <input type="datetime-local" aria-label={copy.expiresAt} value={toLocalDateTime(expires)} style={{ ...FULL, display: 'block' }}
          onChange={event => {
            const ms = new Date(event.target.value).getTime()
            if (Number.isFinite(ms) && ms > 0) onParam('expiresAtMs', ms)
          }} />
      </label>}
      <Text style={{ ...LABEL_STYLE, fontSize: 12 }}>{copy.timeGateHint}</Text>
    </Space>
  )
}

/** Colour quantize alpha binarisation: a switch and a 0–255 threshold. */
export function QuantizeAlphaEditor({ lang, params, onParam }: ParamEditorProps) {
  const copy = ADVANCED_EDITOR_COPY[lang]
  const enabled = !!params.qAlphaBinary
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <Checkbox checked={enabled} onChange={event => onParam('qAlphaBinary', Number(event.target.checked))}>{copy.alphaBinary}</Checkbox>
      {enabled && <RangeRow label={copy.alphaThreshold} min={0} max={255} value={params.qAlphaThreshold ?? 128} onChange={value => onParam('qAlphaThreshold', value)} />}
      {enabled && <Text style={{ ...LABEL_STYLE, fontSize: 12 }}>{copy.alphaHint}</Text>}
    </div>
  )
}
