import { Button, Checkbox, Flex, InputNumber, Space, Typography } from 'antd'
import { AimOutlined, CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { makeId } from '../../lib/layerComposer/geometry'
import type { OcclusionRect, Placement } from '../../lib/layerComposer/types'
import type { ComposerCopy } from './composerCopy'

export interface OcclusionToolsProps {
  copy: ComposerCopy
  placement: Placement
  frameW: number
  frameH: number
  painting: boolean
  brush: number
  disabled: boolean
  onPainting: (value: boolean) => void
  onBrush: (value: number) => void
  onChange: (change: (p: Placement) => Placement) => void
  onApply: (remainingOnly: boolean) => void
}

const FIELDS = ['x', 'y', 'w', 'h'] as const

interface RegionRowProps {
  copy: ComposerCopy
  rect: OcclusionRect
  index: number
  frameW: number
  frameH: number
  onPatch: (patch: Partial<OcclusionRect>) => void
  onRemove: () => void
}

function RegionRow({ copy, rect, index, frameW, frameH, onPatch, onRemove }: RegionRowProps) {
  return (
    <Flex gap={6} align="center" wrap="wrap">
      <Typography.Text type="secondary" style={{ minWidth: 64 }}>{copy.region(index + 1)}</Typography.Text>
      {FIELDS.map(field => (
        <InputNumber
          key={field}
          size="small"
          aria-label={copy.regionField(index + 1, field)}
          prefix={field}
          min={field === 'w' || field === 'h' ? 1 : 0}
          max={field === 'x' || field === 'w' ? frameW : frameH}
          precision={0}
          value={rect[field]}
          onChange={value => { if (typeof value === 'number') onPatch({ [field]: value }) }}
          style={{ width: 84 }}
        />
      ))}
      <Button size="small" danger icon={<DeleteOutlined />} aria-label={copy.removeRegion(index + 1)} onClick={onRemove} />
    </Flex>
  )
}

export default function OcclusionTools(props: OcclusionToolsProps) {
  const { copy, placement, painting, brush, disabled, onChange } = props
  const hasOcclusion = placement.behind || placement.rects.length > 0 || placement.strokes.length > 0
  const addRegion = () => onChange(p => ({
    ...p,
    rects: [...p.rects, { id: makeId('rect'), x: 0, y: 0, w: Math.max(1, Math.round(props.frameW / 2)), h: Math.max(1, Math.round(props.frameH / 2)) }],
  }))
  return (
    <Flex vertical gap={8} style={{ marginTop: 12, borderTop: '1px solid var(--ant-color-border-secondary, #eee)', paddingTop: 12 }}>
      <Space wrap align="center">
        <Button type={painting ? 'primary' : 'default'} icon={<AimOutlined />} disabled={disabled} aria-pressed={painting} onClick={() => props.onPainting(!painting)}>
          {painting ? copy.stopPaint : copy.paint}
        </Button>
        <label>
          {copy.brush}{' '}
          <InputNumber aria-label={copy.brush} size="small" min={1} max={64} precision={0} value={brush} onChange={value => props.onBrush(typeof value === 'number' ? value : 8)} style={{ width: 72 }} />
        </label>
        <Button disabled={!placement.strokes.length} onClick={() => onChange(p => ({ ...p, strokes: p.strokes.slice(0, -1) }))}>{copy.undoStroke}</Button>
        <Button danger icon={<DeleteOutlined />} disabled={!hasOcclusion} onClick={() => onChange(p => ({ ...p, rects: [], strokes: [], behind: false }))}>{copy.clearOcclusion}</Button>
        <Button icon={<CopyOutlined />} disabled={!hasOcclusion} onClick={() => props.onApply(false)}>{copy.applyOcclusionAll}</Button>
        <Button icon={<CopyOutlined />} disabled={!hasOcclusion} onClick={() => props.onApply(true)}>{copy.applyOcclusionRemaining}</Button>
      </Space>
      <Space wrap align="center">
        <Checkbox checked={placement.behind} disabled={disabled} onChange={event => onChange(p => ({ ...p, behind: event.target.checked }))}>{copy.behind}</Checkbox>
        <Button size="small" icon={<PlusOutlined />} disabled={disabled} onClick={addRegion}>{copy.addRegion}</Button>
      </Space>
      {placement.rects.map((rect, index) => (
        <RegionRow
          key={rect.id}
          copy={copy}
          rect={rect}
          index={index}
          frameW={props.frameW}
          frameH={props.frameH}
          onPatch={patch => onChange(p => ({ ...p, rects: p.rects.map(item => (item.id === rect.id ? { ...item, ...patch } : item)) }))}
          onRemove={() => onChange(p => ({ ...p, rects: p.rects.filter(item => item.id !== rect.id) }))}
        />
      ))}
    </Flex>
  )
}
