import { useCallback, useId, useState } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Flex, Input, InputNumber, Select, Typography } from 'antd'
import { AgentImageImportError, useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import type { CharacterHandoff } from '../lib/characterHandoff'
import { errorText, IMAGE_TYPES } from '../lib/spriteCanvas'
import { compressReference, measureSample } from '../lib/starterImage'
import {
  DEFAULT_BACKGROUND, DESCRIPTION_LIMIT, FIXED_HEIGHTS, HEIGHT_MAX, HEIGHT_MIN, isStarterTemplateId, MAX_DRAWS, normalizeHex,
  starterPrompt, starterTemplate, validHeight, type StarterTemplateId,
} from '../lib/starterTemplates'
import { fill, STARTER_COPY } from './starter/copy'
import OutputGallery from './starter/OutputGallery'
import StarterBatchPanel from './starter/StarterBatchPanel'
import StarterRecordsPanel from './starter/StarterRecordsPanel'
import TemplatePicker from './starter/TemplatePicker'
import { useStarterDraws, type DrawContext } from './starter/useStarterDraws'

const TEMPLATE_KEY = 'frameronin.starterCharacter.template'
const MAX_KEPT_DRAWS = 20

function storedTemplate(): StarterTemplateId {
  try {
    const value = localStorage.getItem(TEMPLATE_KEY)
    return isStarterTemplateId(value) ? value : 'fixed-height'
  } catch { return 'fixed-height' }
}

function rememberTemplate(id: StarterTemplateId): void {
  try { localStorage.setItem(TEMPLATE_KEY, id) } catch { /* the choice stays in memory */ }
}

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

interface StarterCharacterProps {
  onUseCandidate?: CharacterHandoff
  onBack: () => void
}

export default function StarterCharacter({ onBack, onUseCandidate }: StarterCharacterProps) {
  const { t, lang } = useLanguage()
  const copy = STARTER_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  const heightId = useId()
  const [templateId, setTemplateId] = useState<StarterTemplateId>(storedTemplate)
  const [heightChoice, setHeightChoice] = useState<number | 'custom'>(128)
  const [customHeight, setCustomHeight] = useState(144)
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState<File>()
  const [sample, setSample] = useState<{ file: File; height: number }>()
  const [background, setBackground] = useState(DEFAULT_BACKGROUND)
  const [drawCount, setDrawCount] = useState(1)
  const [nonHumanoid, setNonHumanoid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const state = useStarterDraws(useCallback(kind => setNotice(kind === 'read' ? STARTER_COPY[lang].recordReadFailed : STARTER_COPY[lang].recordSaveFailed), [lang]))
  const template = starterTemplate(templateId)
  const height = heightChoice === 'custom' ? customHeight : heightChoice
  const hex = normalizeHex(background)

  async function chooseSample(file: File | undefined) {
    setError('')
    if (!file) { setSample(undefined); return }
    try { setSample({ file, height: await measureSample(file) }) } catch { setError(copy.invalidImage) }
  }

  async function references(): Promise<File[]> {
    if (template.id === 'custom-height') return [sample!.file, await compressReference(reference!, 500 * 1024)]
    if (!reference || template.reference === 'none') return []
    return [await compressReference(reference, template.id === 'source-height' ? 500 * 1024 : 300 * 1024)]
  }

  function validate(): string {
    if (!hex) return copy.invalidHex
    if (template.id === 'custom-height' && (!sample || !reference)) return copy.needsSample
    if (template.reference === 'required' && !reference) return copy.needsReference
    if (template.usesHeight && !validHeight(height)) return copy.customHeightLabel
    if (state.draws.length + drawCount > MAX_KEPT_DRAWS) return copy.drawLimit
    return ''
  }

  async function generate() {
    const problem = validate()
    setError(problem)
    if (problem || !hex) return
    setBusy(true)
    try {
      const files = await references()
      const context: DrawContext = { templateId, height, sampleHeight: sample?.height, description: description.trim() }
      const prompt = starterPrompt({ template, description, nonHumanoid, background: hex.toUpperCase(), height, hasReference: files.length > 0, sampleHeight: sample?.height })
      const use = async (file: File) => {
        try { await state.addDraw(file, context) } catch (cause) { throw new AgentImageImportError(fill(copy.failed, { reason: errorText(cause) })) }
      }
      const referenceImages = files.length ? files : undefined
      if (drawCount > 1) openGenerator({ title: t('starterCharacterTitle'), initialPrompt: prompt, referenceImages, batch: { count: drawCount, onImage: use } })
      else openGenerator({ title: t('starterCharacterTitle'), initialPrompt: prompt, referenceImages, onUseImage: use })
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }

  const referenceLabel = template.id === 'source-height' ? copy.source : template.id === 'custom-height' ? copy.portrait : copy.reference
  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>{t('backToHome')}</Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('starterCharacterTitle')}</Typography.Title>
      <Typography.Paragraph type="secondary">{copy.intro}</Typography.Paragraph>
      <Flex align="end" gap={12} wrap="wrap">
        <TemplatePicker lang={lang} copy={copy} value={templateId} disabled={busy}
          onChange={id => { setTemplateId(id); rememberTemplate(id); setError('') }} />
        {template.usesHeight && <Flex vertical gap={4}>
          <label htmlFor={heightId}>{t('starterCharacterHeight')}</label>
          <Select id={heightId} value={heightChoice} onChange={setHeightChoice} style={{ width: 130 }} disabled={busy}
            options={[...FIXED_HEIGHTS.map(value => ({ value, label: `${value} px` })), { value: 'custom' as const, label: copy.customHeight }]} />
        </Flex>}
        {template.usesHeight && heightChoice === 'custom' && <label>{copy.customHeightLabel}{' '}
          <InputNumber aria-label={copy.customHeightLabel} min={HEIGHT_MIN} max={HEIGHT_MAX} precision={0} value={customHeight}
            onChange={value => setCustomHeight(value ?? HEIGHT_MIN)} /></label>}
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{copy.background}
          <input type="color" aria-label={copy.background} value={hex ?? DEFAULT_BACKGROUND} onChange={event => setBackground(event.target.value)} />
          <Input aria-label={copy.backgroundHex} value={background} maxLength={7} style={{ width: 100 }} onChange={event => setBackground(event.target.value)} />
        </label>
        {template.kind !== 'batch' && <label>{copy.draws}{' '}
          <InputNumber aria-label={copy.draws} min={1} max={MAX_DRAWS} precision={0} value={drawCount}
            onChange={value => setDrawCount(Math.max(1, Math.min(MAX_DRAWS, value ?? 1)))} /></label>}
        {template.kind !== 'batch' && <Checkbox checked={nonHumanoid} onChange={event => setNonHumanoid(event.target.checked)}>{copy.nonHumanoid}</Checkbox>}
      </Flex>
      {template.kind === 'batch' ? <StarterBatchPanel copy={copy} background={hex} /> : <Flex vertical gap={10} style={{ marginTop: 12, maxWidth: 640 }}>
        {template.id !== 'source-height' && template.id !== 'custom-height' && <label>{copy.description}
          <Input.TextArea aria-label={copy.description} rows={2} maxLength={DESCRIPTION_LIMIT} showCount value={description}
            placeholder={copy.descriptionPlaceholder} onChange={event => setDescription(event.target.value)} /></label>}
        {template.id === 'custom-height' && <>
          <ImageField label={copy.sample} file={sample?.file} disabled={busy} removeLabel={copy.remove} onChange={file => void chooseSample(file)} />
          <Typography.Text type="secondary">{sample ? fill(copy.sampleHeight, { height: sample.height }) : copy.sampleHint}</Typography.Text>
        </>}
        {template.reference !== 'none' && <ImageField label={referenceLabel} file={reference} disabled={busy} removeLabel={copy.remove} onChange={setReference} />}
        {template.reference !== 'none' && <Typography.Text type="secondary">{copy.referenceHint}</Typography.Text>}
        <Flex gap={8} wrap="wrap">
          <Button type="primary" disabled={busy} onClick={() => void generate()}>{t('agentImageGenerate')}</Button>
          {state.draws.length > 0 && <Button onClick={state.clear}>{copy.newGroup}</Button>}
        </Flex>
        {error && <Alert type="error" showIcon title={error} />}
      </Flex>}
      {notice && <Alert type="warning" showIcon title={notice} style={{ marginTop: 12 }} closable={{ onClose: () => setNotice('') }} />}
      <OutputGallery state={state} onUseCandidate={onUseCandidate} />
      <StarterRecordsPanel lang={lang} copy={copy} records={state.records} onView={state.restore} onDelete={record => void state.removeRecord(record)} />
    </Card>
  )
}
