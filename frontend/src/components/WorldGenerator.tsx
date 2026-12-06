import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Flex, Progress, Tabs, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { defaultWorld, type GeneratedWorld, type WorldOptions } from '../lib/godotWorld'
import type { PlantAssets } from '../lib/plantAssets'
import type { Refinement, RefineSession } from '../lib/worldRefine'
import PlantAssetDock from './PlantAssetDock'
import { BIOMES, BIOME_COLORS, HOTSPOT_TYPES, type TerrainOverride } from '../lib/worldTypes'
import { isLargeOutput, WorldMemoryError, WorldTimeoutError } from '../lib/worldLargeGrid'
import { worldLargeCopy } from './worldLargeCopy'
import TerrainPluginSwitch, { type TerrainPluginView } from './TerrainPluginSwitch'
import { useWorldGeneration } from './useWorldGeneration'
import WorldExportPanel from './WorldExportPanel'
import WorldPreview3D from './WorldPreview3D'
import WorldSettings from './WorldSettings'
import { worldCopy } from './worldGeneratorCopy'
import { BASE_LAYERS, HOTSPOT_STYLE, OVERLAYS, paintWorldMap, type BaseLayer, type Overlay, type OverlayState } from './worldMapPainter'

type Copy = typeof worldCopy.en

function summarize(world: GeneratedWorld, c: Copy): string {
  return c.summary({
    sites: world.sites.length, wanted: world.options.siteCount, rivers: world.rivers.length, lakes: world.lakes.length,
    roadKm: (world.roads.reduce((sum, r) => sum + r.length, 0) / 1000).toFixed(2), hotspots: world.hotspots.length, plants: world.vegetation.length,
  })
}

const swatch = (color: string) => <span aria-hidden style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: color, marginRight: 4, verticalAlign: -1 }} />

function WorldLegend({ world, c }: { world: GeneratedWorld; c: Copy }) {
  const present = useMemo(() => new Set(world.biomes), [world])
  return <Flex wrap gap="4px 14px" aria-label={c.legend} role="group" style={{ fontSize: 13, marginTop: 8 }}>
    {BIOMES.filter((_, id) => present.has(id)).map(name =>
      <span key={name}>{swatch(`rgb(${BIOME_COLORS[name].join(',')})`)}{c.biomes[name]}</span>)}
    {HOTSPOT_TYPES.map(type =>
      <span key={type}><span aria-hidden style={{ color: HOTSPOT_STYLE[type].color, marginRight: 4 }}>{HOTSPOT_STYLE[type].glyph}</span>{c.hotspotTypes[type]}</span>)}
  </Flex>
}

interface MapProps { world: GeneratedWorld; c: Copy }

function WorldMap({ world, c }: MapProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [base, setBase] = useState<BaseLayer>('relief')
  const [overlays, setOverlays] = useState<OverlayState>({ water: true, roads: true, ecology: true, hotspots: true, pads: true })
  useEffect(() => { if (canvas.current) paintWorldMap(canvas.current, world, base, overlays) }, [world, base, overlays])
  const names: Record<BaseLayer | Overlay, string> = {
    relief: c.relief, height: c.height, biomes: c.biomeMap, temperature: c.temperature, moisture: c.moisture,
    water: c.water, roads: c.roads, ecology: c.ecology, hotspots: c.hotspots, pads: c.pads,
  }
  return <>
    <canvas ref={canvas} width={640} height={640} style={{ width: '100%', display: 'block', borderRadius: 6 }} aria-label={c.mapLabel} />
    <Flex wrap gap="6px 14px" align="center" style={{ marginTop: 8 }}>
      <label>{c.baseMap} <select aria-label={c.baseMap} value={base} onChange={e => setBase(e.target.value as BaseLayer)}>
        {BASE_LAYERS.map(layer => <option key={layer} value={layer}>{names[layer]}</option>)}
      </select></label>
      {OVERLAYS.map(layer => <label key={layer}>
        <input type="checkbox" checked={overlays[layer]} onChange={e => setOverlays(previous => ({ ...previous, [layer]: e.target.checked }))} /> {names[layer]}
      </label>)}
    </Flex>
    <WorldLegend world={world} c={c} />
  </>
}

function HotspotList({ world, c }: MapProps) {
  return <details style={{ marginTop: 10 }}>
    <summary>{c.hotspotList} ({world.hotspots.length})</summary>
    <ol style={{ margin: '6px 0', paddingLeft: 22 }}>
      {world.hotspots.map(h => <li key={h.id}>
        <span aria-hidden style={{ color: HOTSPOT_STYLE[h.type].color }}>{HOTSPOT_STYLE[h.type].glyph}</span> {h.name} · {c.hotspotTypes[h.type]} · {c.score} {h.score.toFixed(2)}
      </li>)}
    </ol>
  </details>
}

interface Props {
  onBack: () => void
  /** Opens the world's terrain in the Terrain Editor with the options to restore when it comes back. */
  onOpenTerrain: (session: RefineSession, options: WorldOptions) => void
  /** Switches to the terrain plugin view (the Terrain Editor). */
  onSwitchView?: (view: TerrainPluginView) => void
  /** A terrain refined in the Terrain Editor and the options it belongs to. */
  refined?: Refinement
}

