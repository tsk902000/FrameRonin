import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined } from '@ant-design/icons'
import { Button, Checkbox, Flex, InputNumber, Radio, Select, Typography, theme } from 'antd'
import {
  addTileLayer, cutoffLimit, moveTileLayer, removeTileLayer, sourceCellCount, sourceLayer, TILE_EDGES, TILE_MAX_COMPOSITE_LAYERS,
  TILE_ROTATIONS, updateTileLayer, type TileDefinition, type TileSetError, type TileSetModel, type TileSize, type TileSourceLayer,
  type TileSourceMeta,
} from '../../lib/tileDefinitions'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileModelText } from './tileModelText'

type ModelUpdate = (model: TileSetModel) => TileSetModel | TileSetError

interface TileDefinitionPanelProps {
  tile: number
  model?: TileSetModel
  /** Shown as the only source before the first edit turns the atlas into a tile set. */
  atlasSource?: TileSourceMeta
  size: TileSize
  palette?: PaletteAtlas
  disabled: boolean
  baking: boolean
  canPaste: boolean
  proxyPicking: boolean
  onEdit: (update: ModelUpdate) => void
  onCopy: () => void
  onPaste: () => void
  onDuplicate: () => void
  onProxyPicking: (picking: boolean) => void
  onClearProxy: () => void
}

interface LayerEditorProps {
  layer: TileSourceLayer
  index: number
  count: number
  sources: readonly TileSourceMeta[]
  size: TileSize
  disabled: boolean
  onPatch: (patch: Partial<TileSourceLayer>) => void
  onMove: (delta: number) => void
  onRemove: () => void
}

function LayerEditor({ layer, index, count, sources, size, disabled, onPatch, onMove, onRemove }: LayerEditorProps) {
  const text = useTileModelText()
  const { token } = theme.useToken()
  const n = { n: index + 1 }
  const meta = sources.find(source => source.id === layer.source)
  const cells = meta ? sourceCellCount(meta, size) : 1
  const square = size.tileWidth === size.tileHeight
  return (
    <Flex vertical gap={6} role="group" aria-label={text('layerN', n)}
      style={{ padding: 6, borderRadius: 6, border: `1px solid ${token.colorBorderSecondary}` }}>
      <Flex gap={6} align="center" wrap="wrap">
        <Typography.Text strong>{text('layerN', n)}</Typography.Text>
        <Select size="small" aria-label={text('source')} value={layer.source} disabled={disabled} style={{ minWidth: 120, flex: 1 }}
          options={sources.map(source => ({ value: source.id, label: source.name }))} onChange={source => onPatch({ source, cell: 0 })} />
        <InputNumber size="small" aria-label={text('sourceCell')} min={1} max={cells} value={layer.cell + 1} disabled={disabled}
          onChange={value => typeof value === 'number' && onPatch({ cell: Math.min(cells, Math.max(1, Math.round(value))) - 1 })} />
        <Button size="small" type="text" aria-label={text('moveLayerUp', n)} icon={<ArrowUpOutlined />} disabled={disabled || index === count - 1} onClick={() => onMove(1)} />
        <Button size="small" type="text" aria-label={text('moveLayerDown', n)} icon={<ArrowDownOutlined />} disabled={disabled || index === 0} onClick={() => onMove(-1)} />
        <Button size="small" type="text" danger aria-label={text('removeLayer', n)} icon={<DeleteOutlined />} disabled={disabled} onClick={onRemove} />
      </Flex>
      <Flex gap={8} align="center" wrap="wrap">
        <Radio.Group size="small" optionType="button" aria-label={text('rotation')} value={layer.rotation} disabled={disabled}
          options={TILE_ROTATIONS.map(rotation => ({ value: rotation, label: `${rotation}°`, disabled: !square && rotation % 180 !== 0 }))}
          onChange={event => onPatch({ rotation: event.target.value })} />
        <Checkbox checked={layer.flipX} disabled={disabled} onChange={event => onPatch({ flipX: event.target.checked })}>{text('flipX')}</Checkbox>
        <Checkbox checked={layer.flipY} disabled={disabled} onChange={event => onPatch({ flipY: event.target.checked })}>{text('flipY')}</Checkbox>
      </Flex>
      {!square && <Typography.Text type="secondary">{text('quarterTurns')}</Typography.Text>}
      <Flex gap={6} wrap="wrap">
        {TILE_EDGES.map(edge => (
          <label key={edge} style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
            {text(edge)}
            <InputNumber size="small" aria-label={text(edge)} min={0} max={cutoffLimit(size, edge)} value={layer.cutoff[edge]} disabled={disabled}
              style={{ width: 76 }} onChange={value => typeof value === 'number' && onPatch({ cutoff: { ...layer.cutoff, [edge]: value } })} />
          </label>
        ))}
      </Flex>
    </Flex>
  )
}

