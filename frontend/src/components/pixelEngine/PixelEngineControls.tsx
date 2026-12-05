import { Checkbox, InputNumber, Radio, Space, Switch, Typography } from 'antd'
import { PIXEL_ENGINE_LIMITS, type PixelEngineSettings } from '../../lib/pixelEngine'
import type { PixelEngineCopy } from './pixelEngineCopy'

const { Text } = Typography

interface ControlsProps {
  copy: PixelEngineCopy
  settings: PixelEngineSettings
  live: boolean
  onLive: (live: boolean) => void
  onChange: (next: PixelEngineSettings) => void
}

function NumberField({ label, value, range, step = 1, disabled, onChange }: {
  label: string
  value: number
  range: readonly [number, number]
  step?: number
  disabled?: boolean
  onChange: (value: number) => void
}) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Text>{label}</Text>
      <InputNumber aria-label={label} min={range[0]} max={range[1]} step={step} precision={step < 1 ? 1 : 0}
        disabled={disabled} value={value} style={{ width: 88 }}
        onChange={(v) => { if (typeof v === 'number' && Number.isFinite(v)) onChange(v) }} />
    </label>
  )
}

/** Parameter panel; every change produces a new settings object (live mode re-runs after a short debounce). */
export default function PixelEngineControls({ copy, settings, live, onLive, onChange }: ControlsProps) {
  const set = <K extends keyof PixelEngineSettings>(key: K, value: PixelEngineSettings[K]) => onChange({ ...settings, [key]: value })
  const L = PIXEL_ENGINE_LIMITS
  return (
    <Space direction="vertical" size="small" style={{ width: '100%' }}>
      <Space wrap align="center">
        <Text strong>{copy.grid}</Text>
        <Radio.Group value={settings.gridMode} onChange={(e) => set('gridMode', e.target.value === 'manual' ? 'manual' : 'auto')}
          options={[{ value: 'auto', label: copy.auto }, { value: 'manual', label: copy.manual }]} optionType="button" />
        {settings.gridMode === 'manual'
          ? <NumberField label={copy.cellSize} value={settings.cellSize} range={L.cellSize} onChange={(v) => set('cellSize', v)} />
          : <NumberField label={copy.autoMax} value={settings.autoMax} range={L.autoMax} onChange={(v) => set('autoMax', v)} />}
      </Space>
      <Space wrap align="center">
        <Checkbox checked={settings.quantize} onChange={(e) => set('quantize', e.target.checked)}>{copy.quantize}</Checkbox>
        <NumberField label={copy.colors} value={settings.colors} range={L.colors} disabled={!settings.quantize} onChange={(v) => set('colors', v)} />
        <NumberField label={copy.delta} value={settings.delta} range={L.delta} disabled={!settings.quantize} onChange={(v) => set('delta', v)} />
      </Space>
      <Space wrap align="center">
        <Checkbox checked={settings.regionMerge} onChange={(e) => set('regionMerge', e.target.checked)}>{copy.regionMerge}</Checkbox>
        <NumberField label={copy.regionThreshold} value={settings.regionThreshold} range={L.regionThreshold} step={0.1}
          disabled={!settings.regionMerge} onChange={(v) => set('regionThreshold', v)} />
      </Space>
      <Space wrap align="center">
        <Checkbox checked={settings.matte} onChange={(e) => set('matte', e.target.checked)}>{copy.matte}</Checkbox>
        <NumberField label={copy.matteTolerance} value={settings.matteTolerance} range={L.matteTolerance}
          disabled={!settings.matte} onChange={(v) => set('matteTolerance', v)} />
      </Space>
      <Space align="center">
        <Switch checked={live} onChange={onLive} aria-label={copy.live} />
        <Text>{copy.live}</Text>
      </Space>
    </Space>
  )
}
