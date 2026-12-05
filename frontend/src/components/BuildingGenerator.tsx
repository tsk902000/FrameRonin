import { useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import JSZip from 'jszip'
import { Alert, Button, Select, Space, Switch } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { buildingCopy, fill } from '../i18n/buildingGenerator'
import {
  applyOverrides, applyPreset, buildingStyles, CATEGORY_LABELS, categories, classesForStyle, defaultBuildingRecipe, generateTown, getClass,
  layoutDocument, nearestStreetYaw, placedInTown, readBuildingLayout, recipeForClass, renderTownScene, STYLE_LABELS,
  type BuildingOverride, type BuildingOverrides, type BuildingPreset, type BuildingRecipe, type BuildingStyle, type ParamKey,
} from '../lib/buildingGenerator'
import { dragToGround, paintTown, pickBuilding, type PaintResult, type Projection, type View } from './buildingGenerator/preview'
import { useHistory } from './buildingGenerator/useHistory'
import PresetLibrary from './buildingGenerator/PresetLibrary'
import ParameterPanel, { type ParamValue } from './buildingGenerator/ParameterPanel'
import PlacementPanel from './buildingGenerator/PlacementPanel'
import { decodeEmbeddedTexture, decodeTexture, download, MAX_LAYOUT_BYTES } from './buildingGenerator/files'

type Doc = { recipe: BuildingRecipe; overrides: BuildingOverrides }
type Drag = { id: string; pointer: number; start: [number, number]; origin: { x: number; z: number }; before: Doc; projection: Projection; moved: boolean }

/**
 * Recipe keys that only recolour or relight the town. Every other key can change footprints and so the building ids that
 * per-building edits are keyed by, so changing one drops those edits (a single undoable commit).
 */
const COSMETIC: ReadonlySet<keyof BuildingRecipe> = new Set(['wall', 'tile', 'trim', 'accent', 'night'])
const reshuffles = (before: BuildingRecipe, after: BuildingRecipe) =>
  (Object.keys(after) as (keyof BuildingRecipe)[]).some(k => !COSMETIC.has(k) && before[k] !== after[k])
const normaliseYaw = (deg: number) => { const d = ((deg % 360) + 540) % 360 - 180; return Math.round((d === -180 ? 180 : d) * 100) / 100 }

function canvasPoint(e: ReactPointerEvent<HTMLCanvasElement>): [number, number] {
  const r = e.currentTarget.getBoundingClientRect()
  return [(e.clientX - r.left) * e.currentTarget.width / r.width, (e.clientY - r.top) * e.currentTarget.height / r.height]
}

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export default function BuildingGenerator({ onBack }: { onBack?: () => void }) {
  const { openGenerator } = useAgentImageGenerator()
  const { lang } = useLanguage()
  const c = buildingCopy[lang]
  const history = useHistory<Doc>({ recipe: defaultBuildingRecipe, overrides: {} })
  const { recipe, overrides } = history.present
  const [view, setView] = useState<View>('iso')
  const [texture, setTexture] = useState<HTMLCanvasElement | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [snap, setSnap] = useState(0.5)
  const canvas = useRef<HTMLCanvasElement>(null), painted = useRef<PaintResult | null>(null), drag = useRef<Drag | null>(null)
  const artInput = useRef<HTMLInputElement>(null), layoutInput = useRef<HTMLInputElement>(null)
  const base = useMemo(() => generateTown(recipe), [recipe])
  const town = useMemo(() => applyOverrides(base, recipe, overrides), [base, recipe, overrides])
  const selectedId = selected && town.buildings.some(b => b.id === selected) ? selected : null
  const selectedBuilding = town.buildings.find(b => b.id === selectedId)
  const primaryClass = getClass(recipe.classId)
  const missingFromTown = recipe.layout !== 'single' && !!primaryClass && !placedInTown(primaryClass)

  useEffect(() => {
    if (canvas.current) painted.current = paintTown(canvas.current, town, view, { texture, selected: selectedId, projection: drag.current?.projection })
  }, [town, view, texture, selectedId])

  function setRecipe(next: BuildingRecipe) {
    history.commit(d => ({ recipe: next, overrides: reshuffles(d.recipe, next) ? {} : d.overrides }))
  }
  const setParam = (key: ParamKey, value: ParamValue) => setRecipe({ ...recipe, [key]: value })
  function changeStyle(style: BuildingStyle) {
    if (style === 'mixed') setRecipe({ ...recipe, style })
    else setRecipe(recipeForClass({ ...recipe, style }, classesForStyle(style)[0].id))
  }
  function patch(id: string, change: BuildingOverride) {
    history.commit(d => ({ ...d, overrides: { ...d.overrides, [id]: { ...d.overrides[id], ...change } } }))
  }
  function resetBuilding(id: string) {
    history.commit(d => ({ ...d, overrides: Object.fromEntries(Object.entries(d.overrides).filter(([key]) => key !== id)) }))
  }
  const rotate = (degrees: number) => { if (selectedBuilding) patch(selectedBuilding.id, { rotY: normaliseYaw(selectedBuilding.rotY + degrees) }) }
  function faceStreet() {
    if (!selectedBuilding) return
    const yaw = nearestStreetYaw(town.streets, selectedBuilding.x, selectedBuilding.z)
    if (yaw !== null) patch(selectedBuilding.id, { rotY: yaw })
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (typing(e.target)) return
    const key = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) { e.preventDefault(); history.undo() }
    else if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); history.redo() }
    else if (key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && selectedBuilding) { e.preventDefault(); rotate(e.shiftKey ? 15 : 90) }
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  function pointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!painted.current || e.button !== 0) return
    const [x, y] = canvasPoint(e)
    const id = pickBuilding(painted.current, x, y), building = town.buildings.find(b => b.id === id)
    setSelected(id)
    if (!building) return
    drag.current = { id: building.id, pointer: e.pointerId, start: [x, y], origin: { x: building.x, z: building.z }, before: history.present, projection: painted.current.projection, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function pointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const [x, y] = canvasPoint(e)
    if (!d.moved && Math.hypot(x - d.start[0], y - d.start[1]) < 3) return
    d.moved = true
    const { dx, dz } = dragToGround(d.projection, x - d.start[0], y - d.start[1])
    const snapTo = (v: number) => snap ? Math.round(v / snap) * snap : Math.round(v * 100) / 100
    history.replace(cur => ({ ...cur, overrides: { ...cur.overrides, [d.id]: { ...cur.overrides[d.id], x: snapTo(d.origin.x + dx), z: snapTo(d.origin.z + dz) } } }))
  }
  function pointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    if (d.moved) history.checkpoint(d.before)
  }

  async function applyTexture(input: File) {
    try { setTexture(await decodeTexture(input)); setError(''); return true }
    catch { setError(c.badImage); return false }
  }
  async function exportScene() {
    try {
      const scene = renderTownScene(town, { useWallTexture: !!texture })
      if (!texture) { download('settlement.tscn', scene, 'text/plain'); setError(''); return }
      const zip = new JSZip()
      zip.file('settlement.tscn', scene)
      zip.file('wall.png', texture.toDataURL('image/png').split(',')[1], { base64: true })
      download('settlement.zip', await zip.generateAsync({ type: 'blob' }), 'application/zip')
      setError('')
    } catch { setError(c.packFail) }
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
      setSelected(null); setError('')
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
          onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} />
        <Space wrap>
          {(['iso', 'front', 'top'] as const).map(v => <Button key={v} aria-pressed={view === v} type={view === v ? 'primary' : 'default'} onClick={() => setView(v)}>{c[v]}</Button>)}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Switch size="small" aria-label={c.night} checked={recipe.night} onChange={v => setParam('night', v)} />{c.night}</label>
          <Button disabled={!history.canUndo} onClick={history.undo}>{c.undo}</Button>
          <Button disabled={!history.canRedo} onClick={history.redo}>{c.redo}</Button>
          <small role="status">{fill(c.stats, { b: town.buildings.length, p: town.props.length, s: town.streets.length })}</small>
        </Space>
        <PlacementPanel lang={lang} town={town} style={recipe.style} selected={selectedId} edited={Object.keys(overrides).length} snap={snap}
          onSelect={setSelected} onPatch={change => { if (selectedId) patch(selectedId, change) }} onRotate={rotate} onFaceStreet={faceStreet}
          onReset={() => { if (selectedId) resetBuilding(selectedId) }} onSnap={setSnap} />
      </div>
      <div style={{ display: 'grid', gap: 14 }}>
        <Space wrap>
          <label style={{ display: 'grid', gap: 4 }}>{c.style}<Select aria-label={c.style} value={recipe.style} style={{ width: 150 }} onChange={changeStyle}
            options={buildingStyles.map(s => ({ value: s, label: STYLE_LABELS[s][lang] }))} /></label>
          <label style={{ display: 'grid', gap: 4 }}>{c.buildingClass}<Select aria-label={c.buildingClass} value={recipe.classId} style={{ width: 240 }} showSearch optionFilterProp="label"
            onChange={id => setRecipe(recipeForClass(recipe, id))} options={classOptions} /></label>
        </Space>
        {missingFromTown && <Alert type="info" showIcon role="note" title={c.notInTown} />}
        <ParameterPanel lang={lang} recipe={recipe} onChange={setParam} />
        <Space wrap>
          <Button onClick={() => artInput.current?.click()}>{c.uploadTexture}</Button>
          <Button onClick={() => openGenerator({ initialPrompt: 'Create a square seamless architectural wall texture, evenly lit, straight-on, no doors or windows. Material: ', onUseImage: applyTexture })}>{c.generateTexture}</Button>
          {texture && <Button onClick={() => setTexture(null)}>{c.removeTexture}</Button>}
          <input hidden ref={artInput} type="file" accept="image/*" onChange={e => { const image = e.target.files?.[0]; if (image) void applyTexture(image); e.target.value = '' }} />
        </Space>
        <Space wrap>
          <Button type="primary" onClick={() => void exportScene()}>{c.exportScene}</Button>
          <Button onClick={saveLayout}>{c.saveLayout}</Button>
          <Button onClick={() => layoutInput.current?.click()}>{c.loadLayout}</Button>
          <input hidden aria-label={c.loadLayout} type="file" ref={layoutInput} accept=".json,application/json" onChange={e => { void loadLayout(e.target.files?.[0]); e.target.value = '' }} />
        </Space>
        {error && <Alert type="error" showIcon role="alert" title={error} />}
        {texture && <small>{c.unzip}</small>}
        <small>{c.godotHint}</small>
      </div>
    </div>
    <PresetLibrary lang={lang} style={recipe.style} onApply={(preset: BuildingPreset) => setRecipe(applyPreset(recipe, preset))} onError={setError} />
  </section>
}
