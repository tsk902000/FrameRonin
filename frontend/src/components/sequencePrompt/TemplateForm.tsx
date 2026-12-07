import TemplateBodyImport from '../TemplateBodyImport'
import { MOTION_PROMPT_LIMIT } from '../../lib/sequenceModularPrompt'
import { useState } from 'react'
import { Button, Flex, Input, InputNumber, Tag, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import {
  composeTemplate, GROUP_LABELS, initialValues, invalidFields, TEMPLATE_VALUE_LIMIT, templateMode, visibleFields,
  type SequenceTemplate, type TemplateField,
} from '../../lib/sequenceTemplates'

const CUSTOM = '__custom'
type Words = Readonly<Record<Lang, string>>
const TEXT: Readonly<Record<string, Words>> = {
  branch: { en: 'Branch', zh: '动作分支', ja: '分岐' },
  custom: { en: 'Custom…', zh: '自定义…', ja: 'カスタム…' },
  customValue: { en: 'custom value', zh: '自定义内容', ja: 'カスタム値' },
  preview: { en: 'Template preview', zh: '样板预览', ja: 'テンプレートのプレビュー' },
  insert: { en: 'Insert template', zh: '填入样板', ja: 'テンプレートを挿入' },
  invalid: { en: 'Fix the highlighted fields first.', zh: '请先修正标红的字段。', ja: '赤い項目を先に直してください。' },
}

function frameWords(frames: number, lang: Lang): string {
  return { en: `${frames} frames suggested`, zh: `推荐 ${frames} 帧`, ja: `推奨 ${frames} コマ` }[lang]
}

interface FieldProps {
  field: TemplateField
  value: string
  invalid: boolean
  change: (value: string) => void
}

function FieldInput({ field, value, invalid, change }: FieldProps) {
  const { lang } = useLanguage()
  const label = field.label[lang]
  const status = invalid ? 'error' : undefined
  if (field.kind === 'count') {
    return <label>{label}{' '}
      <InputNumber<number> aria-label={label} min={field.min} max={field.max} precision={0} status={status}
        value={/^\d+$/.test(value) ? Number(value) : null} onChange={next => change(next === null ? '' : String(next))} />
    </label>
  }
  if (field.kind === 'text') {
    return <label>{label}
      <Input aria-label={label} value={value} placeholder={field.placeholder?.[lang]} maxLength={TEMPLATE_VALUE_LIMIT} status={status}
        onChange={event => change(event.target.value)} />
    </label>
  }
  const known = field.options.some(option => option.id === value)
  return <Flex gap={6} align="center" wrap="wrap">
    <label>{label}{' '}
      <select aria-label={label} value={known ? value : CUSTOM} onChange={event => change(event.target.value === CUSTOM ? '' : event.target.value)}>
        {field.options.map(option => <option key={option.id} value={option.id}>{option.label[lang]}</option>)}
        {field.custom && <option value={CUSTOM}>{TEXT.custom[lang]}</option>}
      </select>
    </label>
    {!known && field.custom && <Input aria-label={`${label}: ${TEXT.customValue[lang]}`} value={value} maxLength={TEMPLATE_VALUE_LIMIT}
      status={status} style={{ maxWidth: 280 }} onChange={event => change(event.target.value)} />}
  </Flex>
}

interface Props {
  template: SequenceTemplate
  onInsert: (block: string) => void
}

/** Fill-in form for one catalogue template; the preview is exactly the text that gets inserted. */
export default function TemplateForm({ template, onInsert }: Props) {
  const { lang } = useLanguage()
  const [values, setValues] = useState(() => initialValues(template, lang))
  const set = (id: string, value: string) => setValues(previous => ({ ...previous, [id]: value }))
  const invalid = invalidFields(template, values)
  const storageKey = 'spritebook.sequenceTemplateBody.' + template.id
  const [body, setBody] = useState(() => {
    try { return sessionStorage.getItem(storageKey) ?? '' } catch { return '' }
  })
  const preview = composeTemplate(template, values, lang, body)
  return <Flex vertical gap={8}>
    <Typography.Title level={5} style={{ margin: 0 }}>{template.id} · {template.title[lang]}</Typography.Title>
    <Flex gap={4} wrap="wrap">
      <Tag color="geekblue">{GROUP_LABELS[template.group][lang]}</Tag>
      <Tag color="gold">{frameWords(template.frames, lang)}</Tag>
      {template.tags.map(tag => <Tag key={tag.en}>{tag[lang]}</Tag>)}
    </Flex>
    <TemplateBodyImport body={body} limit={MOTION_PROMPT_LIMIT} onChange={next => {
      setBody(next)
      try {
        if (next) sessionStorage.setItem(storageKey, next)
        else sessionStorage.removeItem(storageKey)
      } catch { /* The imported body remains available in this form. */ }
    }} />
    <Typography.Text type="secondary">{body || template.body[lang]}</Typography.Text>
    {template.modes && <label>{TEXT.branch[lang]}{' '}
      <select aria-label={TEXT.branch[lang]} value={templateMode(template, values)} onChange={event => set('mode', event.target.value)}>
        {template.modes.map(mode => <option key={mode.id} value={mode.id}>{mode.label[lang]}</option>)}
      </select>
    </label>}
    {visibleFields(template, values).map(field => <FieldInput key={field.id} field={field} value={values[field.id] ?? ''}
      invalid={invalid.includes(field.id)} change={value => set(field.id, value)} />)}
    <label>{TEXT.preview[lang]}
      <Input.TextArea aria-label={TEXT.preview[lang]} readOnly autoSize={{ minRows: 3, maxRows: 12 }} value={preview} />
    </label>
    {invalid.length > 0 && <Typography.Text type="danger">{TEXT.invalid[lang]}</Typography.Text>}
    {preview.length > MOTION_PROMPT_LIMIT && <Typography.Text type="danger">{preview.length} / {MOTION_PROMPT_LIMIT}</Typography.Text>}
    <div><Button type="primary" disabled={invalid.length > 0 || preview.length > MOTION_PROMPT_LIMIT} onClick={() => onInsert(preview)}>{TEXT.insert[lang]}</Button></div>
  </Flex>
}
