import { Flex, InputNumber, Typography } from 'antd'
import { BIG_PIXEL_TIERS, MAX_MARGIN, RESKIN_AA, RESKIN_MODES, RESKIN_SCALES, RESKIN_SUBJECTS, type BigPixelTier, type ReskinAa, type ReskinMode, type ReskinScale, type ReskinSettings, type ReskinSubject } from '../../lib/reskinOptions'
import type { ReskinCopy } from './copy'

export interface ReskinModeSettingsProps {
  settings: ReskinSettings
  change: (settings: ReskinSettings) => void
  disabled: boolean
  copy: ReskinCopy
}

/** Reskin mode, subject, HD scale and AA, and the big-pixel tier. */
export default function ReskinModeSettings({ settings, change, disabled, copy }: ReskinModeSettingsProps) {
  const update = (patch: Partial<ReskinSettings>) => change({ ...settings, ...patch })
  return <Flex vertical gap={8}>
    <Flex gap={12} align="center" wrap>
      <label>{copy.mode} <select value={settings.mode} disabled={disabled || !!settings.bigPixel}
        onChange={e => update({ mode: e.target.value as ReskinMode })}>
        {RESKIN_MODES.map(mode => <option key={mode} value={mode}>{copy.modes[mode]}</option>)}
      </select></label>
      <label>{copy.subject} <select value={settings.subject} disabled={disabled}
        onChange={e => update({ subject: e.target.value as ReskinSubject })}>
        {RESKIN_SUBJECTS.map(subject => <option key={subject} value={subject}>{copy.subjects[subject]}</option>)}
      </select></label>
      <label><input type="checkbox" checked={!!settings.bigPixel} disabled={disabled}
        onChange={e => update(e.target.checked ? { bigPixel: 'auto', mode: 'pixel' } : { bigPixel: null })} /> {copy.bigPixel}</label>
      {settings.bigPixel && <label>{copy.bigPixelTier} <select value={settings.bigPixel} disabled={disabled}
        onChange={e => update({ bigPixel: e.target.value as BigPixelTier })}>
        {BIG_PIXEL_TIERS.map(tier => <option key={tier} value={tier}>{copy.tiers[tier]}</option>)}
      </select></label>}
    </Flex>
    {settings.mode === 'complex' && !settings.bigPixel && <Flex gap={12} align="center" wrap>
      <label>{copy.scale} <select value={settings.scale} disabled={disabled} onChange={e => update({ scale: e.target.value as ReskinScale })}>
        {RESKIN_SCALES.map(scale => <option key={scale} value={scale}>{scale}×{scale === '1' ? ' ' + copy.scaleDefault : ''}</option>)}
      </select></label>
      <label>{copy.margin} <InputNumber aria-label={copy.margin} min={0} max={MAX_MARGIN} precision={0} disabled={disabled} value={settings.margin}
        onChange={value => update({ margin: Math.max(0, Math.min(MAX_MARGIN, Math.round(value ?? 0))) })} /></label>
    </Flex>}
    {settings.mode !== 'pixel' && !settings.bigPixel && <label>{copy.aa} <select aria-label={copy.aa} value={settings.aa} disabled={disabled}
      onChange={e => update({ aa: e.target.value as ReskinAa })}>
      {RESKIN_AA.map(aa => <option key={aa} value={aa}>{copy.aaOptions[aa]}</option>)}
    </select></label>}
    <Typography.Text type="secondary">{settings.bigPixel ? copy.bigPixelHelp : copy.modeHelp[settings.mode]}</Typography.Text>
  </Flex>
}
