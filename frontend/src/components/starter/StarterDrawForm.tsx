import { Alert, Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { IMAGE_TYPES } from '../../lib/spriteCanvas'
import { DESCRIPTION_LIMIT, type StarterTemplate } from '../../lib/starterTemplates'
import { fill, type StarterCopy } from './copy'
import type { StarterFormState } from './useStarterForm'

interface ImageFieldProps {
  label: string
  file?: File
  disabled: boolean
  removeLabel: string
  onChange: (file: File | undefined) => void
}

function ImageField({ label, file, disabled, removeLabel, onChange }: ImageFieldProps) {
  return <Flex vertical gap={4} align="start">
    <label>{label} <input type="file" aria-label={label} accept={IMAGE_TYPES.join(',')} disabled={disabled}
      onChange={event => { const next = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (next) onChange(next) }} /></label>
    {file && <Flex gap={6} align="center"><Typography.Text>{file.name}</Typography.Text>
      <Button size="small" type="text" disabled={disabled} onClick={() => onChange(undefined)}>{removeLabel}</Button></Flex>}
  </Flex>
}

interface StarterDrawFormProps {
  copy: StarterCopy
  template: StarterTemplate
  form: StarterFormState
  hasDraws: boolean
  onGenerate: () => void
  onNewGroup: () => void
}

/** Description, size sample and reference image for a single-character or sheet template, with the generate button. */
export default function StarterDrawForm({ copy, template, form, hasDraws, onGenerate, onNewGroup }: StarterDrawFormProps) {
  const { t } = useLanguage()
  const { inputs, busy } = form
  const referenceLabel = template.id === 'source-height' ? copy.source : template.id === 'custom-height' ? copy.portrait : copy.reference
  return <Flex vertical gap={12} style={{ marginTop: 14, width: '100%', maxWidth: 960 }}>
    {template.id !== 'source-height' && template.id !== 'custom-height' && <label style={{ display: 'block', width: '100%' }}>{copy.description}
      <Input.TextArea aria-label={copy.description} rows={3} maxLength={DESCRIPTION_LIMIT} showCount value={inputs.description}
        placeholder={copy.descriptionPlaceholder} onChange={event => form.setDescription(event.target.value)} style={{ marginTop: 4 }} /></label>}
    {template.id === 'custom-height' && <>
      <ImageField label={copy.sample} file={inputs.sample?.file} disabled={busy} removeLabel={copy.remove} onChange={file => void form.chooseSample(file)} />
      <Typography.Text type="secondary">{inputs.sample ? fill(copy.sampleHeight, { height: inputs.sample.height }) : copy.sampleHint}</Typography.Text>
    </>}
    {template.reference !== 'none' && <ImageField label={referenceLabel} file={inputs.reference} disabled={busy} removeLabel={copy.remove} onChange={form.setReference} />}
    {template.reference !== 'none' && <Typography.Text type="secondary">{copy.referenceHint}</Typography.Text>}
    <Flex gap={8} wrap="wrap">
      <Button type="primary" disabled={busy} onClick={onGenerate}>{t('agentImageGenerate')}</Button>
      {hasDraws && <Button onClick={onNewGroup}>{copy.newGroup}</Button>}
    </Flex>
    {form.error && <Alert type="error" showIcon title={form.error} />}
  </Flex>
}
