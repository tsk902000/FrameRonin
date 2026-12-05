import { useId, type Dispatch, type SetStateAction } from 'react'
import { Flex, InputNumber, Select } from 'antd'
import { useLanguage } from '../../i18n/context'
import { isoTileError } from '../../lib/tileIsometric'
import { TILE_MAP_MAX_SIDE, TILE_MAP_MAX_TILE_SIZE, type AtlasSpacing, type TileMapGrid } from '../../lib/tileMapProject'
import { useTileText } from './tileMapText'

const MAP_FIELDS = [['columns', 'tileMapColumns'], ['rows', 'tileMapRows']] as const
const TILE_FIELDS = [['tileWidth', 'tileMapTileWidth'], ['tileHeight', 'tileMapTileHeight']] as const
const SPACING_FIELDS = ['marginX', 'marginY', 'gapX', 'gapY'] as const
const MAX_SPACING = 4096
const ISO_SIZES = [8, 16, 32, 64, 128, 256].flatMap(h => [1, 2, 3, 4].map(k => ({ tileWidth: h * k, tileHeight: h })))
  .filter(size => !isoTileError(size))
const SPACING_LABELS = {
  en: ['Atlas import spacing (px)', 'Horizontal margin', 'Vertical margin', 'Horizontal gutter', 'Vertical gutter'],
  zh: ['图集导入间距（像素）', '左右边距', '上下边距', '水平间隙', '垂直间隙'],
  ja: ['アトラス読み込み間隔（px）', '左右の余白', '上下の余白', '横の間隔', '縦の間隔'],
}

interface TileGridFieldsProps {
  grid: TileMapGrid
  iso: boolean
  /** Tile size is fixed by the rule atlas while an autotile rule is active. */
  ruleLocked: boolean
  loading: boolean
  spacing: AtlasSpacing
  onResize: (next: TileMapGrid) => void
  onSpacing: Dispatch<SetStateAction<AtlasSpacing>>
}

/** Tile size, map size and atlas import spacing inputs. */
export default function TileGridFields({ grid, iso, ruleLocked, loading, spacing, onResize, onSpacing }: TileGridFieldsProps) {
  const { t, lang } = useLanguage()
  const text = useTileText()
  const id = useId()
  const spacingLabels = SPACING_LABELS[lang]
  const resizeField = (key: keyof TileMapGrid, value: number | null) => {
    if (value !== null && value !== grid[key]) onResize({ ...grid, [key]: value })
  }
  return (
    <>
      <Flex wrap="wrap" gap={12}>
        {!iso && TILE_FIELDS.map(([key, label]) => (
          <Flex vertical key={key} gap={4}>
            <label htmlFor={`${id}-${key}`}>{t(label)}</label>
            <InputNumber id={`${id}-${key}`} value={grid[key]} min={1} max={TILE_MAP_MAX_TILE_SIZE} precision={0} style={{ width: 88 }}
              disabled={loading || ruleLocked} onChange={value => resizeField(key, value)} />
          </Flex>
        ))}
        {iso && <Flex vertical gap={4}>
          <label htmlFor={`${id}-iso-size`}>{text('tileSize')}</label>
          <Select id={`${id}-iso-size`} value={`${grid.tileWidth}x${grid.tileHeight}`} disabled={loading || ruleLocked} style={{ width: 110 }}
            options={ISO_SIZES.map(size => ({ value: `${size.tileWidth}x${size.tileHeight}`, label: `${size.tileWidth} × ${size.tileHeight}` }))}
            onChange={(value: string) => {
              const [tileWidth, tileHeight] = value.split('x').map(Number)
              onResize({ ...grid, tileWidth, tileHeight })
            }} />
        </Flex>}
        {MAP_FIELDS.map(([key, label]) => (
          <Flex vertical key={key} gap={4}>
            <label htmlFor={`${id}-${key}`}>{t(label)}</label>
            <InputNumber id={`${id}-${key}`} value={grid[key]} min={1} max={TILE_MAP_MAX_SIDE} precision={0} style={{ width: 88 }}
              disabled={loading} onChange={value => resizeField(key, value)} />
          </Flex>
        ))}
      </Flex>
      <details>
        <summary>{spacingLabels[0]}</summary>
        <Flex wrap="wrap" gap={12}>
          {SPACING_FIELDS.map((key, index) => <Flex vertical key={key}>
            <label htmlFor={id + key}>{spacingLabels[index + 1]}</label>
            <InputNumber id={id + key} value={spacing[key]} min={0} max={MAX_SPACING} precision={0} disabled={loading}
              onChange={value => onSpacing(prev => ({ ...prev, [key]: value ?? 0 }))} />
          </Flex>)}
        </Flex>
      </details>
    </>
  )
}
