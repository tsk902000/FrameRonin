import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Empty, Input, Select, Space } from 'antd'
import { StarFilled, StarOutlined } from '@ant-design/icons'
import type { Lang } from '../../i18n/locales'
import { buildingCopy, fill } from '../../i18n/buildingGenerator'
import { applyPreset, BUILDING_PRESETS, CATEGORY_LABELS, searchPresets, STYLE_LABELS, type BuildingPreset } from '../../lib/buildingCatalog'
import { LOOK_LABELS, PRESET_THEMES, type PresetLook } from '../../lib/buildingPresetThemes'
import { defaultBuildingRecipe } from '../../lib/buildingRecipe'
import { buildingStyles, categories, type BuildingCategory, type BuildingStyle } from '../../lib/buildingTypes'
import { generateTown } from '../../lib/townLayout'
import { paintTown } from './preview'

export const FAVOURITES_KEY = 'spritebook-building-favourites'
const PAGE_SIZE = 12
const LOOKS: readonly PresetLook[] = ['classic', ...PRESET_THEMES]

function readFavourites(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVOURITES_KEY) || '[]')
    const known = new Set(BUILDING_PRESETS.map(p => p.id))
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && known.has(id)) : [])
  } catch { return new Set() }
}

function Thumbnail({ preset, label }: { preset: BuildingPreset; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current) return
    const town = generateTown({ ...applyPreset(defaultBuildingRecipe, preset), layout: 'single' })
    paintTown(canvas.current, town, 'iso', { background: '#2a343b' })
  }, [preset])
  return <canvas ref={canvas} width={168} height={112} aria-label={label} style={{ width: '100%', borderRadius: 6, display: 'block' }} />
}

type Props = { lang: Lang; style: BuildingStyle; onApply: (preset: BuildingPreset) => void; onError: (message: string) => void }

export default function PresetLibrary({ lang, style, onApply, onError }: Props) {
  const c = buildingCopy[lang]
  const [query, setQuery] = useState('')
  const [styleFilter, setStyleFilter] = useState<BuildingStyle | 'all'>(style)
  const [category, setCategory] = useState<BuildingCategory | 'all'>('all')
  const [look, setLook] = useState<PresetLook | 'all'>('all')
  const [onlyFavourites, setOnlyFavourites] = useState(false)
  const [favourites, setFavourites] = useState(readFavourites)
  const [page, setPage] = useState(0)
  const results = useMemo(() => searchPresets(BUILDING_PRESETS, { query, style: styleFilter, category, look, favourites: onlyFavourites ? favourites : null }), [query, styleFilter, category, look, onlyFavourites, favourites])
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE)), current = Math.min(page, pages - 1)
  const visible = results.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  function toggle(id: string) {
    const next = new Set(favourites)
    if (next.has(id)) next.delete(id); else next.add(id)
    setFavourites(next)
    try { localStorage.setItem(FAVOURITES_KEY, JSON.stringify([...next])) } catch { onError(c.storageFail) }
  }
  const reset = () => setPage(0)
  return <section aria-label={c.presets} style={{ display: 'grid', gap: 12 }}>
    <h2 style={{ margin: 0 }}>{c.presets} <small style={{ fontWeight: 400, opacity: 0.7 }}>{fill(c.presetCount, { n: results.length })}</small></h2>
    <Space wrap>
      <Input.Search allowClear aria-label={c.searchPresets} placeholder={c.searchPresets} value={query} onChange={e => { setQuery(e.target.value); reset() }} style={{ width: 280 }} />
      <Select aria-label={c.presetStyle} value={styleFilter} style={{ width: 150 }} onChange={v => { setStyleFilter(v); reset() }}
        options={[{ value: 'all', label: c.allStyles }, ...buildingStyles.map(s => ({ value: s, label: STYLE_LABELS[s][lang] }))]} />
      <Select aria-label={c.allCategories} value={category} style={{ width: 170 }} onChange={v => { setCategory(v); reset() }}
        options={[{ value: 'all', label: c.allCategories }, ...categories.map(k => ({ value: k, label: CATEGORY_LABELS[k][lang] }))]} />
      <Select aria-label={c.presetLook} value={look} style={{ width: 140 }} onChange={v => { setLook(v); reset() }}
        options={[{ value: 'all', label: c.allLooks }, ...LOOKS.map(k => ({ value: k, label: LOOK_LABELS[k][lang] }))]} />
      <Checkbox checked={onlyFavourites} onChange={e => { setOnlyFavourites(e.target.checked); reset() }}>{c.favouritesOnly}</Checkbox>
    </Space>
    {visible.length ? <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 12 }}>
      {visible.map(preset => {
        const name = preset.names[lang], starred = favourites.has(preset.id)
        return <li key={preset.id} style={{ display: 'grid', gap: 4, padding: 6, borderRadius: 8, background: 'rgba(127,127,127,0.08)' }}>
          <Thumbnail preset={preset} label={name} />
          <span style={{ fontSize: 13, lineHeight: 1.3 }}>{name}</span>
          <Space size={4}>
            <Button size="small" type="primary" aria-label={`${c.applyPreset}: ${name}`} onClick={() => onApply(preset)}>{c.applyPreset}</Button>
            <Button size="small" aria-pressed={starred} aria-label={`${starred ? c.unfavourite : c.favourite}: ${name}`} icon={starred ? <StarFilled style={{ color: '#e0a526' }} /> : <StarOutlined />} onClick={() => toggle(preset.id)} />
          </Space>
        </li>
      })}
    </ul> : <Empty description={c.noPresets} />}
    {pages > 1 && <Space>
      <Button size="small" disabled={current === 0} onClick={() => setPage(current - 1)}>{c.previous}</Button>
      <span>{current + 1} / {pages}</span>
      <Button size="small" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>{c.next}</Button>
    </Space>}
  </section>
}
