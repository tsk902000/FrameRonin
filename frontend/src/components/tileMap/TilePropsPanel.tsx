import { DeleteOutlined } from '@ant-design/icons'
import { Button, Flex, InputNumber, Typography } from 'antd'
import type { TileProp } from '../../lib/tileProps'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileText } from './tileMapText'

const PREVIEW = 14

interface TilePropsPanelProps {
  atlas: PaletteAtlas
  props: readonly TileProp[]
  activeId?: string
  canGroup: boolean
  /** Why the current palette range cannot be grouped (size or count limit), shown under the hint. */
  notice?: string
  manual: boolean
  disabled: boolean
  /** Background tile for the next grouped prop (-1 for none). */
  background: number
  onBackground: (tile: number) => void
  onGroup: () => void
  onSelect: (id: string | undefined) => void
  onDelete: (id: string) => void
}

function PropPreview({ atlas, prop }: { atlas: PaletteAtlas; prop: TileProp }) {
  return (
    <span aria-hidden style={{ display: 'grid', gridTemplateColumns: `repeat(${prop.columns}, max-content)` }}>
      {prop.tiles.map((tile, index) => tile >= 0
        ? <TileThumb key={index} atlas={atlas} index={tile} size={PREVIEW} />
        : <span key={index} style={{ width: PREVIEW, height: PREVIEW }} />)}
    </span>
  )
}

type BackgroundFieldProps = Pick<TilePropsPanelProps, 'atlas' | 'background' | 'disabled' | 'onBackground'>

function BackgroundField({ atlas, background, disabled, onBackground }: BackgroundFieldProps) {
  const text = useTileText()
  const count = atlas.columns * atlas.rows
  return (
    <Flex vertical gap={2}>
      <Flex align="center" gap={6}>
        <label>{text('propBackground')}{' '}
          <InputNumber size="small" aria-label={text('propBackground')} min={0} max={count} precision={0} style={{ width: 70 }}
            value={background >= 0 ? background + 1 : null} placeholder="—" disabled={disabled}
            onChange={value => onBackground(typeof value === 'number' && value >= 1 && value <= count ? value - 1 : -1)} />
        </label>
        {background >= 0 && <TileThumb atlas={atlas} index={background} size={PREVIEW * 2} />}
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{text('propBackgroundHint')}</Typography.Text>
    </Flex>
  )
}

/** Props grouped from a palette rectangle (or one tile with a background); the active prop replaces the brush with a stamp. */
export default function TilePropsPanel(panel: TilePropsPanelProps) {
  const { atlas, props, activeId, canGroup, notice, manual, disabled, onGroup, onSelect, onDelete } = panel
  const text = useTileText()
  return (
    <Flex vertical gap={6} role="group" aria-label={text('props')}>
      <Flex justify="space-between" align="center" gap={8}>
        <Typography.Text strong>{text('props')}</Typography.Text>
        <Button size="small" disabled={disabled || !manual || !canGroup} onClick={onGroup}>{text('groupProp')}</Button>
      </Flex>
      <Typography.Text type="secondary">{text(manual ? 'propHint' : 'propManual')}</Typography.Text>
      {manual && <BackgroundField atlas={atlas} background={panel.background} disabled={disabled} onBackground={panel.onBackground} />}
      {manual && notice && <Typography.Text type="warning" role="status">{notice}</Typography.Text>}
      <Flex wrap="wrap" gap={6}>
        {props.map(prop => {
          const name = { name: prop.name }
          const active = prop.id === activeId
          return (
            <Flex key={prop.id} gap={2} align="center">
              <Button size="small" type={active ? 'primary' : 'default'} aria-pressed={active} aria-label={text('stampProp', name)}
                disabled={disabled || !manual} onClick={() => onSelect(active ? undefined : prop.id)} style={{ height: 'auto', padding: 3 }}>
                <Flex align="center" gap={4}>
                  <PropPreview atlas={atlas} prop={prop} />{prop.name}
                  {prop.background !== undefined && <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {text('propBackgroundOf', { n: prop.background + 1 })}</Typography.Text>}
                </Flex>
              </Button>
              <Button size="small" type="text" danger aria-label={text('deleteProp', name)} disabled={disabled}
                icon={<DeleteOutlined />} onClick={() => onDelete(prop.id)} />
            </Flex>
          )
        })}
      </Flex>
    </Flex>
  )
}
