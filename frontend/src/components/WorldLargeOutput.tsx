// Large output switch of the World Generator settings: with a 2048/4096 heightmap, the whole generator (rivers, roads,
// towns, climate, plants) can run on the 513/1025 detail grid. Refined terrains and add-on exports keep their own grid.
import { Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { detailSide } from '../lib/worldDetail'
import { generatorMegabytes } from '../lib/worldLargeGrid'
import type { WorldOptions } from '../lib/worldTypes'
import { worldLargeCopy } from './worldLargeCopy'

interface Props {
  options: WorldOptions
  onChange: (value: boolean) => void
  /** The world is generated on a terrain refined in the Terrain Editor (its own grid). */
  refined: boolean
  /** The export includes the Godot editor add-on (one editable terrain mesh). */
  editable: boolean
}

export default function WorldLargeOutput({ options, onChange, refined, editable }: Props) {
  const { lang } = useLanguage()
  const c = worldLargeCopy[lang]
  const side = detailSide(options.heightmapSize)
  if (!side) return null
  const disabled = refined || editable
  return <div data-testid="large-output">
    <label style={{ display: 'block' }}>
      <input type="checkbox" checked={options.detailGenerator && !disabled} disabled={disabled} onChange={event => onChange(event.target.checked)} /> {c.detailGenerator(side)}
    </label>
    <Typography.Text type="secondary">
      {refined ? c.refinedGrid : editable ? c.addonGrid : c.detailGeneratorHint(generatorMegabytes(side), options.side)}
    </Typography.Text>
  </div>
}
