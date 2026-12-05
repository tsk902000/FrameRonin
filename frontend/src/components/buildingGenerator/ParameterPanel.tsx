import { useState } from 'react'
import { Collapse, Empty, Input, InputNumber, Select, Switch } from 'antd'
import type { Lang } from '../../i18n/locales'
import { buildingCopy, label, optionLabels, paramLabels } from '../../i18n/buildingGenerator'
import { ROOF_LABELS } from '../../lib/buildingCatalog'
import { PARAMS, paramGroups, type BuildingRecipe, type ParamDef, type ParamKey } from '../../lib/buildingRecipe'
import type { RoofKind } from '../../lib/buildingTypes'

export type ParamValue = string | number | boolean
type Props = {
  lang: Lang; recipe: BuildingRecipe; onChange: (key: ParamKey, value: ParamValue) => void
  /** Parameters set elsewhere by the host page (Wuxia Dream derives the town seed from its shared seed). */
  hidden?: readonly ParamKey[]
}

const TOWN_ONLY: readonly ParamKey[] = ['count', 'mixClasses', 'streetWidth', 'center', 'enclosure']
const NONE: readonly ParamKey[] = []
const fieldStyle = { display: 'grid', gap: 4 } as const

function optionText(def: ParamDef, option: string, lang: Lang): string {
  return def.key === 'roof' ? ROOF_LABELS[option as RoofKind | 'auto'][lang] : label(optionLabels, option, lang)
}

function Control({ def, value, lang, onChange }: { def: ParamDef; value: ParamValue; lang: Lang; onChange: Props['onChange'] }) {
  const text = label(paramLabels, def.key, lang)
  switch (def.kind) {
    case 'int':
    case 'number': return <label style={fieldStyle}>{text}
      <InputNumber aria-label={text} min={def.min} max={def.max} step={def.step} precision={def.kind === 'int' ? 0 : 2} value={value as number} style={{ width: '100%' }}
        onChange={v => { if (typeof v === 'number' && Number.isFinite(v) && v >= def.min && v <= def.max) onChange(def.key, def.kind === 'int' ? Math.round(v) : v) }} />
    </label>
    case 'bool': return <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Switch size="small" aria-label={text} checked={value as boolean} onChange={v => onChange(def.key, v)} />{text}
    </label>
    case 'enum': return <label style={fieldStyle}>{text}
      <Select aria-label={text} value={value as string} options={def.options.map(o => ({ value: o, label: optionText(def, o, lang) }))} onChange={v => onChange(def.key, v)} />
    </label>
    case 'color': return <label style={fieldStyle}>{text}
      <input type="color" aria-label={text} value={value as string} onChange={e => onChange(def.key, e.target.value)} style={{ width: '100%', height: 30 }} />
    </label>
  }
}

/** Parameters grouped by body, roof, openings, decoration, colours, town and lighting, with a search filter. */
export default function ParameterPanel({ lang, recipe, onChange, hidden = NONE }: Props) {
  const c = buildingCopy[lang]
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[]>(['body', 'roof', 'town'])
  const q = query.trim().toLowerCase()
  const matches = (def: ParamDef) => !q || [def.key, label(paramLabels, def.key, lang), label(paramLabels, def.key, 'en'), c[def.group]].some(t => t.toLowerCase().includes(q))
  const groups = paramGroups
    .map(group => ({ group, defs: PARAMS.filter(d => d.group === group && !hidden.includes(d.key) && matches(d) && !(recipe.layout === 'single' && TOWN_ONLY.includes(d.key))) }))
    .filter(g => g.defs.length)
  return <section aria-label={c.parameters} style={{ display: 'grid', gap: 8 }}>
    <Input.Search allowClear aria-label={c.searchParams} placeholder={c.searchParams} value={query} onChange={e => setQuery(e.target.value)} />
    {groups.length ? <Collapse size="small" activeKey={q ? groups.map(g => g.group) : open} onChange={keys => { if (!q) setOpen(Array.isArray(keys) ? keys.map(String) : [String(keys)]) }}
      items={groups.map(({ group, defs }) => ({
        key: group, label: c[group],
        children: <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
          {defs.map(def => <Control key={def.key} def={def} value={recipe[def.key]} lang={lang} onChange={onChange} />)}
        </div>,
      }))} /> : <Empty description={c.noParams} />}
  </section>
}
