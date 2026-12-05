import { useState } from 'react'
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EyeInvisibleOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Input, Tag, Typography, theme } from 'antd'
import { TILE_LAYER_NAME_LENGTH, TILE_MAP_MAX_LAYERS, type TileLayer } from '../../lib/tileLayers'
import { useTileText } from './tileMapText'
import { useTileModelText } from './tileModelText'

interface TileLayersPanelProps {
  layers: readonly TileLayer[]
  activeId: string
  disabled: boolean
  onSelect: (id: string) => void
  onAdd: () => void
  /** Add a decoration layer (raw tiles the autotile rule never changes). */
  onAddDecor?: () => void
  onRename: (id: string, name: string) => void
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onMove: (id: string, delta: number) => void
}

interface LayerRowProps extends Omit<TileLayersPanelProps, 'layers' | 'activeId' | 'onAdd' | 'onAddDecor'> {
  layer: TileLayer
  active: boolean
  index: number
  count: number
}

function LayerRow({ layer, active, index, count, disabled, onSelect, onRename, onToggle, onDelete, onMove }: LayerRowProps) {
  const text = useTileText()
  const modelText = useTileModelText()
  const { token } = theme.useToken()
  const [draft, setDraft] = useState<string>()
  const name = { name: layer.name }
  const commit = () => {
    const value = draft?.trim()
    if (value && value !== layer.name) onRename(layer.id, value.slice(0, TILE_LAYER_NAME_LENGTH))
    setDraft(undefined)
  }
  return (
    <Flex gap={4} align="center" data-layer-id={layer.id}
      style={{ padding: 4, borderRadius: 6, border: `1px solid ${active ? token.colorPrimary : token.colorBorderSecondary}`, background: active ? token.colorPrimaryBg : undefined }}>
      <Button size="small" type="text" aria-label={text('toggleLayer', name)} aria-pressed={!layer.visible} disabled={disabled}
        icon={layer.visible ? <EyeOutlined /> : <EyeInvisibleOutlined />} onClick={() => onToggle(layer.id)} />
      <Button size="small" type={active ? 'primary' : 'default'} aria-pressed={active} aria-label={text('selectLayer', name)}
        disabled={disabled} onClick={() => onSelect(layer.id)}>{index + 1}</Button>
      <Input size="small" aria-label={text('layerNameInput')} value={draft ?? layer.name} maxLength={TILE_LAYER_NAME_LENGTH} disabled={disabled}
        onChange={event => setDraft(event.target.value)} onBlur={commit} onPressEnter={commit} style={{ minWidth: 0, flex: 1 }} />
      {layer.raw && <Tag color="gold" title={modelText('decorHint')} style={{ marginInlineEnd: 0 }}>{modelText('decorTag')}</Tag>}
      <Button size="small" type="text" aria-label={text('layerUp', name)} disabled={disabled || index === count - 1}
        icon={<ArrowUpOutlined />} onClick={() => onMove(layer.id, 1)} />
      <Button size="small" type="text" aria-label={text('layerDown', name)} disabled={disabled || index === 0}
        icon={<ArrowDownOutlined />} onClick={() => onMove(layer.id, -1)} />
      <Button size="small" type="text" danger aria-label={text('deleteLayer', name)} disabled={disabled || count <= 1}
        icon={<DeleteOutlined />} onClick={() => onDelete(layer.id)} />
    </Flex>
  )
}

/** Layer list, top layer first. Layers draw bottom-up in array order. */
export default function TileLayersPanel(props: TileLayersPanelProps) {
  const text = useTileText()
  const modelText = useTileModelText()
  const { layers, activeId, disabled, onAdd, onAddDecor } = props
  const ordered = layers.map((layer, index) => ({ layer, index })).reverse()
  const full = disabled || layers.length >= TILE_MAP_MAX_LAYERS
  return (
    <Flex vertical gap={6} role="group" aria-label={text('layers')}>
      <Flex justify="space-between" align="center" wrap="wrap" gap={4}>
        <Typography.Text strong>{text('layers')}</Typography.Text>
        <Flex gap={4} wrap="wrap">
          <Button size="small" icon={<PlusOutlined />} disabled={full} onClick={onAdd}>{text('newLayer')}</Button>
          {onAddDecor && <Button size="small" icon={<PlusOutlined />} disabled={full} title={modelText('decorHint')} onClick={onAddDecor}>
            {modelText('newDecorLayer')}
          </Button>}
        </Flex>
      </Flex>
      {ordered.map(({ layer, index }) => (
        <LayerRow key={layer.id} {...props} layer={layer} index={index} count={layers.length} active={layer.id === activeId} />
      ))}
    </Flex>
  )
}
