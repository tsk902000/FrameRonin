import { Alert, Button, Flex, Typography } from 'antd'
import type { CSSProperties, ReactNode } from 'react'
import { heightmapMegabytes, LARGE_HEIGHTMAP } from '../lib/worldRasters'
import {
  HEIGHTMAP_SIZES, PAD_SHAPES, WORLD_CLIMATES, WORLD_SHAPES, WORLD_SIDES, WORLD_WEATHER, type WorldOptions,
} from '../lib/worldTypes'
import { randomSeed, worldCopy } from './worldGeneratorCopy'
import WorldLargeOutput from './WorldLargeOutput'
import WorldRegionSettings from './WorldRegionSettings'

type NumberKey = 'span' | 'water' | 'siteCount' | 'density' | 'ridges' | 'terraces' | 'erosion' | 'rivers' | 'padRadius' | 'padAspect' | 'exportScale'
type ChoiceKey = 'shape' | 'climate' | 'side' | 'padShape' | 'weather' | 'heightmapSize'

interface Props {
  options: WorldOptions
  copy: typeof worldCopy.en
  onChange: <K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) => void
  /** Options whose controls are left out (for example when another tool fixes them). */
  hidden?: readonly (keyof WorldOptions)[]
  /** The world is generated on a terrain refined in the Terrain Editor (its regions stay on that grid). */
  refined?: boolean
  /** The export includes the Godot editor add-on, so its terrain is one mesh (region settings are disabled). */
  editable?: boolean
}

const block: CSSProperties = { display: 'block' }
const slider: CSSProperties = { display: 'block', width: '100%' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Flex vertical gap={10}>
    <Typography.Text strong>{title}</Typography.Text>
    {children}
  </Flex>
}

/** Every world option, grouped into world, landform, water and roads, towns, environment and export. */
export default function WorldSettings({ options, copy: c, onChange, hidden = [], refined = false, editable = false }: Props) {
  const range = (key: NumberKey, title: string, min: number, max: number, step: number) => hidden.includes(key) ? null :
    <label style={block}>{title} <output>{options[key]}</output>
      <input type="range" min={min} max={max} step={step} value={options[key]} aria-label={title} style={slider}
        onChange={event => onChange(key, Number(event.target.value))} />
    </label>
  const choice = <K extends ChoiceKey>(key: K, title: string, values: readonly WorldOptions[K][], name: (value: WorldOptions[K]) => string) => hidden.includes(key) ? null :
    <label style={block}>{title} <select aria-label={title} value={String(options[key])}
      onChange={event => onChange(key, values.find(v => String(v) === event.target.value) ?? options[key])}>
      {values.map(value => <option key={String(value)} value={String(value)}>{name(value)}</option>)}
    </select></label>
  const padLimit = Math.max(4, Math.floor(Math.min(80, options.span * 0.2)))
  return <Flex vertical gap={18}>
    <Section title={c.world}>
      {!hidden.includes('seed') && <Flex gap={8} align="end" wrap>
        <label>{c.seed} <input value={options.seed} maxLength={128} onChange={e => onChange('seed', e.target.value)} /></label>
        <Button size="small" onClick={() => onChange('seed', randomSeed())}>{c.surprise}</Button>
      </Flex>}
      {choice('shape', c.shape, WORLD_SHAPES, v => c.shapes[v])}
      {choice('climate', c.climate, WORLD_CLIMATES, v => c.climates[v])}
      {choice('side', c.samples, WORLD_SIDES, v => `${v} × ${v}`)}
      {range('span', c.span, 64, 1024, 16)}
      {range('density', c.density, 0, 100, 5)}
    </Section>
    <Section title={c.landform}>
      {range('ridges', c.ridges, 0, 100, 5)}
      {range('terraces', c.terraces, 0, 100, 5)}
      {range('erosion', c.erosion, 0, 100, 5)}
    </Section>
    <Section title={c.waterRoads}>
      {range('water', c.sea, 0, 65, 1)}
      {range('rivers', c.rivers, 0, 100, 5)}
    </Section>
    <Section title={c.towns}>
      {range('siteCount', c.sites, 1, 8, 1)}
      {range('padRadius', c.padRadius, 4, padLimit, 1)}
      {choice('padShape', c.padShape, PAD_SHAPES, v => v === 'circle' ? c.circle : c.rect)}
      {options.padShape === 'rect' && range('padAspect', c.padAspect, 0.3, 1, 0.05)}
      <Typography.Text type="secondary">{c.padHint}</Typography.Text>
    </Section>
    <Section title={c.environment}>
      {choice('weather', c.weather, WORLD_WEATHER, v => c.weathers[v])}
      {range('exportScale', c.exportScale, 0.25, 8, 0.25)}
      {choice('heightmapSize', c.heightmapSize, HEIGHTMAP_SIZES, v => v ? `${v} × ${v}` : c.nativeGrid)}
      {!hidden.includes('heightmapSize') && options.heightmapSize >= LARGE_HEIGHTMAP &&
        <Alert type="warning" showIcon title={c.largeHeightmap(heightmapMegabytes(options.heightmapSize))} />}
      {!hidden.includes('heightmapSize') && !hidden.includes('detailGenerator') &&
        <WorldLargeOutput options={options} onChange={value => onChange('detailGenerator', value)} refined={refined} editable={editable} />}
      {!hidden.includes('regionTiles') && <WorldRegionSettings options={options} copy={c} onChange={onChange} refined={refined} editable={editable} />}
    </Section>
  </Flex>
}
