import { Button, Space } from 'antd'
import type { Lang } from '../../i18n/locales'
import { buildingCopy, fill } from '../../i18n/buildingGenerator'
import { getClass, isPatchKey, type BuildingOverride, type BuildingParamPatch, type BuildingRecipe, type ParamKey, type TownItem } from '../../lib/buildingGenerator'
import ParameterPanel, { type ParamValue } from './ParameterPanel'

type Props = {
  lang: Lang
  recipe: BuildingRecipe
  building: TownItem
  /** The building's current override, whose `params` this panel edits. */
  override?: BuildingOverride
  onPatch: (change: BuildingOverride) => void
}

/** Town-wide keys that never apply to one building. */
const TOWN_KEYS: readonly ParamKey[] = ['layout', 'count', 'seed', 'mixClasses', 'streetWidth', 'center', 'enclosure', 'night']
const TOWN_AND_ROOF: readonly ParamKey[] = [...TOWN_KEYS, 'roof']

/** Copy of a patch without one key. */
function without(patch: BuildingParamPatch, key: string): BuildingParamPatch {
  return Object.fromEntries(Object.entries(patch).filter(([k]) => k !== key)) as BuildingParamPatch
}

/**
 * Parameter panel for one selected building: it shows the building's effective parameters and records every change
 * as a per-building patch (override.params) that the layout JSON keeps and the Godot export builds.
 */
export default function SelectedBuildingParams({ lang, recipe, building, override, onPatch }: Props) {
  const c = buildingCopy[lang]
  const params = building.params
  if (!params) return null
  const cls = getClass(building.classId)
  const own = override?.params ?? {}
  const count = Object.keys(own).length
  function change(key: ParamKey, value: ParamValue) {
    if (key === 'floors' && typeof value === 'number') { onPatch({ floors: value }); return }
    if (!isPatchKey(key)) return
    const rest = without(own, key)
    onPatch({ params: key === 'roof' && value === 'auto' ? rest : { ...rest, [key]: value } })
  }
  return <section aria-label={fill(c.scopeBuilding, { id: building.id })} style={{ display: 'grid', gap: 8 }}>
    <Space wrap>
      <small role="status">{fill(c.ownParams, { n: count })}</small>
      <Button size="small" disabled={!count} onClick={() => onPatch({ params: undefined })}>{c.resetParams}</Button>
    </Space>
    <small>{fill(c.buildingParamsHint, { id: building.id })}</small>
    <ParameterPanel lang={lang} recipe={{ ...recipe, ...params, style: building.style, classId: building.classId }} onChange={change}
      hidden={cls && cls.roofs.length < 2 ? TOWN_AND_ROOF : TOWN_KEYS} />
  </section>
}
