// Region-tiled terrain export settings: region count (auto, off or N × N), the detail-grid switch, and what the export
// will write, with a memory warning when the estimate is over what this device should give it. While the Godot
// editor add-on is included the terrain is one editable mesh, so the settings are disabled and the export is one mesh.
import { Alert, Typography } from 'antd'
import type { CSSProperties } from 'react'
import { isLargeOutput } from '../lib/worldLargeGrid'
import { regionMemoryLimit, regionPlanForOptions } from '../lib/worldRegionPlan'
import { REGION_TILES, type RegionTiles, type WorldOptions } from '../lib/worldTypes'
import type { worldCopy } from './worldGeneratorCopy'

interface Props {
  options: WorldOptions
  copy: typeof worldCopy.en
  onChange: <K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) => void
  /** A world refined in the Terrain Editor: generated on its own grid; its regions may still use the detail grid. */
  refined?: boolean
  /** The export includes the Godot editor add-on: its SpriteBookTerrain is one mesh, never region-tiled. */
  editable?: boolean
}

const block: CSSProperties = { display: 'block' }

export default function WorldRegionSettings({ options, copy: c, onChange, refined = false, editable = false }: Props) {
  const plan = editable ? null : regionPlanForOptions(options, refined)
  // Large output already generates on the detail grid, so the switch has nothing to change.
  const large = isLargeOutput(options, refined)
  const limit = regionMemoryLimit()
  const name = (v: RegionTiles) => v === 'auto' ? c.regionAuto : v === 'off' ? c.regionOff : `${v} × ${v}`
  return <>
    <label style={block}>{c.regionTiles} <select aria-label={c.regionTiles} value={String(options.regionTiles)} disabled={editable}
      onChange={event => onChange('regionTiles', REGION_TILES.find(v => String(v) === event.target.value) ?? options.regionTiles)}>
      {REGION_TILES.map(v => <option key={String(v)} value={String(v)}>{name(v)}</option>)}
    </select></label>
    <label style={block}><input type="checkbox" checked={options.regionDetail} disabled={editable || large || options.regionTiles === 'off'}
      onChange={event => onChange('regionDetail', event.target.checked)} /> {c.regionDetail}</label>
    {editable && <Alert type="info" showIcon data-testid="region-addon" title={c.addonOneTerrain} />}
    <Typography.Text type="secondary" data-testid="region-plan">{plan ? c.regionPlan(plan) : c.regionSingle}</Typography.Text>
    {plan && plan.megabytes > limit && <Alert type="warning" showIcon title={c.regionMemory(plan.megabytes, limit)} />}
  </>
}
