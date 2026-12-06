import { useState } from 'react'
import { AutoComplete, Button, Checkbox, Flex, Input, Modal, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { Lang } from '../i18n/locales'
import {
  CHARACTER_FIELDS, FIELD_GROUPS, GROUP_LABELS, describeDesign, fieldOptions, optionText, randomizeDesign,
  type CharacterDesign, type CharacterField, type FieldGroup,
} from '../lib/randomCharacter'
import { templateText, type TemplateText } from './templateUiText'

export type DescriptionMode = 'append' | 'replace'

interface RandomCharacterDialogProps {
  open: boolean
  design: CharacterDesign
  onDesignChange: (design: CharacterDesign) => void
  onApply: (text: string, mode: DescriptionMode) => void
  onClose: () => void
  autoFill: boolean
  onAutoFillChange: (value: boolean) => void
}

function toggle(list: readonly string[], key: string, on: boolean): string[] {
  return on ? [...new Set([...list, key])] : list.filter(item => item !== key)
}

interface FieldRowProps {
  field: CharacterField
  design: CharacterDesign
  lang: Lang
  text: TemplateText
  change: (design: CharacterDesign) => void
}

function FieldRow({ field, design, lang, text, change }: FieldRowProps) {
  const label = field.label[lang]
  const options = fieldOptions(field, design.regular).map(option => ({ value: optionText(option, lang) }))
  const included = design.included.includes(field.key)
  const locked = design.locked.includes(field.key)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '28px 96px minmax(120px, 1fr) auto auto', gap: 6, alignItems: 'center' }}>
      <Checkbox aria-label={`${text.include} ${label}`} checked={included}
        onChange={e => change({ ...design, included: toggle(design.included, field.key, e.target.checked) })} />
      <Typography.Text>{label}</Typography.Text>
      <AutoComplete aria-label={label} value={design.values[field.key] ?? ''} options={options} allowClear
        filterOption={(input, option) => String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())}
        onChange={value => change({ ...design, values: { ...design.values, [field.key]: String(value ?? '').slice(0, 80) } })} />
      <Checkbox aria-label={`${text.lock} ${label}`} checked={locked}
        onChange={e => change({ ...design, locked: toggle(design.locked, field.key, e.target.checked) })}>{text.lock}</Checkbox>
      <Button size="small" aria-label={`${text.randomField} ${label}`} disabled={locked}
        onClick={() => change(randomizeDesign(design, lang, [field.key]))}>{text.randomField}</Button>
    </div>
  )
}

/** A field matches the search by its label (any language) or by one of its current options. */
function fieldMatches(field: CharacterField, regular: boolean, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const labels = Object.values(field.label)
  const options = fieldOptions(field, regular).flatMap(option => [option.zh, option.en, option.ja])
  return [...labels, ...options].some(value => value.toLowerCase().includes(needle))
}

function GroupSection({ group, design, lang, text, change, query }: Omit<FieldRowProps, 'field'> & { group: FieldGroup; query: string }) {
  const fields = CHARACTER_FIELDS.filter(field => field.group === group && fieldMatches(field, design.regular, query))
  if (!fields.length) return null
  return (
    <section aria-label={GROUP_LABELS[group][lang]}>
      <Flex justify="space-between" align="center" style={{ margin: '8px 0 4px' }}>
        <Typography.Text strong>{GROUP_LABELS[group][lang]}</Typography.Text>
        <Button size="small" onClick={() => change(randomizeDesign(design, lang, fields.map(field => field.key)))}>{text.randomGroup}</Button>
      </Flex>
      <Flex vertical gap={4}>
        {fields.map(field => <FieldRow key={field.key} field={field} design={design} lang={lang} text={text} change={change} />)}
      </Flex>
    </section>
  )
}

export default function RandomCharacterDialog({ open, design, onDesignChange, onApply, onClose, autoFill, onAutoFillChange }: RandomCharacterDialogProps) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const [query, setQuery] = useState('')
  const preview = describeDesign(design, lang)
  const anyMatch = CHARACTER_FIELDS.some(field => fieldMatches(field, design.regular, query))
  const change = (next: CharacterDesign) => {
    onDesignChange(next)
    if (autoFill) onApply(describeDesign(next, lang), 'replace')
  }
  const clearUnlocked = () => change({
    ...design,
    values: Object.fromEntries(Object.entries(design.values).filter(([key]) => design.locked.includes(key))),
  })
  return (
    <Modal open={open} title={text.designer} onCancel={onClose} zIndex={2300} width={760} footer={null}>
      <Flex gap={12} wrap align="center">
        <Checkbox checked={design.regular} onChange={e => change({ ...design, regular: e.target.checked })}>{text.regular}</Checkbox>
        <Checkbox checked={autoFill} onChange={e => onAutoFillChange(e.target.checked)}>{text.autoFill}</Checkbox>
        <Button type="primary" onClick={() => change(randomizeDesign(design, lang, CHARACTER_FIELDS.map(field => field.key)))}>{text.randomAll}</Button>
        <Button onClick={clearUnlocked}>{text.clearFields}</Button>
      </Flex>
      <Input.Search allowClear aria-label={text.searchFields} placeholder={text.searchFields} value={query}
        onChange={event => setQuery(event.target.value)} style={{ marginTop: 8 }} />
      <div style={{ maxHeight: '52vh', overflowY: 'auto', marginTop: 8, paddingRight: 4 }}>
        {FIELD_GROUPS.map(group => <GroupSection key={group} group={group} design={design} lang={lang} text={text} change={change} query={query} />)}
        {!anyMatch && <Typography.Text type="secondary">{text.searchEmpty}</Typography.Text>}
      </div>
      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>{text.preview}</Typography.Text>
      <Typography.Paragraph aria-label={text.preview} style={{ whiteSpace: 'pre-wrap' }}>{preview}</Typography.Paragraph>
      <Flex gap={8} justify="end">
        <Button disabled={!preview} onClick={() => onApply(preview, 'append')}>{text.append}</Button>
        <Button type="primary" disabled={!preview} onClick={() => { onApply(preview, 'replace'); onClose() }}>{text.replace}</Button>
      </Flex>
    </Modal>
  )
}
