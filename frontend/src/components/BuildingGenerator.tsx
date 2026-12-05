import { useRef, useState } from 'react'
import JSZip from 'jszip'
import { Alert, Button, Segmented, Select, Space, Switch } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { buildingCopy, fill } from '../i18n/buildingGenerator'
import {
  applyPreset, buildingStyles, CATEGORY_LABELS, categories, classesForStyle, defaultBuildingRecipe, getClass,
  layoutDocument, placedInTown, readBuildingLayout, recipeForClass, renderTownScene, STYLE_LABELS, withCurrentCatalogue,
  type BuildingOverrides, type BuildingPreset, type BuildingRecipe, type BuildingStyle, type ParamKey,
} from '../lib/buildingGenerator'
import { DEFAULT_NIGHT_AMBIENT, MAX_NIGHT_AMBIENT, MIN_NIGHT_AMBIENT, type View } from './buildingGenerator/preview'
import { useHistory } from './buildingGenerator/useHistory'
import { useTownPlacement } from './buildingGenerator/useTownPlacement'
import PresetLibrary from './buildingGenerator/PresetLibrary'
import ParameterPanel, { type ParamValue } from './buildingGenerator/ParameterPanel'
import PlacementPanel from './buildingGenerator/PlacementPanel'
import SelectedBuildingParams from './buildingGenerator/SelectedBuildingParams'
import { decodeEmbeddedTexture, decodeTexture, download, MAX_LAYOUT_BYTES } from './buildingGenerator/files'
import { godotAddonZip, godotAddonZipName, writeGodotAddon } from '../lib/godotAddons'
import { loadGodotAddon } from '../lib/godotAddonSources'

type Doc = { recipe: BuildingRecipe; overrides: BuildingOverrides }

/**
 * Recipe keys that only recolour or relight the town. Every other key can change footprints and so the building ids that
 * per-building edits are keyed by, so changing one drops those edits (a single undoable commit).
 */
const COSMETIC: ReadonlySet<keyof BuildingRecipe> = new Set(['wall', 'tile', 'trim', 'accent', 'night'])
const reshuffles = (before: BuildingRecipe, after: BuildingRecipe) =>
  (Object.keys(after) as (keyof BuildingRecipe)[]).some(k => !COSMETIC.has(k) && before[k] !== after[k])