/** Live source settings of the selected tile: ordered layers with rotation, flips and per-edge cutoff, plus proxy and clipboard actions. */
export default function TileDefinitionPanel(props: TileDefinitionPanelProps) {
  const { tile, model, atlasSource, size, palette, disabled, baking, canPaste, proxyPicking, onEdit } = props
  const text = useTileModelText()
  const sources = model?.sources ?? (atlasSource ? [atlasSource] : [])
  const definition: TileDefinition | undefined = model?.tiles[tile] ?? (atlasSource ? { layers: [sourceLayer(atlasSource.id, tile)] } : undefined)
  const target = model?.proxies[tile]
  const locked = disabled || target !== undefined
  const n = { n: tile + 1 }
  if (!definition) return null
  return (
    <Flex vertical gap={8} role="region" aria-label={text('definition')}>
      <Flex align="center" gap={8}>
        {palette && <TileThumb atlas={palette} index={tile} size={32} />}
        <Typography.Text strong>{text('definitionTitle', n)}</Typography.Text>
        {baking && <Typography.Text type="secondary" role="status">{text('baking')}</Typography.Text>}
      </Flex>
      <Typography.Text type="secondary">{text('definitionHint')}</Typography.Text>
      {target !== undefined && <Typography.Text type="warning" role="status">{text('proxyOf', { n: target + 1 })}</Typography.Text>}
      {proxyPicking && <Typography.Text type="warning" role="status">{text('proxyPick', n)}</Typography.Text>}
      {target === undefined && <Typography.Text>{text('composition')}</Typography.Text>}
      {target === undefined && !definition.layers.length && <Typography.Text type="secondary">{text('blankTile')}</Typography.Text>}
      {target === undefined && definition.layers.map((layer, index) => (
        <LayerEditor key={index} layer={layer} index={index} count={definition.layers.length} sources={sources} size={size} disabled={locked}
          onPatch={patch => onEdit(next => updateTileLayer(next, tile, index, patch, size))}
          onMove={delta => onEdit(next => moveTileLayer(next, tile, index, delta))}
          onRemove={() => onEdit(next => removeTileLayer(next, tile, index))} />
      ))}
      <Flex gap={6} wrap="wrap">
        <Button size="small" disabled={locked || !sources.length || definition.layers.length >= TILE_MAX_COMPOSITE_LAYERS}
          onClick={() => onEdit(next => addTileLayer(next, tile, sourceLayer(next.sources[0].id, 0)))}>{text('addLayer')}</Button>
        <Button size="small" disabled={disabled} onClick={props.onCopy}>{text('copySource')}</Button>
        <Button size="small" disabled={locked || !canPaste} onClick={props.onPaste}>{text('pasteSource')}</Button>
        <Button size="small" disabled={disabled} onClick={props.onDuplicate}>{text('duplicateTile')}</Button>
        {target !== undefined
          ? <Button size="small" disabled={disabled} onClick={props.onClearProxy}>{text('clearProxy')}</Button>
          : <Button size="small" type={proxyPicking ? 'primary' : 'default'} aria-pressed={proxyPicking} disabled={disabled}
            onClick={() => props.onProxyPicking(!proxyPicking)}>{proxyPicking ? text('cancel') : text('setProxy')}</Button>}
      </Flex>
    </Flex>
  )
}
