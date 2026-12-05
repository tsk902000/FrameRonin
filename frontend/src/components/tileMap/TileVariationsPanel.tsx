import { CloseOutlined } from '@ant-design/icons'
import { Button, Flex, InputNumber, Typography } from 'antd'
import { TILE_VARIATION_MAX_WEIGHT, variationWeight, type TileVariations, type TileVariationWeights } from '../../lib/tileLayers'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileText } from './tileMapText'

const CHIP = 28

interface TileVariationsPanelProps {
  atlas: PaletteAtlas
  base: number
  variations: TileVariations
  weights: TileVariationWeights
  picking: boolean
  disabled: boolean
  onPicking: (picking: boolean) => void
  onRemove: (tile: number) => void
  /** Set one tile's weight (the base included); refused when every weight of the group would be 0. */
  onWeight: (tile: number, weight: number) => void
}

interface WeightRowProps {
  atlas: PaletteAtlas
  tile: number
  weight: number
  share: number
  disabled: boolean
  onWeight: (weight: number) => void
  onRemove?: () => void
}

function WeightRow({ atlas, tile, weight, share, disabled, onWeight, onRemove }: WeightRowProps) {
  const text = useTileText()
  const n = { n: tile + 1 }
  return (
    <Flex align="center" gap={6} data-variation-tile={tile}>
      <TileThumb atlas={atlas} index={tile} size={CHIP} />
      <Typography.Text style={{ minWidth: 34 }}>#{tile + 1}</Typography.Text>
      <InputNumber size="small" aria-label={text('variationWeight', n)} min={0} max={TILE_VARIATION_MAX_WEIGHT} precision={0}
        value={weight} disabled={disabled} style={{ width: 70 }}
        onChange={value => { if (typeof value === 'number' && value !== weight) onWeight(value) }} />
      <Typography.Text type="secondary" data-testid={`variation-share-${tile}`} style={{ minWidth: 40 }}>{share}%</Typography.Text>
      {onRemove && <Button size="small" type="text" aria-label={text('removeVariation', n)} disabled={disabled}
        icon={<CloseOutlined />} onClick={onRemove} />}
    </Flex>
  )
}

/** Variation group of the selected tile with a weight and share per tile. While picking, palette clicks add variations. */
export default function TileVariationsPanel(props: TileVariationsPanelProps) {
  const { atlas, base, variations, weights, picking, disabled, onPicking, onRemove, onWeight } = props
  const text = useTileText()
  const list = variations[base] ?? []
  const group = [base, ...list]
  const total = group.reduce((sum, tile) => sum + variationWeight(weights, base, tile), 0)
  const share = (tile: number) => total > 0 ? Math.floor(variationWeight(weights, base, tile) * 100 / total) : 0
  return (
    <Flex vertical gap={6} role="group" aria-label={text('variations')}>
      <Flex justify="space-between" align="center" gap={8}>
        <Typography.Text strong>{text('variations')} · #{base + 1}</Typography.Text>
        <Button size="small" type={picking ? 'primary' : 'default'} aria-pressed={picking} disabled={disabled}
          onClick={() => onPicking(!picking)}>{text(picking ? 'doneVariations' : 'addVariations')}</Button>
      </Flex>
      {picking && <Typography.Text type="warning">{text('variationHint', { n: base + 1 })}</Typography.Text>}
      {list.length === 0 && <Typography.Text type="secondary">{text('noVariations')}</Typography.Text>}
      {list.length > 0 && <>
        <Typography.Text type="secondary">{text('weightHint')}</Typography.Text>
        {group.map(tile => (
          <WeightRow key={tile} atlas={atlas} tile={tile} weight={variationWeight(weights, base, tile)} share={share(tile)} disabled={disabled}
            onWeight={weight => onWeight(tile, weight)} onRemove={tile === base ? undefined : () => onRemove(tile)} />
        ))}
      </>}
    </Flex>
  )
}
