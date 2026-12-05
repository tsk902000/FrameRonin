// Brush picker and brush settings for the Terrain Editor: sculpt, paint and region tools.
import type { Brush } from '../lib/terrain'
import { PAINT_BRUSHES } from '../lib/terrainPaint'
import { MAX_PLANT_DENSITY, MIN_PLANT_DENSITY, PLANT_BRUSH_KINDS, type PlantBrushKind } from '../lib/terrainPlants'
import type { TerrainCopy } from './terrainEditorCopy'
import { isPaintTool, SCULPT_BRUSHES, type TerrainTool, type ToolSettings } from './terrainTools'

export interface ToolLabels { brush: string; radius: string; strength: string; target: string; sculptNames: Record<Brush, string> }

interface Props {
  settings: ToolSettings
  onChange: (patch: Partial<ToolSettings>) => void
  slotNames: readonly string[]
  labels: ToolLabels
  c: TerrainCopy
}

/** Brush select plus only the settings the chosen brush uses. */
export default function TerrainToolPanel({ settings: s, onChange, slotNames, labels, c }: Props) {
  const strengthUsed = (!isPaintTool(s.tool) && s.tool !== 'plant') || s.tool === 'tint' || s.tool === 'wetness'
  const eraseUsed = s.tool === 'tint' || s.tool === 'wetness' || s.tool === 'hole' || s.tool === 'plant'
  return <>
    <label>{labels.brush} <select aria-label={labels.brush} value={s.tool} onChange={e => onChange({ tool: e.target.value as TerrainTool })}>
      <optgroup label={c.sculpt}>{SCULPT_BRUSHES.map(b => <option key={b} value={b}>{labels.sculptNames[b]}</option>)}</optgroup>
      <optgroup label={c.paint}>{PAINT_BRUSHES.map(b => <option key={b} value={b}>{c.brushes[b]}</option>)}</optgroup>
      <optgroup label={c.vegetation}><option value="plant">{c.plantTool}</option></optgroup>
      <option value="region">{c.regionTool}</option>
    </select></label>
    {s.tool !== 'region' && <label>{labels.radius} <input type="range" min={1} max={32} value={s.radius} onChange={e => onChange({ radius: +e.target.value })} /> {s.radius}</label>}
    {strengthUsed && s.tool !== 'region' && <label>{labels.strength} <input type="range" min={1} max={100} value={s.strength} onChange={e => onChange({ strength: +e.target.value })} /> {s.strength}%</label>}
    {s.tool === 'flatten' && <label>{labels.target} <input type="range" value={s.target} onChange={e => onChange({ target: +e.target.value })} /> {s.target}%</label>}
    {s.tool === 'material' && <label>{c.slot} <select aria-label={c.slot} value={Math.min(s.slot, slotNames.length - 1)} onChange={e => onChange({ slot: +e.target.value })}>
      {slotNames.map((name, i) => <option key={i} value={i}>{i + 1} · {name}</option>)}
    </select></label>}
    {s.tool === 'tint' && <label>{c.tintColor} <input type="color" aria-label={c.tintColor} value={s.color} onChange={e => onChange({ color: e.target.value })} /></label>}
    {s.tool === 'plant' && <label>{c.plantKind} <select aria-label={c.plantKind} value={s.plantKind} onChange={e => onChange({ plantKind: e.target.value as PlantBrushKind })}>
      {PLANT_BRUSH_KINDS.map(kind => <option key={kind} value={kind}>{c.plantKinds[kind]}</option>)}
    </select></label>}
    {s.tool === 'plant' && !s.erase && <label>{c.plantDensity} <input type="range" aria-label={c.plantDensity} min={MIN_PLANT_DENSITY} max={MAX_PLANT_DENSITY} step={0.2}
      value={s.plantDensity} onChange={e => onChange({ plantDensity: +e.target.value })} /> {s.plantDensity}</label>}
    {eraseUsed && <label><input type="checkbox" checked={s.erase} onChange={e => onChange({ erase: e.target.checked })} /> {c.erase}</label>}
  </>
}
