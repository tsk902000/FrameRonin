import { useId, type ReactNode } from 'react'
import { Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { presetText } from '../../i18n/freeImagePresets'
import type { AspectRatio } from '../../lib/freeImageCanvas'

/** What a preset composer writes back into the canvas form. */
export interface PresetApply {
  prompt: string
  aspect?: AspectRatio
  transparent?: boolean
  /** Art direction matching the composed style (e.g. pixel art or cel shading). */
  artStyle?: string
}

export interface ComposerPanelProps {
  disabled: boolean
  onApply: (apply: PresetApply) => void
}

interface ComposerShellProps {
  title: string
  prompt: string
  problem: string | null
  disabled: boolean
  onFill: () => void
  children: ReactNode
}

/** Frame shared by every preset composer: options, the composed prompt preview and the fill button. */
export function ComposerShell({ title, prompt, problem, disabled, onFill, children }: ComposerShellProps) {
  const { lang } = useLanguage()
  return <section aria-label={title} style={{ border: '1px solid rgba(128,128,128,.35)', borderRadius: 8, padding: 12 }}>
    <Typography.Title level={5} style={{ marginTop: 0 }}>{title}</Typography.Title>
    <Flex vertical gap={10}>
      {children}
      <Typography.Text>{presetText(lang, 'composed')}</Typography.Text>
      <Input.TextArea readOnly aria-label={presetText(lang, 'composed')} value={problem ? '' : prompt} autoSize={{ minRows: 3, maxRows: 10 }} />
      {problem && <Typography.Text type="warning">{problem}</Typography.Text>}
      <Typography.Text type="secondary">{presetText(lang, 'keepAvoid')}</Typography.Text>
      <div><Button type="primary" disabled={disabled || !!problem} onClick={onFill}>{presetText(lang, 'fill')}</Button></div>
    </Flex>
  </section>
}

interface SuggestInputProps {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  maxLength?: number
}

/** A free-text field with suggestions: pick a recommended value or type your own. */
export function SuggestInput({ label, value, options, onChange, maxLength = 200 }: SuggestInputProps) {
  const { lang } = useLanguage()
  const listId = useId()
  return <label style={{ display: 'block' }}>{label}
    <Input list={listId} value={value} maxLength={maxLength} placeholder={presetText(lang, 'pickOrType')}
      onChange={event => onChange(event.target.value)} />
    <datalist id={listId}>{[...new Set(options)].map(option => <option key={option} value={option} />)}</datalist>
  </label>
}

interface OptionSelectProps {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
  disabled?: boolean
}

export function OptionSelect({ label, value, options, onChange, disabled }: OptionSelectProps) {
  return <label>{label}{' '}
    <select value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>
}
