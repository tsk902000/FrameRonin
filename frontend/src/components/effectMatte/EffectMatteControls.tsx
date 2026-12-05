import { Button, InputNumber, Segmented, Slider, Space, Typography } from 'antd'
import { EFFECT_PRESETS, EFFECT_SLIDERS, type EffectBackground, type EffectMatteSettings, type EffectModel } from '../../lib/effectMatte'
import type { EffectMatteCopy } from './effectMatteCopy'

const { Text } = Typography

type SliderKey = keyof typeof EFFECT_SLIDERS

export interface EffectMatteControlsProps {
  settings: EffectMatteSettings
  onChange: (next: EffectMatteSettings) => void
  onPreset: (background: Exclude<EffectBackground, 'custom'>) => void
  onReset: () => void
  c: EffectMatteCopy
}

function visibleSliders(s: EffectMatteSettings): SliderKey[] {
  const all: SliderKey[] = ['colorTolerance', 'blackPoint', 'whitePoint', 'density', 'despill']
  return all.filter((k) => !(s.model === 'black' && (k === 'despill' || k === 'colorTolerance')) && !(s.background === 'white' && k === 'despill'))
}

/** Background presets, model switch and the five shaping sliders (each paired with a numeric field). */
export default function EffectMatteControls({ settings, onChange, onPreset, onReset, c }: EffectMatteControlsProps) {
  const hex = '#' + settings.key.map((v) => v.toString(16).padStart(2, '0')).join('')
  const modelHint = settings.model === 'black' ? c.blackHint : settings.model === 'color' ? c.colorHint : c.smokeHint
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Space wrap>
        {(Object.keys(EFFECT_PRESETS) as Exclude<EffectBackground, 'custom'>[]).map((bg) => (
          <Button key={bg} type={settings.background === bg ? 'primary' : 'default'} aria-pressed={settings.background === bg} onClick={() => onPreset(bg)}>
            {c.backgrounds[bg]}
          </Button>
        ))}
        <Button onClick={onReset}>{c.reset}</Button>
      </Space>
      <Text type="secondary" style={{ fontSize: 12 }}>{c.backgroundHint}</Text>
      <Space align="center">
        <Text>{c.keyColor}:</Text>
        <span data-testid="effect-matte-key" data-color={hex} style={{ display: 'inline-block', width: 18, height: 18, borderRadius: 3, background: hex, border: '1px solid rgba(0,0,0,.3)' }} />
        <Text code>{hex}</Text>
        {settings.background === 'custom' && <Text type="secondary">({c.custom})</Text>}
      </Space>
      {settings.model !== 'black' && (
        <Segmented value={settings.model} onChange={(v) => onChange({ ...settings, model: v as EffectModel })}
          options={[{ value: 'color', label: c.modelColor }, { value: 'smoke', label: c.modelSmoke }]} />
      )}
      <Text type="secondary" style={{ fontSize: 12 }}>{modelHint}</Text>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '8px 24px' }}>
        {visibleSliders(settings).map((key) => {
          const range = EFFECT_SLIDERS[key]
          const label = c[key]
          return (
            <div key={key}>
              <Space align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
                <Text>{label}</Text>
                <InputNumber size="small" aria-label={label} min={range.min} max={range.max} step={range.step} value={settings[key]}
                  onChange={(v) => typeof v === 'number' && onChange({ ...settings, [key]: v })} style={{ width: 84 }} />
              </Space>
              <Slider min={range.min} max={range.max} step={range.step} value={settings[key]} onChange={(v) => onChange({ ...settings, [key]: v })} />
            </div>
          )
        })}
      </div>
    </Space>
  )
}
