import { CloseOutlined } from '@ant-design/icons'
import { Button, Flex, Typography } from 'antd'
import type { TileVariations } from '../../lib/tileLayers'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileText } from './tileMapText'

const CHIP = 28

interface TileVariationsPanelProps {
  atlas: PaletteAtlas
  base: number
  variations: TileVariations
  picking: boolean
  disabled: boolean
  onPicking: (picking: boolean) => void
  onRemove: (tile: number) => void
}

/** Variation group of the selected tile. While picking, palette clicks add variations instead of selecting. */
export default function TileVariationsPanel({ atlas, base, variations, picking, disabled, onPicking, onRemove }: TileVariationsPanelProps) {
  const text = useTileText()
  const list = variations[base] ?? []
  return (
    <Flex vertical gap={6} role="group" aria-label={text('variations')}>
      <Flex justify="space-between" align="center" gap={8}>
        <Typography.Text strong>{text('variations')} · #{base + 1}</Typography.Text>
        <Button size="small" type={picking ? 'primary' : 'default'} aria-pressed={picking} disabled={disabled}
          onClick={() => onPicking(!picking)}>{text(picking ? 'doneVariations' : 'addVariations')}</Button>
      </Flex>
      {picking && <Typography.Text type="warning">{text('variationHint', { n: base + 1 })}</Typography.Text>}
      <Flex wrap="wrap" gap={4}>
        {list.length === 0 && <Typography.Text type="secondary">{text('noVariations')}</Typography.Text>}
        {list.map(tile => (
          <Button key={tile} size="small" aria-label={text('removeVariation', { n: tile + 1 })} disabled={disabled}
            onClick={() => onRemove(tile)} style={{ height: 'auto', padding: 2 }}>
            <Flex align="center" gap={2}><TileThumb atlas={atlas} index={tile} size={CHIP} /><CloseOutlined /></Flex>
          </Button>
        ))}
      </Flex>
    </Flex>
  )
}
