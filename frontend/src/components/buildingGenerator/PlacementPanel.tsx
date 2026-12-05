import { Button, InputNumber, Select, Space } from 'antd'
import type { Lang } from '../../i18n/locales'
import { buildingCopy, fill } from '../../i18n/buildingGenerator'
import { BUILDING_CLASSES, getClass, STYLE_LABELS } from '../../lib/buildingCatalog'
import type { BuildingOverride, BuildingStyle, Town } from '../../lib/buildingTypes'

type Props = {
  lang: Lang; town: Town; style: BuildingStyle; selected: string | null; edited: number; snap: number
  onSelect: (id: string | null) => void; onPatch: (patch: BuildingOverride) => void
  onRotate: (degrees: number) => void; onFaceStreet: () => void; onReset: () => void; onSnap: (step: number) => void
}

const field = { display: 'grid', gap: 4 } as const

/** Per-building placement: select, move, rotate, raise, change floors or type. */
export default function PlacementPanel(p: Props) {
  const c = buildingCopy[p.lang]
  const building = p.town.buildings.find(b => b.id === p.selected)
  const name = (classId: string) => getClass(classId)?.names[p.lang] ?? classId
  const classes = BUILDING_CLASSES.filter(cls => cls.plot && (p.style === 'mixed' || cls.style === p.style))
  const number = (text: string, value: number, step: number, min: number, max: number, apply: (v: number) => void) =>
    <label style={field}>{text}<InputNumber aria-label={text} value={Math.round(value * 100) / 100} step={step} min={min} max={max} style={{ width: '100%' }}
      onChange={v => { if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) apply(v) }} /></label>
  return <section aria-label={c.placement} style={{ display: 'grid', gap: 10 }}>
    <h3 style={{ margin: 0 }}>{c.placement} <small style={{ fontWeight: 400, opacity: 0.7 }}>{fill(c.overrides, { n: p.edited })}</small></h3>
    <Space wrap>
      <Select aria-label={c.pickBuilding} allowClear placeholder={c.pickBuilding} value={building?.id} style={{ width: 220 }} onChange={v => p.onSelect(v ?? null)}
        options={p.town.buildings.map(b => ({ value: b.id, label: `${b.id} · ${name(b.classId)}` }))} />
      <label>{c.snap} <Select aria-label={c.snap} value={p.snap} style={{ width: 90 }} onChange={p.onSnap}
        options={[{ value: 0, label: c.snapOff }, { value: 0.5, label: '0.5 m' }, { value: 1, label: '1 m' }, { value: 2, label: '2 m' }]} /></label>
    </Space>
    {building ? <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: 10 }}>
        {number(c.posX, building.x, p.snap || 0.1, -1000, 1000, x => p.onPatch({ x }))}
        {number(c.posZ, building.z, p.snap || 0.1, -1000, 1000, z => p.onPatch({ z }))}
        {number(c.rotation, building.rotY, 15, -360, 360, rotY => p.onPatch({ rotY }))}
        {number(c.elevation, building.y, 0.1, -50, 50, y => p.onPatch({ y }))}
        {number(c.buildingFloors, building.floors, 1, 1, 9, floors => p.onPatch({ floors: Math.round(floors) }))}
        <label style={field}>{c.buildingType}<Select aria-label={c.buildingType} value={building.classId} showSearch optionFilterProp="label" onChange={classId => p.onPatch({ classId })}
          options={classes.map(cls => ({ value: cls.id, label: p.style === 'mixed' ? `${STYLE_LABELS[cls.style][p.lang]} · ${cls.names[p.lang]}` : cls.names[p.lang] }))} /></label>
      </div>
      <Space wrap>
        <Button onClick={() => p.onRotate(-90)}>{c.rotateLeft}</Button>
        <Button onClick={() => p.onRotate(90)}>{c.rotateRight}</Button>
        <Button disabled={!p.town.streets.length} onClick={p.onFaceStreet}>{c.faceStreet}</Button>
        <Button disabled={!building.overridden} onClick={p.onReset}>{c.resetBuilding}</Button>
      </Space>
    </> : <small>{c.noSelection}</small>}
    <small>{c.placementHint}</small>
  </section>
}
