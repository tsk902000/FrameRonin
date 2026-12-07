// Terrain Editor files: project save/load, heightmap PNG, mesh GLB and the Godot 4 terrain project.
import { useState } from 'react'
import { Alert, Button, Checkbox, Flex } from 'antd'
import type { TerrainCopy } from './terrainEditorCopy'
import { plantAssetCopy } from './plantAssetCopy'
import { worldLargeCopy } from './worldLargeCopy'
import { useLanguage } from '../i18n/context'
import { godotAddonZip, godotAddonZipName } from '../lib/godotAddons'
import { loadGodotAddon } from '../lib/godotAddonSources'
import { readProject, renderTerrain, terrainGLB, type Terrain } from '../lib/terrain'
import { DEFAULT_TERRAIN_ENVIRONMENT, MAX_WATER_LEVEL, terrainGodotProject, TERRAIN_HEIGHTMAP_SIZES, type TerrainEnvironmentOptions, type TerrainHeightmapSize } from '../lib/terrainGodot'
import { WORLD_WEATHER, type WorldWeather } from '../lib/worldTypes'
import { MAX_WIDE_PROJECT_BYTES, terrainProjectJson } from '../lib/terrainProject'
import { heightmapMegabytes, LARGE_HEIGHTMAP } from '../lib/worldRasters'

export type Localize = (en: string, zh: string, ja: string) => string

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface Props {
  terrain: Terrain
  model?: Uint8Array<ArrayBuffer>
  c: TerrainCopy
  l: Localize
  run: (fn: () => Promise<void>) => Promise<boolean>
  onLoad: (terrain: Terrain) => void
}

export default function TerrainExportBar({ terrain, model, c, l, run, onLoad }: Props) {
  const [heightmapSize, setHeightmapSize] = useState<TerrainHeightmapSize>(0)
  const [environment, setEnvironment] = useState<TerrainEnvironmentOptions>(DEFAULT_TERRAIN_ENVIRONMENT)
  const [withAddon, setWithAddon] = useState(false)
  const [farShadows, setFarShadows] = useState(true)
  const [shadowProxies, setShadowProxies] = useState(false)
  const [shadowImpostors, setShadowImpostors] = useState(false)
  const [status, setStatus] = useState('')
  const { lang } = useLanguage()
  const pc = plantAssetCopy[lang]
  const lc = worldLargeCopy[lang]
  const loadLabel = l('Load project', '载入工程', 'プロジェクトを開く')

  function loadProject(file: File) {
    void run(async () => {
      // readProject applies the size limit of the file's own format once it knows it.
      if (file.size > MAX_WIDE_PROJECT_BYTES) throw new Error('Project too large')
      onLoad(readProject(await file.text()))
    })
  }
  function exportHeightmap() {
    void run(async () => {
      const canvas = document.createElement('canvas')
      renderTerrain(canvas, terrain, true)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
      if (!blob) throw new Error('Could not encode the heightmap')
      download(blob, 'terrain-heightmap.png')
    })
  }
  function exportGodot() {
    setStatus('')
    void run(async () => {
      const addon = withAddon ? await loadGodotAddon('terrain') : undefined
      const { blob, summary } = await terrainGodotProject(terrain, heightmapSize, c.slotNames, { ...environment, addon, farShadows, shadowProxies, shadowImpostors })
      download(blob, 'spritebook-terrain.zip')
      setStatus(c.exported(summary) + (summary.plants ? c.plantsExported(summary.plants) : ''))
    })
  }
  function exportAddon() {
    void run(async () => download(await godotAddonZip('terrain', await loadGodotAddon('terrain')), godotAddonZipName('terrain')))
  }

  return <Flex vertical gap={10}>
    <Flex gap={10} wrap align="center">
      <Button onClick={() => void run(async () => download(new Blob([terrainProjectJson(terrain)], { type: 'application/json' }), 'terrain.project.json'))}>
        {l('Save project', '保存工程', 'プロジェクトを保存')}</Button>
      <label>{loadLabel} <input type="file" aria-label={loadLabel} accept=".json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadProject(f) }} /></label>
      <Button onClick={exportHeightmap}>{l('Export heightmap PNG', '导出高度图 PNG', '高さマップ PNG を出力')}</Button>
      <Button type="primary" onClick={() => void run(async () => { download(new Blob([model ?? await terrainGLB(terrain)], { type: 'model/gltf-binary' }), 'terrain.glb') })}>
        {l('Export mesh GLB', '导出网格 GLB', 'メッシュ GLB を出力')}</Button>
    </Flex>
    <Flex gap={10} wrap align="center">
      <label>{c.heightmapSize} <select aria-label={c.heightmapSize} value={heightmapSize}
        onChange={e => setHeightmapSize(TERRAIN_HEIGHTMAP_SIZES.find(v => String(v) === e.target.value) ?? 0)}>
        {TERRAIN_HEIGHTMAP_SIZES.map(v => <option key={v} value={v}>{v ? `${v} × ${v}` : c.editorGrid}</option>)}
      </select></label>
      <label>{c.weather} <select aria-label={c.weather} value={environment.weather}
        onChange={e => setEnvironment({ ...environment, weather: e.target.value as WorldWeather })}>
        {WORLD_WEATHER.map(w => <option key={w} value={w}>{c.weathers[w]}</option>)}
      </select></label>
      <label title={c.noWater}>{c.waterLevel} <input type="number" aria-label={c.waterLevel} min={0} max={MAX_WATER_LEVEL} step={1} value={environment.waterLevel}
        style={{ width: 64 }} onChange={e => setEnvironment({ ...environment, waterLevel: Math.min(MAX_WATER_LEVEL, Math.max(0, Math.round(+e.target.value) || 0)) })} /></label>
      <Checkbox checked={withAddon} onChange={e => setWithAddon(e.target.checked)} title={c.addonHint}>{c.includeAddon}</Checkbox>
      <Checkbox checked={farShadows} onChange={e => setFarShadows(e.target.checked)} title={pc.farShadowsHint}>{pc.farShadows}</Checkbox>
      <Checkbox checked={shadowProxies} onChange={e => setShadowProxies(e.target.checked)} title={pc.shadowProxiesHint}>{pc.shadowProxies}</Checkbox>
      <Checkbox checked={shadowImpostors && farShadows} disabled={!farShadows} onChange={e => setShadowImpostors(e.target.checked)} title={lc.impostorsHint}>{lc.impostors}</Checkbox>
      <Button type="primary" onClick={exportGodot}>{c.exportGodot}</Button>
      <Button onClick={exportAddon}>{c.addonOnly}</Button>
    </Flex>
    {withAddon && <small>{c.addonHint}</small>}
    {heightmapSize >= LARGE_HEIGHTMAP && <Alert type="warning" showIcon title={c.largeHeightmap(heightmapMegabytes(heightmapSize))} />}
    {status && <p role="status" style={{ margin: 0 }}>{status}</p>}
  </Flex>
}
