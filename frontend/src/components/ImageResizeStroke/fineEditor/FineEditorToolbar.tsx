import { Button, Checkbox, ColorPicker, Segmented, Slider, Space, Tooltip, Typography } from 'antd'
import {
  AimOutlined, BgColorsOutlined, BorderOuterOutlined, DeleteOutlined, DragOutlined, EditOutlined, EyeOutlined,
  LineOutlined, BorderOutlined,
} from '@ant-design/icons'
import { useLanguage } from '../../../i18n/context'
import type { SelectionShape } from '../../../lib/fineEditor/selection'
import type { FineEditorCopy } from './fineEditorCopy'
import { TOOL_KEYS, type Tool, type ToolSettings } from './types'

const { Text } = Typography

export interface SelectionActions {
  ready: boolean
  /** False while the active layer is hidden: actions that change its pixels are disabled. */
  editable: boolean
  canPaste: boolean
  copy: () => void
  paste: () => void
  remove: () => void
  clear: () => void
  toLayer: () => void
}

export interface FineEditorToolbarProps {
  tool: Tool
  onTool: (tool: Tool) => void
  settings: ToolSettings
  onSettings: (patch: Partial<ToolSettings>) => void
  selection: SelectionActions
  c: FineEditorCopy
}

function SizeSlider({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <Space align="center" size={6}>
      <Text type="secondary" style={{ fontSize: 12 }}>{label}: {value}</Text>
      <Slider aria-label={label} min={1} max={max} value={value} onChange={onChange} style={{ width: 96 }} />
    </Space>
  )
}

function ToolOptions({ tool, settings, onSettings, selection, c }: Omit<FineEditorToolbarProps, 'onTool'>) {
  const { t } = useLanguage()
  const colour = (
    <ColorPicker value={settings.color} onChange={(_: unknown, hex: string) => onSettings({ color: hex || '#000000' })} showText size="small" />
  )
  if (tool === 'brush' || tool === 'line' || tool === 'rectangle' || tool === 'ellipse' || tool === 'fill') {
    return (
      <Space wrap align="center">
        <Text type="secondary" style={{ fontSize: 12 }}>{t('imgFineEditorBrushColor')}:</Text>
        {colour}
        {tool === 'fill'
          ? <Space align="center" size={6}><Text type="secondary" style={{ fontSize: 12 }}>{c.fillTolerance}: {settings.fillTolerance}</Text>
            <Slider aria-label={c.fillTolerance} min={0} max={255} value={settings.fillTolerance} onChange={(v) => onSettings({ fillTolerance: v })} style={{ width: 96 }} /></Space>
          : <SizeSlider label={tool === 'brush' ? t('imgFineEditorBrushSize') : c.lineWidth} value={settings.brushSize} max={32} onChange={(v) => onSettings({ brushSize: v })} />}
        {(tool === 'rectangle' || tool === 'ellipse') && (
          <Checkbox checked={settings.filledShape} onChange={(e) => onSettings({ filledShape: e.target.checked })}>{c.filledShape}</Checkbox>
        )}
      </Space>
    )
  }
  if (tool === 'eraser') return <SizeSlider label={t('imgFineEditorEraserSize')} value={settings.eraserSize} max={64} onChange={(v) => onSettings({ eraserSize: v })} />
  if (tool === 'superEraser') {
    return (
      <Space wrap align="center">
        <SizeSlider label={t('imgFineEditorSuperEraserTolerance')} value={settings.tolerance} max={100} onChange={(v) => onSettings({ tolerance: v })} />
        <Tooltip title={c.wholeImageHint}>
          <Checkbox checked={settings.wholeImage} onChange={(e) => onSettings({ wholeImage: e.target.checked })}>{c.wholeImage}</Checkbox>
        </Tooltip>
        <Text type="secondary" style={{ fontSize: 12 }}>{settings.wholeImage ? c.wholeImageHint : ''}</Text>
      </Space>
    )
  }
  if (tool === 'selectMove') {
    return (
      <Space wrap align="center">
        <Segmented size="small" aria-label={c.selectionShape} value={settings.selectionShape} onChange={(v) => onSettings({ selectionShape: v as SelectionShape })}
          options={[{ value: 'rectangle', label: c.shapeRect }, { value: 'ellipse', label: c.shapeEllipse }, { value: 'polygon', label: c.shapePolygon }, { value: 'freehand', label: c.shapeFreehand }]} />
        <Button size="small" disabled={!selection.ready} onClick={selection.copy}>{c.copy}</Button>
        <Button size="small" disabled={!selection.canPaste} onClick={selection.paste}>{c.paste}</Button>
        <Button size="small" disabled={!selection.ready || !selection.editable} onClick={selection.toLayer}>{c.toLayer}</Button>
        <Button size="small" danger disabled={!selection.ready || !selection.editable} onClick={selection.remove}>{c.removeSelection}</Button>
        <Button size="small" disabled={!selection.ready} onClick={selection.clear}>{c.clearSelection}</Button>
        <Text type="secondary" style={{ fontSize: 12, maxWidth: 520 }}>{settings.selectionShape === 'polygon' ? c.polygonHint : c.selectionHint}</Text>
      </Space>
    )
  }
  return null
}

/** Tool buttons (with single-key hints) plus the options of the active tool. */
export default function FineEditorToolbar(props: FineEditorToolbarProps) {
  const { tool, onTool, c } = props
  const { t } = useLanguage()
  const tools: { id: Tool; name: string; icon: React.ReactNode }[] = [
    { id: 'brush', name: t('imgFineEditorBrush'), icon: <EditOutlined /> },
    { id: 'eraser', name: t('imgFineEditorEraser'), icon: <DeleteOutlined /> },
    { id: 'eyedropper', name: t('imgFineEditorEyedropper'), icon: <EyeOutlined /> },
    { id: 'superEraser', name: t('imgFineEditorSuperEraser'), icon: <AimOutlined /> },
    { id: 'fill', name: c.fill, icon: <BgColorsOutlined /> },
    { id: 'line', name: c.line, icon: <LineOutlined /> },
    { id: 'rectangle', name: c.rectangle, icon: <BorderOutlined /> },
    { id: 'ellipse', name: c.ellipse, icon: <span style={{ display: 'inline-block', width: 12, height: 9, border: '1.5px solid currentColor', borderRadius: '50%' }} /> },
    { id: 'selectMove', name: c.select, icon: <BorderOuterOutlined /> },
    { id: 'pan', name: c.pan, icon: <DragOutlined /> },
  ]
  const hint = (id: Tool) => (id === 'ellipse' ? 'Shift+U' : id === 'pan' ? 'Space' : TOOL_KEYS[id])
  return (
    <Space orientation="vertical" size={8} style={{ width: '100%' }}>
      <Space wrap size={4} role="toolbar" aria-label={c.tools}>
        {tools.map(({ id, name, icon }) => (
          <Tooltip key={id} title={`${name} · ${hint(id)}`}>
            <Button aria-label={name} aria-pressed={tool === id} type={tool === id ? 'primary' : 'default'} icon={icon} onClick={() => onTool(id)}>
              {name}
            </Button>
          </Tooltip>
        ))}
      </Space>
      <ToolOptions {...props} />
    </Space>
  )
}
