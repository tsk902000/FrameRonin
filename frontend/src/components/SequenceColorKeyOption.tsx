import { useLanguage } from '../i18n/context'
import type { SequenceColorKey } from '../lib/sequenceColorKey'

export function SequenceColorKeyOption({ enabled, toggle, settings, change }: {
  enabled: boolean
  toggle: (value: boolean) => void
  settings: SequenceColorKey
  change: (value: SequenceColorKey) => void
}) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  return <div>
    <label><input type="checkbox" checked={enabled} onChange={e => toggle(e.target.checked)} />
      {l('Traditional color key', '传统颜色去背', '従来の色抜き')}</label>
    {enabled && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <label>{l('Key color', '去背颜色', '抜く色')} <input type="color" value={settings.color}
        onChange={e => change({ ...settings, color: e.target.value })} /></label>
      <label>{l('Color tolerance', '颜色容差', '色の許容差')} <input type="number" min={0} max={255} value={settings.tolerance}
        onChange={e => change({ ...settings, tolerance: Math.min(255, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></label>
      <label>{l('Edge shrink (px)', '边缘收缩（像素）', '輪郭の収縮（px）')} <input type="number" min={0} max={4} value={settings.shrink}
        onChange={e => change({ ...settings, shrink: Math.min(4, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></label>
      <label><input type="checkbox" checked={settings.hard} onChange={e => change({ ...settings, hard: e.target.checked })} />
        {l('Hard alpha edges', '硬边轮廓', '輪郭のアルファを二値化')}</label>
    </div>}
  </div>
}
