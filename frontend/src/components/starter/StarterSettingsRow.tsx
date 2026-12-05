import { useId } from 'react'
import { Checkbox, Flex, Input, InputNumber, Select } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import {
  DEFAULT_BACKGROUND, FIXED_HEIGHTS, HEIGHT_MAX, HEIGHT_MIN, MAX_DRAWS, normalizeHex, starterTemplate,
} from '../../lib/starterTemplates'
import type { StarterCopy } from './copy'
import TemplatePicker from './TemplatePicker'
import type { StarterSettings } from './useStarterForm'

interface StarterSettingsRowProps {
  lang: Lang
  copy: StarterCopy
  value: StarterSettings
  /** Locks the template and height while references are prepared or a material batch runs. */
  disabled: boolean
  onChange: (patch: Partial<StarterSettings>) => void
}

/** Template, target height, backdrop colour, draw count and body type above the starter form. */
export default function StarterSettingsRow({ lang, copy, value, disabled, onChange }: StarterSettingsRowProps) {
  const { t } = useLanguage()
  const heightId = useId()
  const template = starterTemplate(value.templateId)
  const hex = normalizeHex(value.background)
  return <Flex align="end" gap={12} wrap="wrap">
    <TemplatePicker lang={lang} copy={copy} value={value.templateId} disabled={disabled} onChange={templateId => onChange({ templateId })} />
    {template.usesHeight && <Flex vertical gap={4}>
      <label htmlFor={heightId}>{t('starterCharacterHeight')}</label>
      <Select<number | 'custom'> id={heightId} value={value.heightChoice} onChange={heightChoice => onChange({ heightChoice })} style={{ width: 130 }} disabled={disabled}
        options={[...FIXED_HEIGHTS.map(height => ({ value: height, label: `${height} px` })), { value: 'custom' as const, label: copy.customHeight }]} />
    </Flex>}
    {template.usesHeight && value.heightChoice === 'custom' && <label>{copy.customHeightLabel}{' '}
      <InputNumber aria-label={copy.customHeightLabel} min={HEIGHT_MIN} max={HEIGHT_MAX} precision={0} value={value.customHeight}
        onChange={height => onChange({ customHeight: height ?? HEIGHT_MIN })} /></label>}
    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{copy.background}
      <input type="color" aria-label={copy.background} value={hex ?? DEFAULT_BACKGROUND} onChange={event => onChange({ background: event.target.value })} />
      <Input aria-label={copy.backgroundHex} value={value.background} maxLength={7} style={{ width: 100 }} onChange={event => onChange({ background: event.target.value })} />
    </label>
    {template.kind !== 'batch' && <label>{copy.draws}{' '}
      <InputNumber aria-label={copy.draws} min={1} max={MAX_DRAWS} precision={0} value={value.drawCount}
        onChange={count => onChange({ drawCount: Math.max(1, Math.min(MAX_DRAWS, count ?? 1)) })} /></label>}
    {template.kind !== 'batch' && <Checkbox checked={value.nonHumanoid} onChange={event => onChange({ nonHumanoid: event.target.checked })}>{copy.nonHumanoid}</Checkbox>}
  </Flex>
}