/** Landform settings a refined terrain replaces. */
const REFINED_HIDDEN: readonly (keyof WorldOptions)[] = ['shape', 'side', 'ridges', 'terraces', 'erosion']

/** How a refined width outside the span range was kept: generated span, export scale and exported width. */
const scaledNote = (o: WorldOptions, c: Copy) => c.refinedScaled(String(o.span), String(Math.round(o.exportScale * 1000) / 1000), String(Math.round(o.span * o.exportScale)))

/** Names of the pinned town sites that had to be chosen again on the refined terrain ('' when none). */
const movedSites = (world: GeneratedWorld) => world.sites.filter(site => site.pin === 'moved').map(site => `${site.id} ${site.name}`).join(', ')

/** Largest flat town pad (half-size in metres) that still fits a world of this width. */
const padLimit = (span: number) => Math.floor(Math.min(80, span * 0.2))

export default function WorldGenerator({ onBack, onOpenTerrain, onSwitchView, refined }: Props) {
  const { lang } = useLanguage()
  const c = worldCopy[lang]
  const [options, setOptions] = useState<WorldOptions>(refined?.options ?? defaultWorld)
  const [terrain, setTerrain] = useState<TerrainOverride | undefined>(refined?.terrain)
  const [assets, setAssets] = useState<PlantAssets>(refined?.assets ?? {})
  /** The Godot export includes the Terrain add-on (an editable, never region-tiled terrain). */
  const [withAddon, setWithAddon] = useState(false)
  const [view, setView] = useState<'map' | '3d'>('map')
  const { world, failed, error, pending, progress, worldFor } = useWorldGeneration(options, terrain)
  const large = worldLargeCopy[lang]

  function change<K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) {
    setOptions(previous => {
      const next = { ...previous, [key]: value }
      return { ...next, padRadius: Math.max(4, Math.min(next.padRadius, padLimit(next.span))) }
    })
  }

  return <main style={{ maxWidth: 1180, margin: '0 auto', padding: 22 }}>
    <Button onClick={onBack}>{c.back}</Button>
    <Typography.Title level={2}>{c.title}</Typography.Title>
    {onSwitchView && <div style={{ marginBottom: 12 }}><TerrainPluginSwitch view="world" onSwitch={onSwitchView} /></div>}
    <Typography.Paragraph type="secondary">{c.intro}</Typography.Paragraph>
    {terrain && <Alert type="info" showIcon style={{ marginBottom: 14 }} title={c.refined}
      description={refined?.spanScale && refined.terrain === terrain ? scaledNote(refined.options, c) : undefined}
      action={<Button size="small" onClick={() => setTerrain(undefined)}>{c.discardRefined}</Button>} />}
    {terrain && world && movedSites(world) && <Alert type="warning" showIcon style={{ marginBottom: 14 }} title={c.pinMoved(movedSites(world))} />}
    <Flex gap={28} wrap align="start">
      <div style={{ flex: '2 1 360px', minWidth: 0 }} aria-busy={pending}>
        <Tabs activeKey={view} onChange={key => setView(key as 'map' | '3d')} items={[{ key: 'map', label: c.overview }, { key: '3d', label: c.preview3d }]} />
        {progress && isLargeOutput(options, Boolean(terrain)) && <div aria-live="polite" data-testid="large-progress">
          {large.progress(large.stages[progress.stage], progress.done, progress.total)}
          <Progress percent={Math.round(progress.done / progress.total * 100)} size="small" />
        </div>}
        {failed && <Alert type="warning" title={error instanceof WorldTimeoutError ? large.timeout(error.seconds)
          : error instanceof WorldMemoryError ? large.memory(error.megabytes, error.limit) : c.generateError} />}
        {world && (view === 'map' ? <WorldMap world={world} c={c} /> : <WorldPreview3D world={world} label={c.preview3dLabel} unavailable={c.webgl} />)}
        {world && <p role="status" style={{ marginTop: 10 }}>{summarize(world, c)}</p>}
        {world && <HotspotList world={world} c={c} />}
      </div>
      <Flex vertical gap={14} style={{ flex: '1 1 260px' }}>
        <WorldSettings options={options} copy={c} onChange={change} hidden={terrain ? REFINED_HIDDEN : []} refined={Boolean(terrain)} editable={withAddon} />
        <WorldExportPanel options={options} world={world} copy={c} worldFor={worldFor}
          onLoadRecipe={recipe => setOptions(withAddon ? { ...recipe, detailGenerator: false } : recipe)} onOpenTerrain={session => onOpenTerrain(session, options)}
          assets={assets} withAddon={withAddon} onWithAddonChange={value => { setWithAddon(value); if (value) change('detailGenerator', false) }} />
      </Flex>
    </Flex>
    <div style={{ marginTop: 18 }}><PlantAssetDock assets={assets} onChange={setAssets} /></div>
  </main>
}
