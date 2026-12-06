import { useState } from 'react'
import { Alert, Button, Checkbox, Flex } from 'antd'
import { useLanguage } from '../i18n/context'
import { loadGodotAddon } from '../lib/godotAddonSources'
import { readWorldRecipe, worldProject, worldRecipeJson, worldTerrainJson, type GeneratedWorld, type WorldOptions } from '../lib/godotWorld'
import type { PlantAssets } from '../lib/plantAssets'
import { startRefinement, type RefineSession } from '../lib/worldRefine'
import { plantAssetCopy } from './plantAssetCopy'
import { RegionMemoryError } from '../lib/worldRegionPlan'
import { WorldMemoryError, WorldTimeoutError } from '../lib/worldLargeGrid'
import { landformGridWorld } from '../lib/worldLargeRefine'
import { worldLargeCopy } from './worldLargeCopy'
import type { worldCopy } from './worldGeneratorCopy'

const MAX_RECIPE_BYTES = 100_000

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

interface Props {
  options: WorldOptions
  /** The world on screen (used for the terrain buttons). */
  world: GeneratedWorld | null
  copy: typeof worldCopy.en
  worldFor: (options: WorldOptions) => Promise<GeneratedWorld>
  onLoadRecipe: (options: WorldOptions) => void
  /** Opens the world's terrain in the Terrain Editor (with paint seeded from its biomes and its vegetation as plants). */
  onOpenTerrain: (session: RefineSession) => void
  /** Plant assets of the Asset Dock: bundled into the export and handed to the Terrain Editor. */
  assets?: PlantAssets
  /** Include the FrameRonin Terrain add-on (the terrain is then one editable mesh, never region-tiled). */
  withAddon: boolean
  onWithAddonChange: (withAddon: boolean) => void
}

/** Godot export (optionally with the editable-terrain add-on), recipe save/load and Terrain Editor hand-off for the world generator. */
export default function WorldExportPanel({ options, world, copy: c, worldFor, onLoadRecipe, onOpenTerrain, assets, withAddon, onWithAddonChange }: Props) {
  const { lang } = useLanguage()
  const pc = plantAssetCopy[lang]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [farShadows, setFarShadows] = useState(true)
  const [shadowProxies, setShadowProxies] = useState(false)
  const [shadowImpostors, setShadowImpostors] = useState(false)
  const lc = worldLargeCopy[lang]
  // The Terrain Editor and terrain project files hold at most 257 × 257 samples: a large world goes there on its landform grid.
  const largeWorld = world !== null && world.terrain.side > world.options.side

  async function exportProject() {
    setError('')
    setBusy(true)
    try {
      const addon = withAddon ? await loadGodotAddon('terrain') : undefined
      const vegetation = { assets, farShadows, shadowProxies, shadowImpostors }
      download(await worldProject(await worldFor(options), { addon, vegetation }), 'frameronin-world.zip')
    } catch (e) {
      setError(e instanceof RegionMemoryError ? c.regionMemory(e.megabytes, e.limit) : e instanceof WorldTimeoutError ? lc.timeout(e.seconds)
        : e instanceof WorldMemoryError ? lc.memory(e.megabytes, e.limit) : e instanceof Error ? e.message : String(e))
    }
    finally { setBusy(false) }
  }

  async function loadRecipe(file: File) {
    setError('')
    try {
      if (file.size > MAX_RECIPE_BYTES) throw new Error('Recipe too large')
      onLoadRecipe(readWorldRecipe(await file.text()))
    } catch { setError(c.recipeError) }
  }

  return <>
    <Flex vertical gap={4}>
      <Checkbox checked={withAddon} onChange={e => onWithAddonChange(e.target.checked)} title={c.addonHint}>{c.includeAddon}</Checkbox>
      {withAddon && <small>{c.addonHint} {c.addonOneTerrain}</small>}
      <Checkbox checked={farShadows} onChange={e => setFarShadows(e.target.checked)} title={pc.farShadowsHint}>{pc.farShadows}</Checkbox>
      <Checkbox checked={shadowProxies} onChange={e => setShadowProxies(e.target.checked)} title={pc.shadowProxiesHint}>{pc.shadowProxies}</Checkbox>
      <Checkbox checked={shadowImpostors && farShadows} disabled={!farShadows} onChange={e => setShadowImpostors(e.target.checked)} title={lc.impostorsHint}>{lc.impostors}</Checkbox>
    </Flex>
    <Button type="primary" loading={busy} disabled={!world} onClick={exportProject}>{c.export}</Button>
    <Flex gap={8} wrap>
      <Button onClick={() => download(new Blob([worldRecipeJson(options)], { type: 'application/json' }), 'world.recipe.json')}>{c.saveRecipe}</Button>
      <label>{c.loadRecipe} <input type="file" accept=".json,application/json" aria-label={c.loadRecipe}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void loadRecipe(file) }} /></label>
    </Flex>
    <Button disabled={!world} onClick={() => world && download(new Blob([worldTerrainJson(landformGridWorld(world))], { type: 'application/json' }), 'world.terrain.project.json')}>{c.saveTerrain}</Button>
    <Button disabled={!world} onClick={() => world && onOpenTerrain(startRefinement(landformGridWorld(world), assets))}>{c.editTerrain}</Button>
    {largeWorld && <small>{lc.refineLarge}</small>}
    <a href="https://frameronin.com/terrain-plugin" target="_blank" rel="noreferrer">{c.publisher}</a>
    {error && <Alert type="error" title={error} />}
  </>
}
