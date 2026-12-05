import { useState } from 'react'
import { Alert, Button, Flex } from 'antd'
import { readWorldRecipe, worldProject, worldRecipeJson, worldTerrainJson, type GeneratedWorld, type WorldOptions } from '../lib/godotWorld'
import { startRefinement, type RefineSession } from '../lib/worldRefine'
import { RegionMemoryError } from '../lib/worldRegionPlan'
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
}

/** Godot export, recipe save/load and Terrain Editor hand-off for the world generator. */
export default function WorldExportPanel({ options, world, copy: c, worldFor, onLoadRecipe, onOpenTerrain }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function exportProject() {
    setError('')
    setBusy(true)
    try { download(await worldProject(await worldFor(options)), 'frameronin-world.zip') }
    catch (e) { setError(e instanceof RegionMemoryError ? c.regionMemory(e.megabytes, e.limit) : e instanceof Error ? e.message : String(e)) }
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
    <Button type="primary" loading={busy} disabled={!world} onClick={exportProject}>{c.export}</Button>
    <Flex gap={8} wrap>
      <Button onClick={() => download(new Blob([worldRecipeJson(options)], { type: 'application/json' }), 'world.recipe.json')}>{c.saveRecipe}</Button>
      <label>{c.loadRecipe} <input type="file" accept=".json,application/json" aria-label={c.loadRecipe}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void loadRecipe(file) }} /></label>
    </Flex>
    <Button disabled={!world} onClick={() => world && download(new Blob([worldTerrainJson(world)], { type: 'application/json' }), 'world.terrain.project.json')}>{c.saveTerrain}</Button>
    <Button disabled={!world} onClick={() => world && onOpenTerrain(startRefinement(world))}>{c.editTerrain}</Button>
    <a href="https://frameronin.com/terrain-plugin" target="_blank" rel="noreferrer">{c.publisher}</a>
    {error && <Alert type="error" title={error} />}
  </>
}
