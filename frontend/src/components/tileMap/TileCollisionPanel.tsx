import { Checkbox, Flex, Switch, Typography } from 'antd'
import type { TileCollisionSettings } from '../../lib/tileCollision'
import { useTileModelText } from './tileModelText'

interface TileCollisionPanelProps {
  /** Terrains the map can mark solid: its rule's terrain or the terrains of its relation sets. */
  terrains: readonly string[]
  settings: TileCollisionSettings
  /** The palette tile selected now, which can be marked to block as a whole. */
  selectedTile: number
  /** Kinds of tile in use that block somewhere. */
  blockingKinds: number
  show: boolean
  disabled: boolean
  onChange: (settings: TileCollisionSettings) => void
  onShow: (show: boolean) => void
}

/**
 * Which terrains and tiles block characters. Ticking a terrain makes every tile showing it solid there (a transition
 * tile only along its band of that terrain); ticking the selected tile makes it block as a whole.
 */
export default function TileCollisionPanel({ terrains, settings, selectedTile, blockingKinds, show, disabled, onChange, onShow }: TileCollisionPanelProps) {
  const text = useTileModelText()
  const toggle = (list: readonly string[], name: string, on: boolean) => on ? [...list, name] : list.filter(item => item !== name)
  const tileBlocks = settings.solidTiles.includes(selectedTile)
  return <Flex vertical gap={6} role="region" aria-label={text('collision')}>
    <Typography.Text strong>{text('collision')}</Typography.Text>
    <Typography.Text type="secondary">{text('collisionHint')}</Typography.Text>
    {terrains.map(name => <Checkbox key={name} disabled={disabled} checked={settings.solidTerrains.includes(name)}
      onChange={event => onChange({ ...settings, solidTerrains: toggle(settings.solidTerrains, name, event.target.checked) })}>
      {text('collisionBlocks', { name })}
    </Checkbox>)}
    {selectedTile >= 0 && <Checkbox disabled={disabled} checked={tileBlocks}
      onChange={event => onChange({
        ...settings,
        solidTiles: event.target.checked ? [...settings.solidTiles, selectedTile].sort((a, b) => a - b) : settings.solidTiles.filter(tile => tile !== selectedTile),
      })}>
      {/* Numbered from 1, as the palette labels its tiles. */}
      {text('collisionTile', { n: selectedTile + 1 })}
    </Checkbox>}
    <Typography.Text role="status" type={blockingKinds ? undefined : 'secondary'}>
      {blockingKinds ? text('collisionCount', { n: blockingKinds }) : text('collisionNone')}
    </Typography.Text>
    <label><Switch size="small" checked={show} disabled={disabled} onChange={onShow} aria-label={text('collisionShow')} /> {text('collisionShow')}</label>
  </Flex>
}
