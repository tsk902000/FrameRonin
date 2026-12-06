import { useId, useState, type ReactNode } from 'react'
import { Button, Checkbox, Flex, Input, Radio, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { ASPECT_RATIOS, type ApiTemplate, templatePublisherSamples } from '../lib/templateCatalog'
import {
  BACKGROUNDS, LAYOUT_SOURCES, MAX_DESCRIPTION_LENGTH, MAX_TEMPLATE_COUNT, RENDER_STYLES, RESOLUTIONS,
  type LayoutSource, type TemplateSettings,
} from '../lib/templateSettings'
import { templateText, type TemplateText } from './templateUiText'
import { PublisherAssetPicker } from './PublisherAssets'

const ROLE_MAX_BYTES = 16 * 1024 * 1024
const ROLE_MAX_PIXELS = 16 * 1024 * 1024
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp'

interface TemplateSettingsPanelProps {
  template: ApiTemplate
  settings: TemplateSettings
  onChange: (next: TemplateSettings) => void
  disabled: boolean
  role?: File
  layoutFile?: File
  onLayoutSource: (value: LayoutSource) => void
  onRole: (file: File | undefined) => void
  onOpenDesigner: () => void
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <Flex vertical gap={4} style={{ minWidth: 0 }}>
      <Typography.Text type="secondary"><label htmlFor={id}>{label}</label></Typography.Text>
      {children(id)}
    </Flex>
  )
}

function RoleImageInput({ text, role, onRole, disabled }: { text: TemplateText; role?: File; onRole: (file: File | undefined) => void; disabled: boolean }) {
  const [error, setError] = useState('')
  async function accept(file: File | undefined) {
    if (!file) return
    try {
      if (file.size > ROLE_MAX_BYTES) throw new Error('size')
      const image = await decodeBoundedRaster(file, ROLE_MAX_BYTES, ROLE_MAX_PIXELS)
      image.close()
      setError('')
      onRole(file)
    } catch {
      setError(text.roleInvalid)
    }
  }
  return (
    <Flex gap={8} wrap align="center">
      <label>{text.roleImage} <input type="file" accept={IMAGE_TYPES} disabled={disabled} onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        void accept(file)
      }} /></label>
      <PublisherAssetPicker kinds={['character', 'npc']} disabled={disabled} onChoose={accept} />
      {role && <Button size="small" disabled={disabled} onClick={() => onRole(undefined)}>{text.roleRemove}: {role.name}</Button>}
      {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
    </Flex>
  )
}

