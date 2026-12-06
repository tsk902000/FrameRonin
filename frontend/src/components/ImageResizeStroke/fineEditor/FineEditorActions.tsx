import { useState } from 'react'
import { Button, ColorPicker, InputNumber, Space, Tooltip, Typography } from 'antd'
import { ExpandOutlined, ZoomInOutlined, ZoomOutOutlined, BorderInnerOutlined, CompressOutlined, AimOutlined } from '@ant-design/icons'
import type { FineEditorCopy } from './fineEditorCopy'

const { Text } = Typography

export type LayerOp = 'flipH' | 'flipV' | 'rotate180' | 'fillLayer' | 'grayscale' | 'invert' | 'lighten' | 'darken' | 'alphaBinary' | 'edgeCleanup'

export interface FineEditorActionsProps {
  editable: boolean
  grid: boolean
  onOp: (op: LayerOp) => void
  onQuantize: (colors: number) => void
  onPalette: () => void
  onStylePalette: () => void
  onStroke: (kind: 'outer' | 'inner', width: number, color: string) => void
  onZoom: (factor: number) => void
  onFit: () => void
  onGrid: () => void
  onExpand: () => void
  onCrosshair: () => void
  c: FineEditorCopy
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Space wrap size={4} align="center" role="group" aria-label={title}>
      <Text type="secondary" style={{ fontSize: 12, minWidth: 64 }}>{title}</Text>
      {children}
    </Space>
  )
}

/** Layer transform / colour / stroke actions on the active layer, plus view controls. */
export default function FineEditorActions(props: FineEditorActionsProps) {
  const { editable, grid, onOp, onQuantize, onPalette, onStylePalette, onStroke, onZoom, onFit, onGrid, onExpand, onCrosshair, c } = props
  const [colors, setColors] = useState(16)
  const [strokeWidth, setStrokeWidth] = useState(1)
  const [strokeColor, setStrokeColor] = useState('#000000')
  const op = (id: LayerOp, label: string) => <Button key={id} size="small" disabled={!editable} onClick={() => onOp(id)}>{label}</Button>
  return (
    <Space orientation="vertical" size={6} style={{ width: '100%' }}>
      <Group title={c.transform}>{op('flipH', c.flipH)}{op('flipV', c.flipV)}{op('rotate180', c.rotate180)}{op('fillLayer', c.fillLayer)}{op('edgeCleanup', c.edgeCleanup)}</Group>
      <Group title={c.layerColor}>
        <Button size="small" disabled={!editable} onClick={onPalette}>{c.palette}</Button>
        <Button size="small" disabled={!editable} onClick={onStylePalette}>{c.stylePalette}</Button>
        {op('alphaBinary', c.alphaBinary)}{op('grayscale', c.grayscale)}{op('invert', c.invert)}{op('lighten', c.lighten)}{op('darken', c.darken)}
        <InputNumber size="small" aria-label={c.colors} min={2} max={256} precision={0} value={colors} onChange={(v) => setColors(v ?? 16)} style={{ width: 70 }} />
        <Button size="small" disabled={!editable} onClick={() => onQuantize(colors)}>{c.quantize}</Button>
      </Group>
      <Group title={c.stroke}>
        <InputNumber size="small" aria-label={c.strokeWidth} min={1} max={32} precision={0} value={strokeWidth} onChange={(v) => setStrokeWidth(v ?? 1)} style={{ width: 64 }} />
        <ColorPicker size="small" value={strokeColor} onChange={(_: unknown, hex: string) => setStrokeColor(hex || '#000000')} />
        <Button size="small" disabled={!editable} onClick={() => onStroke('outer', strokeWidth, strokeColor)}>{c.outerStroke}</Button>
        <Button size="small" disabled={!editable} onClick={() => onStroke('inner', strokeWidth, strokeColor)}>{c.innerStroke}</Button>
      </Group>
      <Group title={c.view}>
        <Button size="small" aria-label={c.zoomIn} icon={<ZoomInOutlined />} onClick={() => onZoom(1.25)}>{c.zoomIn}</Button>
        <Button size="small" aria-label={c.zoomOut} icon={<ZoomOutOutlined />} onClick={() => onZoom(1 / 1.25)}>{c.zoomOut}</Button>
        <Button size="small" aria-label={c.fit} icon={<CompressOutlined />} onClick={onFit}>{c.fit}</Button>
        <Tooltip title={c.gridHint}><Button size="small" aria-pressed={grid} type={grid ? 'primary' : 'default'} icon={<BorderInnerOutlined />} onClick={onGrid}>{c.grid}</Button></Tooltip>
        <Tooltip title={c.expandHint}><Button size="small" icon={<ExpandOutlined />} onClick={onExpand}>{c.expand}</Button></Tooltip>
        <Tooltip title={c.crosshairHint}><Button size="small" icon={<AimOutlined />} disabled={!editable} onClick={onCrosshair}>{c.crosshair}</Button></Tooltip>
      </Group>
    </Space>
  )
}
