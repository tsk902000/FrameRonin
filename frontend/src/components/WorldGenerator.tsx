import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Flex, Tabs, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  defaultWorld, generateWorld, readWorldRecipe, worldProject, worldRecipeJson, worldTerrainJson,
  type GeneratedWorld, type WorldOptions,
} from '../lib/godotWorld'
import type { Terrain } from '../lib/terrain'
import { BIOMES, BIOME_COLORS, HOTSPOT_TYPES } from '../lib/worldTypes'
import WorldPreview3D from './WorldPreview3D'
import WorldSettings from './WorldSettings'
import { worldCopy } from './worldGeneratorCopy'
import { BASE_LAYERS, HOTSPOT_STYLE, OVERLAYS, paintWorldMap, type BaseLayer, type Overlay, type OverlayState } from './worldMapPainter'

type Copy = typeof worldCopy.en

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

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

interface Props { onBack: () => void; onOpenTerrain: (terrain: Terrain) => void }

export default function WorldGenerator({ onBack, onOpenTerrain }: Props) {
  const { lang } = useLanguage()
  const c = worldCopy[lang]
  const [options, setOptions] = useState<WorldOptions>(defaultWorld)
  const [view, setView] = useState<'map' | '3d'>('map')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const deferred = useDeferredValue(options)
  const generated = useMemo(() => {
    try { return { world: generateWorld(deferred), failed: false } } catch { return { world: null, failed: true } }
  }, [deferred])
  const world = generated.world

  function change<K extends keyof WorldOptions>(key: K, value: WorldOptions[K]) {
    setOptions(previous => {
      const next = { ...previous, [key]: value }
      return { ...next, padRadius: Math.max(4, Math.min(next.padRadius, Math.floor(Math.min(80, next.span * 0.2)))) }
    })
  }

  async function exportProject() {
    setError('')
    setBusy(true)
    try { download(await worldProject(deferred === options && world ? world : generateWorld(options)), 'frameronin-world.zip') }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  async function loadRecipe(file: File) {
    setError('')
    try {
      if (file.size > 100_000) throw new Error('Recipe too large')
      setOptions(readWorldRecipe(await file.text()))
    } catch { setError(c.recipeError) }
  }

  return <main style={{ maxWidth: 1180, margin: '0 auto', padding: 22 }}>
    <Button onClick={onBack}>{c.back}</Button>
    <Typography.Title level={2}>{c.title}</Typography.Title>
    <Typography.Paragraph type="secondary">{c.intro}</Typography.Paragraph>
    <Flex gap={28} wrap align="start">
      <div style={{ flex: '2 1 360px', minWidth: 0 }}>
        <Tabs activeKey={view} onChange={key => setView(key as 'map' | '3d')} items={[{ key: 'map', label: c.overview }, { key: '3d', label: c.preview3d }]} />
        {generated.failed && <Alert type="warning" title={c.generateError} />}
        {world && (view === 'map' ? <WorldMap world={world} c={c} /> : <WorldPreview3D world={world} label={c.preview3dLabel} unavailable={c.webgl} />)}
        {world && <p role="status" style={{ marginTop: 10 }}>{summarize(world, c)}</p>}
        {world && <HotspotList world={world} c={c} />}
      </div>
      <Flex vertical gap={14} style={{ flex: '1 1 260px' }}>
        <WorldSettings options={options} copy={c} onChange={change} />
        <Button type="primary" loading={busy} disabled={!world} onClick={exportProject}>{c.export}</Button>
        <Flex gap={8} wrap>
          <Button onClick={() => download(new Blob([worldRecipeJson(options)], { type: 'application/json' }), 'world.recipe.json')}>{c.saveRecipe}</Button>
          <label>{c.loadRecipe} <input type="file" accept=".json,application/json" aria-label={c.loadRecipe}
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void loadRecipe(file) }} /></label>
        </Flex>
        <Button disabled={!world} onClick={() => world && download(new Blob([worldTerrainJson(world)], { type: 'application/json' }), 'world.terrain.project.json')}>{c.saveTerrain}</Button>
        <Button disabled={!world} onClick={() => world && onOpenTerrain(world.terrain)}>{c.editTerrain}</Button>
        <a href="https://frameronin.com/terrain-plugin" target="_blank" rel="noreferrer">{c.publisher}</a>
        {error && <Alert type="error" title={error} />}
      </Flex>
    </Flex>
  </main>
}
