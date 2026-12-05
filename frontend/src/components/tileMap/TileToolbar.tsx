import { BorderOutlined, RedoOutlined, UndoOutlined } from '@ant-design/icons'
import { Button, Checkbox, Flex, InputNumber } from 'antd'
import { useLanguage } from '../../i18n/context'
import { TILE_MAP_MAX_BRUSH } from '../../lib/tileLayers'
import type { TileTool } from './TileMapCanvas'
import { useTileText } from './tileMapText'

export type BrushAction = 'paint' | 'erase' | 'border'

interface TileToolbarProps {
  disabled: boolean
  action: BrushAction
  tool: TileTool
  brushSize: number
  showGrid: boolean
  canBorder: boolean
  canUndo: boolean
  canRedo: boolean
  onAction: (action: BrushAction) => void
  onTool: (tool: TileTool) => void
  onBrushSize: (size: number) => void
  onShowGrid: (show: boolean) => void
  onUndo: () => void
  onRedo: () => void
  onFillBorder: () => void
}

export default function TileToolbar(props: TileToolbarProps) {
  const { t } = useLanguage()
  const text = useTileText()
  const { disabled, action, tool, brushSize, canBorder } = props
  const actionButton = (value: BrushAction, label: string) => (
    <Button disabled={disabled} aria-pressed={action === value} type={action === value ? 'primary' : 'default'}
      onClick={() => props.onAction(value)}>{label}</Button>
  )
  return (
    <Flex wrap="wrap" gap={8} align="center">
      {actionButton('paint', t('tileMapPaint'))}
      {actionButton('erase', t('tileMapErase'))}
      {canBorder && actionButton('border', text('paintBorder'))}
      <Button disabled={disabled} icon={<BorderOutlined />} aria-pressed={tool === 'rect'} type={tool === 'rect' ? 'primary' : 'default'}
        onClick={() => props.onTool(tool === 'rect' ? 'brush' : 'rect')}>{text('rectangle')}</Button>
      <label>{text('brushSize')}{' '}
        <InputNumber size="small" aria-label={text('brushSize')} min={1} max={TILE_MAP_MAX_BRUSH} precision={0} value={brushSize}
          disabled={disabled || tool === 'rect'} style={{ width: 64 }}
          onChange={value => { if (value !== null && value >= 1 && value <= TILE_MAP_MAX_BRUSH) props.onBrushSize(value) }} />
      </label>
      <Button aria-label={text('undo')} title={`${text('undo')} (Ctrl+Z)`} icon={<UndoOutlined />} disabled={disabled || !props.canUndo} onClick={props.onUndo} />
      <Button aria-label={text('redo')} title={`${text('redo')} (Ctrl+Y)`} icon={<RedoOutlined />} disabled={disabled || !props.canRedo} onClick={props.onRedo} />
      <Checkbox checked={props.showGrid} onChange={event => props.onShowGrid(event.target.checked)}>{text('showGrid')}</Checkbox>
      {canBorder && <Button disabled={disabled} onClick={props.onFillBorder}>{text('fillBorder')}</Button>}
    </Flex>
  )
}
