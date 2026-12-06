import { Alert, Button, Flex, Radio, Select, Typography } from 'antd'
import {
  classesForStyle, layoutDocument, placedInTown, readBuildingLayout, recipeForClass, withCurrentCatalogue, type BuildingRecipe, type ParamKey,
} from '../../lib/buildingGenerator'
import type { GeneratedWorld } from '../../lib/worldTypes'
import { seedNumber, withTownLayout, type TownFacing, type WuxiaLang, type WuxiaProject, type WuxiaTownPlan } from '../../lib/wuxiaProject'
import type { PlacedTown } from '../../lib/wuxiaTown'
import { download, MAX_LAYOUT_BYTES } from '../buildingGenerator/files'
import ParameterPanel from '../buildingGenerator/ParameterPanel'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import WuxiaFileButton from './WuxiaFileButton'
import type { ProjectUpdate } from './wuxiaHooks'
import WuxiaTownEditor from './WuxiaTownEditor'

/** Recipe keys that only recolour or relight the town; any other change can renumber buildings, so per-building edits are dropped. */
const COSMETIC: ReadonlySet<keyof BuildingRecipe> = new Set(['wall', 'tile', 'trim', 'accent', 'night'])
/** The town seed always comes from the workbench's shared seed. */
const HIDDEN: readonly ParamKey[] = ['seed']

interface Props {
  project: WuxiaProject
  update: ProjectUpdate
  lang: WuxiaLang
  copy: WuxiaCopy
  world: GeneratedWorld | null
  placed: PlacedTown | null
  /** The editor previews the eaves the export writes. */
  curvedEaves: boolean
  /** False while this browser refuses the project draft; the town editor then keeps no undo history in storage. */
  draftSaved: boolean
  onOpenBuilding: () => void
  onError: (message: string) => void
  onWarning: (message: string) => void
}

function withRecipe(town: WuxiaTownPlan, recipe: BuildingRecipe): WuxiaTownPlan {
  const reshuffled = (Object.keys(recipe) as (keyof BuildingRecipe)[]).some(key => !COSMETIC.has(key) && recipe[key] !== town.recipe[key])
  return reshuffled ? { ...town, recipe: withCurrentCatalogue(recipe), overrides: {} } : { ...town, recipe }
}

function SitePlacement({ project, update, copy: c, world, placed }: Pick<Props, 'project' | 'update' | 'copy' | 'world' | 'placed'>) {
  const town = project.town
  const setTown = (patch: Partial<WuxiaTownPlan>) => update(p => ({ ...p, town: { ...p.town, ...patch } }))
  const entrances = placed?.entrances ?? []
  return <>
    <label className="wuxia-field">{c.site}
      <Select aria-label={c.site} value={placed?.site.id} onChange={siteId => setTown({ siteId, entrance: 0 })}
        options={(world?.sites ?? []).map((site, i) => ({ value: site.id, label: c.siteOption(i + 1, site.name) }))} />
    </label>
    <div className="wuxia-field">{c.facing}
      <Radio.Group value={town.facing} onChange={event => setTown({ facing: event.target.value as TownFacing })}
        options={[{ value: 'road', label: c.facingRoad }, { value: 'pad', label: c.facingPad }]} />
    </div>
    {entrances.length ? <label className="wuxia-field">{c.entrance}
      <Select aria-label={c.entrance} value={town.entrance % entrances.length} disabled={town.facing !== 'road'} onChange={entrance => setTown({ entrance })}
        options={entrances.map((e, i) => ({ value: i, label: c.entranceOption(i + 1, e.roads.join(', ')) }))} />
    </label> : <Typography.Text type="secondary">{c.noEntrance}</Typography.Text>}
  </>
}

/** Step 2: where the town stands and how it is built (the Building Generator's own parameter panel). */
export default function WuxiaTownStep(props: Props) {
  const { project, update, lang, copy: c, placed } = props
  const recipe = project.town.recipe
  const setRecipe = (next: BuildingRecipe) => update(p => ({ ...p, town: withRecipe(p.town, next) }))
  function importLayout(text: string) {
    const layout = readBuildingLayout(JSON.parse(text))
    update(p => withTownLayout(p, layout))
    if (layout.recipe.seed !== seedNumber(project.seed)) props.onWarning(c.layoutSeed)
  }
  const classes = classesForStyle(recipe.style).filter(placedInTown)
  return <div className="wuxia-panel">
    <SitePlacement {...props} />
    {placed?.issues.includes('water') && <Alert type="warning" showIcon title={c.issueWater} />}
    {placed?.issues.includes('edge') && <Alert type="warning" showIcon title={c.issueEdge} />}
    <Typography.Text type="secondary">{c.townHint}</Typography.Text>
    <label className="wuxia-field">{c.buildingClass}
      <Select aria-label={c.buildingClass} value={recipe.classId} showSearch optionFilterProp="label" onChange={id => setRecipe(recipeForClass(recipe, id))}
        options={classes.map(cls => ({ value: cls.id, label: cls.names[lang] }))} />
    </label>
    <ParameterPanel lang={lang} recipe={recipe} hidden={HIDDEN} onChange={(key, value) => setRecipe({ ...recipe, [key]: value })} />
    <WuxiaTownEditor project={project} update={update} lang={lang} copy={c} curvedEaves={props.curvedEaves} draftSaved={props.draftSaved} />
    <Typography.Text strong>{c.deeperEdits}</Typography.Text>
    <Flex gap={8} wrap>
      <Button onClick={() => download('building-layout.json', JSON.stringify(layoutDocument({ recipe, overrides: project.town.overrides }), null, 2), 'application/json')}>{c.saveLayout}</Button>
      <WuxiaFileButton label={c.importLayout} maxBytes={MAX_LAYOUT_BYTES} onText={importLayout} onError={() => props.onError(c.fileError)} />
      <Button onClick={props.onOpenBuilding}>{c.openBuilding}</Button>
    </Flex>
  </div>
}