export default function BuildingGenerator({ onBack }: { onBack?: () => void }) {
  const { openGenerator } = useAgentImageGenerator()
  const { lang } = useLanguage()
  const c = buildingCopy[lang]
  const history = useHistory<Doc>({ recipe: defaultBuildingRecipe, overrides: {} })
  const { recipe, overrides } = history.present
  const [view, setView] = useState<View>('iso')
  const [texture, setTexture] = useState<HTMLCanvasElement | null>(null)
  const [error, setError] = useState('')
  const [snap, setSnap] = useState(0.5)
  const [curvedEaves, setCurvedEaves] = useState(true)
  const [scope, setScope] = useState<'town' | 'building'>('town')
  const [ambient, setAmbient] = useState(DEFAULT_NIGHT_AMBIENT)
  const [editable, setEditable] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null), artInput = useRef<HTMLInputElement>(null), layoutInput = useRef<HTMLInputElement>(null)
  const placement = useTownPlacement({
    canvas, recipe, overrides, view, snap, texture, curvedEaves, ambient, undo: history.undo, redo: history.redo,
    onChange: next => history.commit(d => ({ ...d, overrides: next })),
  })
  const { town } = placement
  const editing = scope === 'building' ? placement.selected : null
  const primaryClass = getClass(recipe.classId)
  const missingFromTown = recipe.layout !== 'single' && !!primaryClass && !placedInTown(primaryClass)

  function setRecipe(next: BuildingRecipe) {
    history.commit(d => reshuffles(d.recipe, next) ? { recipe: withCurrentCatalogue(next), overrides: {} } : { recipe: next, overrides: d.overrides })
  }
  const setParam = (key: ParamKey, value: ParamValue) => setRecipe({ ...recipe, [key]: value })
  function changeStyle(style: BuildingStyle) {
    if (style === 'mixed') setRecipe({ ...recipe, style })
    else setRecipe(recipeForClass({ ...recipe, style }, classesForStyle(style)[0].id))
  }

  async function applyTexture(input: File) {
    try { setTexture(await decodeTexture(input)); setError(''); return true }
    catch { setError(c.badImage); return false }
  }
  async function exportScene() {
    try {
      const scene = renderTownScene(town, {
        useWallTexture: !!texture, dayNight: true, curvedEaves, environment: { ambient: ambient / 100 }, editableBuildings: editable,
      })
      if (!texture && !editable) { download('settlement.tscn', scene, 'text/plain'); setError(''); return }
      const zip = new JSZip()
      zip.file('settlement.tscn', scene)
      if (texture) zip.file('wall.png', texture.toDataURL('image/png').split(',')[1], { base64: true })
      if (editable) writeGodotAddon(zip, 'building', await loadGodotAddon('building'))
      download('settlement.zip', await zip.generateAsync({ type: 'blob' }), 'application/zip')
      setError('')
    } catch { setError(c.packFail) }
  }
  async function exportAddon() {
    try { download(godotAddonZipName('building'), await godotAddonZip('building', await loadGodotAddon('building')), 'application/zip'); setError('') }
    catch { setError(c.packFail) }
  }
  function saveLayout() {
    download('building-layout.json', JSON.stringify(layoutDocument({ recipe, overrides }, texture?.toDataURL('image/png')), null, 2), 'application/json')
  }
  async function loadLayout(input: File | undefined) {
    if (!input) return
    try {
      if (input.size > MAX_LAYOUT_BYTES) throw Error('Layout too large')
      const layout = readBuildingLayout(JSON.parse(await input.text()))
      const art = await decodeEmbeddedTexture(layout.wallTexture)
      setTexture(art)
      history.commit({ recipe: layout.recipe, overrides: layout.overrides })
      placement.select(null); setError('')
    } catch { setError(c.badLayout) }
  }

  const classOptions = categories.map(category => ({
    label: CATEGORY_LABELS[category][lang],
    options: classesForStyle(recipe.style).filter(cls => cls.category === category)
      .map(cls => ({ value: cls.id, label: recipe.style === 'mixed' ? `${STYLE_LABELS[cls.style][lang]} · ${cls.names[lang]}` : cls.names[lang] })),
  })).filter(group => group.options.length)

  return <section style={{ maxWidth: 1240, margin: '0 auto', padding: 24, width: '100%', boxSizing: 'border-box', display: 'grid', gap: 18 }}>
    <div>
      {onBack && <Button onClick={onBack}>← {c.home}</Button>}
      <h1 style={{ marginBottom: 6 }}>{c.title}</h1>
      <p style={{ margin: 0 }}>{c.intro} <a href="https://frameronin.com/building-generator" target="_blank" rel="noreferrer">{c.showcase}</a></p>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: 24, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 12 }}>
        <canvas aria-label={c.preview} width={880} height={600} ref={canvas} style={{ width: '100%', borderRadius: 8, touchAction: 'none', cursor: 'pointer' }}
          {...placement.pointer} />
        <Space wrap>
          {(['iso', 'front', 'top'] as const).map(v => <Button key={v} aria-pressed={view === v} type={view === v ? 'primary' : 'default'} onClick={() => setView(v)}>{c[v]}</Button>)}
          <Segmented aria-label={c.timeOfDay} value={recipe.night ? 'night' : 'day'} onChange={v => setParam('night', v === 'night')}
            options={[{ value: 'day', label: c.day }, { value: 'night', label: c.night }]} />
          {recipe.night && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{c.ambient}
            <input type="range" aria-label={c.ambient} min={MIN_NIGHT_AMBIENT} max={MAX_NIGHT_AMBIENT} step={5} value={ambient} onChange={e => setAmbient(+e.target.value)} />{ambient}%</label>}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Switch size="small" aria-label={c.curvedEaves} checked={curvedEaves} onChange={setCurvedEaves} />{c.curvedEaves}</label>
          <Button disabled={!history.canUndo} onClick={history.undo}>{c.undo}</Button>
          <Button disabled={!history.canRedo} onClick={history.redo}>{c.redo}</Button>
          <small role="status">{fill(c.stats, { b: town.buildings.length, p: town.props.length, s: town.streets.length })}</small>
        </Space>
        <PlacementPanel lang={lang} town={town} style={recipe.style} selected={placement.selected?.id ?? null} edited={Object.keys(overrides).length} snap={snap}
          onSelect={placement.select} onPatch={placement.patch} onRotate={placement.rotate} onFaceStreet={placement.faceStreet}
          onReset={placement.reset} onSnap={setSnap} />
      </div>
      <div style={{ display: 'grid', gap: 14 }}>
        <Space wrap>
          <label style={{ display: 'grid', gap: 4 }}>{c.style}<Select aria-label={c.style} value={recipe.style} style={{ width: 150 }} onChange={changeStyle}
            options={buildingStyles.map(s => ({ value: s, label: STYLE_LABELS[s][lang] }))} /></label>
          <label style={{ display: 'grid', gap: 4 }}>{c.buildingClass}<Select aria-label={c.buildingClass} value={recipe.classId} style={{ width: 240 }} showSearch optionFilterProp="label"
            onChange={id => setRecipe(recipeForClass(recipe, id))} options={classOptions} /></label>
        </Space>
        {missingFromTown && <Alert type="info" showIcon role="note" title={c.notInTown} />}
        {placement.selected && <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{c.editScope}
          <Segmented aria-label={c.editScope} value={scope} onChange={v => setScope(v === 'building' ? 'building' : 'town')}
            options={[{ value: 'town', label: c.scopeTown }, { value: 'building', label: fill(c.scopeBuilding, { id: placement.selected.id }) }]} /></label>}
        {editing
          ? <SelectedBuildingParams key={editing.id} lang={lang} recipe={recipe} building={editing} override={overrides[editing.id]} onPatch={placement.patch} />
          : <ParameterPanel lang={lang} recipe={recipe} onChange={setParam} />}
        <Space wrap>
          <Button onClick={() => artInput.current?.click()}>{c.uploadTexture}</Button>
          <Button onClick={() => openGenerator({ initialPrompt: 'Create a square seamless architectural wall texture, evenly lit, straight-on, no doors or windows. Material: ', onUseImage: applyTexture })}>{c.generateTexture}</Button>
          {texture && <Button onClick={() => setTexture(null)}>{c.removeTexture}</Button>}
          <input hidden ref={artInput} type="file" accept="image/*" onChange={e => { const image = e.target.files?.[0]; if (image) void applyTexture(image); e.target.value = '' }} />
        </Space>
        <Space wrap>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Switch size="small" aria-label={c.editableBuildings} checked={editable} onChange={setEditable} />{c.editableBuildings}</label>
          <Button type="primary" onClick={() => void exportScene()}>{c.exportScene}</Button>
          <Button onClick={() => void exportAddon()}>{c.addonOnly}</Button>
          <Button onClick={saveLayout}>{c.saveLayout}</Button>
          <Button onClick={() => layoutInput.current?.click()}>{c.loadLayout}</Button>
          <input hidden aria-label={c.loadLayout} type="file" ref={layoutInput} accept=".json,application/json" onChange={e => { void loadLayout(e.target.files?.[0]); e.target.value = '' }} />
        </Space>
        {error && <Alert type="error" showIcon role="alert" title={error} />}
        {texture && <small>{c.unzip}</small>}
        {editable && <small>{c.editableHint}</small>}
        <small>{c.godotHint}</small>
      </div>
    </div>
    <PresetLibrary lang={lang} style={recipe.style} onApply={(preset: BuildingPreset) => setRecipe(applyPreset(recipe, preset))} onError={setError} />
  </section>
}
