import { Alert, Button, Flex, Typography } from 'antd'
import { readWorldRecipe, worldRecipeJson } from '../../lib/godotWorld'
import { startRefinement, type RefineSession } from '../../lib/worldRefine'
import type { WorldOptions } from '../../lib/worldTypes'
import { MAX_SEED_LENGTH, withoutTerrain, withSeed, type WuxiaLang, type WuxiaProject } from '../../lib/wuxiaProject'
import { padForTown, type PlacedTown } from '../../lib/wuxiaTown'
import { download } from '../buildingGenerator/files'
import { worldCopy } from '../worldGeneratorCopy'
import WorldSettings from '../WorldSettings'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import WuxiaFileButton from './WuxiaFileButton'
import type { ProjectUpdate } from './wuxiaHooks'

const MAX_RECIPE_BYTES = 100_000
/** The shared seed and the export size are set by the workbench, not here. */
const HIDDEN: readonly (keyof WorldOptions)[] = ['seed', 'exportScale', 'heightmapSize']

interface Props {
  project: WuxiaProject
  update: ProjectUpdate
  lang: WuxiaLang
  copy: WuxiaCopy
  placed: PlacedTown | null
  onOpenWorld: () => void
  /** Opens the generated world's terrain in the Terrain Editor; applying it there brings it back here. */
  onRefineTerrain?: (session: RefineSession, options: WorldOptions) => void
  onError: (message: string) => void
}

/** Landform settings a refined terrain replaces. */
const REFINED_HIDDEN: readonly (keyof WorldOptions)[] = [...HIDDEN, 'shape', 'side', 'ridges', 'terraces', 'erosion']

/** Keeps the town pad inside what a world of this width allows (as the World Generator does). */
function withOption<K extends keyof WorldOptions>(world: WorldOptions, key: K, value: WorldOptions[K]): WorldOptions {
  const next = { ...world, [key]: value }
  return { ...next, padRadius: Math.max(4, Math.min(next.padRadius, Math.floor(Math.min(80, next.span * 0.2)))) }
}

/** Step 1: world options with a town-sized pad, plus recipe exchange with the World Generator. */
export default function WuxiaWorldStep({ project, update, lang, copy: c, placed, onOpenWorld, onRefineTerrain, onError }: Props) {
  function importRecipe(text: string) {
    const options = readWorldRecipe(text)
    update(p => withSeed({ ...p, world: { ...options, exportScale: 1, heightmapSize: 0 } }, options.seed.slice(0, MAX_SEED_LENGTH)))
  }
  function fitPad() {
    if (!placed) return
    const pad = padForTown(placed.town, project.world.span)
    update(p => ({ ...p, world: { ...p.world, ...pad } }))
  }
  return <div className="wuxia-panel">
    {project.terrain && <Alert type="info" showIcon title={c.refinedTerrain}
      action={<Button size="small" onClick={() => update(withoutTerrain)}>{c.discardTerrain}</Button>} />}
    <WorldSettings options={project.world} copy={worldCopy[lang]} hidden={project.terrain ? REFINED_HIDDEN : HIDDEN}
      onChange={(key, value) => update(p => ({ ...p, world: withOption(p.world, key, value) }))} />
    <Button disabled={!placed} onClick={fitPad}>{c.fitPad}</Button>
    <Typography.Text strong>{c.deeperEdits}</Typography.Text>
    <Flex gap={8} wrap>
      <Button onClick={() => download('world.recipe.json', worldRecipeJson(project.world), 'application/json')}>{c.saveWorldRecipe}</Button>
      <WuxiaFileButton label={c.importWorldRecipe} maxBytes={MAX_RECIPE_BYTES} onText={importRecipe} onError={() => onError(c.fileError)} />
      <Button onClick={onOpenWorld}>{c.openWorld}</Button>
      {onRefineTerrain && <Button disabled={!placed} onClick={() => placed && onRefineTerrain(startRefinement(placed.world), project.world)}>{c.refineTerrain}</Button>}
    </Flex>
  </div>
}
