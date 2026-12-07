import { useState } from 'react'
import { Button, Checkbox, Flex, InputNumber, Radio, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { cutoutDefaults, type Connectivity, type CutoutSettings } from '../lib/hd2dCutout'
import { hd2dCutoutCopy } from './hd2dCutoutCopy'

const BASE = {
  en: ['Background color', 'Tolerance', 'Only background connected to the top-left corner', 'Only background connected to an outer edge', 'Sample background color from edges', 'Protect foreground color', 'Foreground color', 'Protect small enclosed highlights (such as eyes)', 'Remove isolated components up to (px)'],
  zh: ['背景颜色', '容差', '仅移除与左上角连通的背景', '仅去除与外边缘连通的背景', '自动采样边缘背景色', '保护前景颜色', '前景颜色', '保护小块封闭高光（如眼白）', '去除孤立像素（最大面积）'],
  ja: ['背景色', '許容値', '左上に連結した背景のみ除去', '外周につながる背景のみ除去', '外周から背景色を取得', '前景色を保護', '前景色', '小さい閉じたハイライト（白目など）を保護', '孤立部分を除去（最大面積）'],
}

interface NumberProps {
  label: string
  value: number
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number) => void
}

function NumberSetting({ label, value, min, max, disabled, onChange }: NumberProps) {
  return <label>{label} <InputNumber aria-label={label} size="small" min={min} max={max} precision={0} value={value} disabled={disabled}
    onChange={next => typeof next === 'number' && onChange(Math.min(max, Math.max(min, Math.round(next))))} /></label>
}

export interface Hd2dCutoutSettingsProps {
  value: CutoutSettings
  onChange: (value: CutoutSettings) => void
  disabled?: boolean
}

/** Colour-key settings for Max sheets, with the post-processing passes in a collapsible section. */
export default function Hd2dCutoutSettings({ value, onChange, disabled }: Hd2dCutoutSettingsProps) {
  const { lang } = useLanguage()
  const words = BASE[lang]
  const c = hd2dCutoutCopy[lang]
  const [foreground, setForeground] = useState(value.protectColor ?? '#000000')
  const set = (patch: Partial<CutoutSettings>) => onChange({ ...value, ...patch })
  const number = (label: string, key: 'edgeStrength' | 'edgeDepth' | 'edgeColorDistance' | 'interiorSize' | 'outline' | 'protectStrength', min: number, max: number) =>
    <NumberSetting label={label} min={min} max={max} disabled={disabled} value={value[key] ?? cutoutDefaults[key]} onChange={next => set({ [key]: next })} />
  return <Flex vertical align="start" gap={8}>
    <label>{words[0]} <input disabled={disabled} type="color" value={value.background} onChange={e => set({ background: e.target.value })} /></label>
    <label>{words[1]} <input disabled={disabled} type="range" min="0" max="255" value={value.tolerance} onChange={e => set({ tolerance: Number(e.target.value) })} /> {value.tolerance}</label>
    <Checkbox disabled={disabled} checked={value.connected} onChange={e => set({ connected: e.target.checked })}>{value.autoColor ? words[3] : words[2]}</Checkbox>
    <Checkbox disabled={disabled} checked={value.autoColor} onChange={e => set({ autoColor: e.target.checked })}>{words[4]}</Checkbox>
    <Checkbox disabled={disabled} checked={!!value.protectColor} onChange={e => set({ protectColor: e.target.checked ? foreground : undefined })}>{words[5]}</Checkbox>
    {value.protectColor && <Flex gap={12} wrap="wrap" align="center">
      <label>{words[6]} <input type="color" disabled={disabled} value={value.protectColor} onChange={e => { setForeground(e.target.value); set({ protectColor: e.target.value }) }} /></label>
      {number(c.protectStrength, 'protectStrength', 1, 128)}
    </Flex>}
    {!value.connected && <Checkbox disabled={disabled} checked={value.protectEyes} onChange={e => set({ protectEyes: e.target.checked })}>{words[7]}</Checkbox>}
    <NumberSetting label={words[8]} min={0} max={64} disabled={disabled} value={value.speckArea} onChange={speckArea => set({ speckArea })} />
    <details style={{ width: '100%', paddingLeft: 12, borderLeft: '2px solid rgba(154, 139, 120, 0.45)', marginTop: 4 }}>
      <summary style={{ cursor: 'pointer', fontSize: 13 }}>{c.post}</summary>
      <Flex vertical align="start" gap={8} style={{ marginTop: 8 }}>
        <Radio.Group aria-label={c.connectivity} disabled={disabled} value={value.connectivity ?? 4} onChange={e => set({ connectivity: e.target.value as Connectivity })}>
          <Radio value={4}>{c.four}</Radio>
          <Radio value={8}>{c.eight}</Radio>
        </Radio.Group>
        <Checkbox disabled={disabled} checked={!!value.smart} onChange={e => set({ smart: e.target.checked })}>{c.smart}</Checkbox>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.smartHint}</Typography.Text>
        <Checkbox disabled={disabled} checked={!!value.gradient} onChange={e => set({ gradient: e.target.checked })}>{c.gradient}</Checkbox>
        <Flex gap={12} wrap="wrap">
          {number(c.edgeStrength, 'edgeStrength', 0, 3)}
          {number(c.edgeDepth, 'edgeDepth', 1, 3)}
          {number(c.edgeColorDistance, 'edgeColorDistance', 0, 255)}
          {number(c.interiorSize, 'interiorSize', 0, 4096)}
          {number(c.outline, 'outline', 0, 3)}
        </Flex>
        <Button size="small" disabled={disabled} onClick={() => onChange({ ...value, ...cutoutDefaults })}>{c.reset}</Button>
      </Flex>
    </details>
  </Flex>
}
