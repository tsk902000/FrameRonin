// Region-tiled terrain export settings: region count (auto, off or N × N), the detail-grid switch, and what the export
// will write, with a memory warning when the estimate is over what this device should give it.
import { Alert, Typography } from 'antd'
import type { CSSProperties } from 'react'
import { detailSide } from '../lib/worldDetail'
import { planRegions, regionMemoryLimit } from '../lib/worldRegionPlan'
import { REGION_TILES, type RegionTiles, type WorldOptions } from '../lib/worldTypes'
import type { worldCopy } from './worldGeneratorCopy'

interface Props {
  options: WorldOptions
  copy: typeof worldCopy.en
  onChange: <K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) => void
  /** A world refined in the Terrain Editor tiles on its own grid, so the detail-grid switch does not apply. */
  refined?: boolean
}

const block: CSSProperties = { display: 'block' }

export default function WorldRegionSettings({ options, copy: c, onChange, refined = false }: Props) {
  const plan = planRegions({ options, side: options.side, detailSide: detailSide(options.heightmapSize), painted: refined })
  const limit = regionMemoryLimit()
  const name = (v: RegionTiles) => v === 'auto' ? c.regionAuto : v === 'off' ? c.regionOff : `${v} × ${v}`
  return <>
    <label style={block}>{c.regionTiles} <select aria-label={c.regionTiles} value={String(options.regionTiles)}
      onChange={event => onChange('regionTiles', REGION_TILES.find(v => String(v) === event.target.value) ?? options.regionTiles)}>
      {REGION_TILES.map(v => <option key={String(v)} value={String(v)}>{name(v)}</option>)}
    </select></label>
    {!refined && <label style={block}><input type="checkbox" checked={options.regionDetail} disabled={options.regionTiles === 'off'}
      onChange={event => onChange('regionDetail', event.target.checked)} /> {c.regionDetail}</label>}
    <Typography.Text type="secondary" data-testid="region-plan">{plan ? c.regionPlan(plan) : c.regionSingle}</Typography.Text>
    {plan && plan.megabytes > limit && <Alert type="warning" showIcon title={c.regionMemory(plan.megabytes, limit)} />}
  </>
}
