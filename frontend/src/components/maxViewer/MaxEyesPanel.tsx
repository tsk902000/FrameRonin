import { Button, Checkbox, Flex, InputNumber, Space, Typography } from 'antd'
import { ArrowDownOutlined, ArrowLeftOutlined, ArrowRightOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { EYE_FACINGS, EYE_NUDGE_LIMIT, type EyeCellPlan, type EyeFacing } from '../../lib/maxEyes'
import { fillCopy } from './maxViewerCopy'
import type { MaxEyesCopy } from './maxEyesCopy'
import type { MaxEyes } from './useMaxEyes'

export interface MaxEyesPanelProps {
  eyes: MaxEyes
  copy: MaxEyesCopy
  /** Batch running or a save in flight. */
  disabled: boolean
  undoCount: number
  onUndo: () => void
  onApply: () => void
  status: string
}

const SIZES = [[1, 1], [1, 2], [2, 2], [2, 3]] as const
const clampNudge = (value: number | null) => Math.max(-EYE_NUDGE_LIMIT, Math.min(EYE_NUDGE_LIMIT, Math.round(value ?? 0)))

function StyleControls({ eyes, copy }: Pick<MaxEyesPanelProps, 'eyes' | 'copy'>) {
  const { style, nudge } = eyes.settings
  const percent = (key: 'line' | 'spacing', min: number, max: number, label: string) => <label>{label} <InputNumber aria-label={label} size="small"
    min={min} max={max} precision={0} value={Math.round(style[key] * 100)} onChange={value => typeof value === 'number' && eyes.setStyle({ ...style, [key]: Math.min(max, Math.max(min, value)) / 100 })} /></label>
  return <Space wrap>
    <label>{copy.color} <input type="color" aria-label={copy.color} value={style.color} onChange={event => eyes.setStyle({ ...style, color: event.target.value })} /></label>
    <label>{copy.size} <select aria-label={copy.size} value={`${style.width}x${style.height}`} onChange={event => {
      const [width, height] = event.target.value.split('x').map(Number)
      eyes.setStyle({ ...style, width, height })
    }}>{SIZES.map(([w, h]) => <option key={`${w}x${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}</select></label>
    <Checkbox checked={style.highlight} onChange={event => eyes.setStyle({ ...style, highlight: event.target.checked })}>{copy.highlight}</Checkbox>
    {percent('line', 30, 85, copy.line)}
    {percent('spacing', 8, 35, copy.spacing)}
    {(['dx', 'dy'] as const).map(axis => <label key={axis}>{axis === 'dx' ? copy.nudgeX : copy.nudgeY} <InputNumber size="small" aria-label={axis === 'dx' ? copy.nudgeX : copy.nudgeY}
      min={-EYE_NUDGE_LIMIT} max={EYE_NUDGE_LIMIT} precision={0} value={nudge[axis]} onChange={value => eyes.setNudge({ ...nudge, [axis]: clampNudge(value) })} /></label>)}
  </Space>
}

function FacingControls({ eyes, copy }: Pick<MaxEyesPanelProps, 'eyes' | 'copy'>) {
  return <details>
    <summary>{copy.facings}</summary>
    <Flex gap={8} wrap="wrap" style={{ marginTop: 6 }}>
      {eyes.clips.map(clip => <label key={clip.name} style={{ fontSize: 12 }}>{clip.name} <select aria-label={`${copy.facings}: ${clip.name}`}
        value={eyes.settings.facings[clip.name] ?? clip.facing} onChange={event => eyes.setFacing(clip.name, event.target.value as EyeFacing)}>
        {EYE_FACINGS.map(facing => <option key={facing} value={facing}>{copy.facing[facing]}</option>)}
      </select></label>)}
    </Flex>
  </details>
}

function CellControls({ eyes, copy, cell }: Pick<MaxEyesPanelProps, 'eyes' | 'copy'> & { cell: EyeCellPlan }) {
  const [row, column] = cell.key.split(',')
  const move = (dx: number, dy: number) => eyes.changeCell(cell.key, { dx: clampNudge(cell.dx + dx), dy: clampNudge(cell.dy + dy) })
  const health = !cell.head ? copy.noHead : cell.head.confident ? copy.headFound : copy.headUnclear
  return <Flex gap={8} wrap="wrap" align="center" data-testid="max-eyes-cell">
    <Typography.Text strong>{fillCopy(copy.cell, { row, column, clip: cell.clip, facing: copy.facing[cell.facing] })}</Typography.Text>
    <Typography.Text type={cell.head?.confident ? 'secondary' : 'warning'}>{health}</Typography.Text>
    <Checkbox checked={cell.enabled} disabled={!cell.head || cell.facing === 'back'} onChange={event => eyes.changeCell(cell.key, { enabled: event.target.checked })}>{copy.cellEnabled}</Checkbox>
    <Button size="small" icon={<ArrowLeftOutlined />} aria-label={copy.left} onClick={() => move(-1, 0)} />
    <Button size="small" icon={<ArrowRightOutlined />} aria-label={copy.right} onClick={() => move(1, 0)} />
    <Button size="small" icon={<ArrowUpOutlined />} aria-label={copy.up} onClick={() => move(0, -1)} />
    <Button size="small" icon={<ArrowDownOutlined />} aria-label={copy.down} onClick={() => move(0, 1)} />
    <Typography.Text type="secondary">{cell.dx}, {cell.dy}</Typography.Text>
    <Button size="small" onClick={() => eyes.changeCell(cell.key, null)}>{copy.resetCell}</Button>
  </Flex>
}

/** Optional eyes overlay for standard Max sheets: style, facing per action, per-cell nudge, apply and undo. */
export function MaxEyesPanel({ eyes, copy, disabled, undoCount, onUndo, onApply, status }: MaxEyesPanelProps) {
  const withEyes = eyes.plans.filter(plan => plan.enabled).length
  const unclear = eyes.plans.filter(plan => plan.head && !plan.head.confident).length
  return <Flex vertical gap={6} data-testid="max-eyes-panel">
    <Space wrap>
      <Checkbox checked={eyes.active} disabled={disabled} onChange={event => eyes.setActive(event.target.checked)}>{copy.toggle}</Checkbox>
      <Button size="small" disabled={!undoCount || disabled} onClick={onUndo}>{fillCopy(copy.undo, { n: undoCount })}</Button>
    </Space>
    {status && <Typography.Text role="status">{status}</Typography.Text>}
    {eyes.active && <>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.hint}</Typography.Text>
      <StyleControls eyes={eyes} copy={copy} />
      <FacingControls eyes={eyes} copy={copy} />
      <Typography.Text>{fillCopy(copy.summary, { eyes: withEyes, total: eyes.plans.length, unclear })}</Typography.Text>
      {eyes.selected ? <CellControls eyes={eyes} copy={copy} cell={eyes.selected} /> : <Typography.Text type="secondary">{copy.pickCell}</Typography.Text>}
      <div><Button type="primary" disabled={disabled || !eyes.painted} onClick={onApply}>{copy.apply}</Button></div>
    </>}
  </Flex>
}