function CompositionFields({ settings, update, disabled, text, promptOnly }: {
  settings: TemplateSettings; update: (patch: Partial<TemplateSettings>) => void; disabled: boolean; text: TemplateText; promptOnly: boolean
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
      <Field label={text.aspect}>{id => <select id={id} value={settings.aspectRatio} disabled={disabled}
        onChange={e => update({ aspectRatio: e.target.value as TemplateSettings['aspectRatio'] })}>
        {ASPECT_RATIOS.map(ratio => <option key={ratio} value={ratio}>{ratio}</option>)}</select>}</Field>
      <Field label={text.resolution}>{id => <select id={id} value={settings.resolution} disabled={disabled}
        onChange={e => update({ resolution: e.target.value as TemplateSettings['resolution'] })}>
        {RESOLUTIONS.map(value => <option key={value} value={value}>{value}</option>)}</select>}</Field>
      <Field label={text.count}>{id => <input id={id} type="number" min={1} max={MAX_TEMPLATE_COUNT} value={settings.count} disabled={disabled}
        onChange={e => update({ count: Math.min(MAX_TEMPLATE_COUNT, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />}</Field>
      {!promptOnly && <Field label={text.background}>{id => <select id={id} value={settings.background} disabled={disabled}
        onChange={e => update({ background: e.target.value as TemplateSettings['background'] })}>
        {BACKGROUNDS.map(bg => <option key={bg.value} value={bg.value}>{text[`bg_${bg.value}`]} {bg.hex}</option>)}</select>}</Field>}
    </div>
  )
}

function LayoutSourceField({ template, settings, layoutFile, onLayoutSource, disabled, text }: {
  template: ApiTemplate; settings: TemplateSettings; layoutFile?: File; onLayoutSource: (value: LayoutSource) => void; disabled: boolean; text: TemplateText
}) {
  const hasSamples = templatePublisherSamples(template, settings.variant).length > 0
  const sources = LAYOUT_SOURCES.filter(source => source === 'none' || (source === 'publisher' ? hasSamples : Boolean(template.guide)))
  return (
    <Field label={text.layoutSource}>{id => <select id={id} value={layoutFile ? 'imported' : settings.layoutSource} disabled={disabled}
      onChange={e => onLayoutSource(e.target.value as LayoutSource)}>
      {layoutFile && <option value="imported" disabled>{layoutFile.name}</option>}
      {sources.map(source => <option key={source} value={source}>{text[`layout_${source}`]}</option>)}</select>}</Field>
  )
}

export default function TemplateSettingsPanel({ template, settings, onChange, disabled, role, onRole, layoutFile, onLayoutSource, onOpenDesigner }: TemplateSettingsPanelProps) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const update = (patch: Partial<TemplateSettings>) => onChange({ ...settings, ...patch })
  const promptOnly = Boolean(template.promptOnly)
  const variants = template.variants
  return (
    <Flex vertical gap={10} data-template-settings={template.id}>
      <Field label={promptOnly ? text.sceneDescription : text.description}>{id => <Input.TextArea id={id} rows={2}
        maxLength={MAX_DESCRIPTION_LENGTH} value={settings.description} disabled={disabled}
        placeholder={template.promptOnly?.placeholder[lang] ?? text.descriptionPlaceholder}
        onChange={e => update({ description: e.target.value })} />}</Field>
      {!promptOnly && <Flex gap={8} wrap align="center">
        <Button size="small" disabled={disabled} onClick={onOpenDesigner}>{text.designer}</Button>
        <Checkbox checked={settings.randomEachDraw} disabled={disabled} onChange={e => update({ randomEachDraw: e.target.checked })}>{text.randomEachDraw}</Checkbox>
      </Flex>}
      {settings.randomEachDraw && !promptOnly && <Typography.Text type="secondary">{text.randomEachHint}</Typography.Text>}
      {variants && <Field label={variants.label[lang]}>{id => <select id={id} value={settings.variant} disabled={disabled}
        onChange={e => update({ variant: e.target.value })}>
        {variants.options.map(option => <option key={option.id} value={option.id}>{option.label[lang]}</option>)}</select>}</Field>}
      <CompositionFields settings={settings} update={update} disabled={disabled} text={text} promptOnly={promptOnly} />
      <Flex vertical gap={4}>
        <Typography.Text type="secondary">{text.style}</Typography.Text>
        <Radio.Group value={settings.style} disabled={disabled} onChange={e => update({ style: e.target.value })}
          options={RENDER_STYLES.map(style => ({ value: style, label: text[`style_${style}`] }))} />
      </Flex>
      {!promptOnly && (template.handheld
        ? <Typography.Text type="secondary">{text.heldFixed}</Typography.Text>
        : template.kind !== 'portrait' && template.kind !== 'illustration' &&
          <Checkbox checked={settings.hasItems} disabled={disabled} onChange={e => update({ hasItems: e.target.checked })}>{text.hasItems}</Checkbox>)}
      {!promptOnly && <LayoutSourceField template={template} settings={settings} layoutFile={layoutFile} onLayoutSource={onLayoutSource} disabled={disabled} text={text} />}
      {!promptOnly && !template.noRoleImage && <RoleImageInput text={text} role={role} onRole={onRole} disabled={disabled} />}
      {template.workflow && <Checkbox checked={settings.autoProcess} disabled={disabled} onChange={e => update({ autoProcess: e.target.checked })}>{text.autoProcess}</Checkbox>}
    </Flex>
  )
}
