import { Button, Flex, Popover, Select, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import { STARTER_TEMPLATES, starterTemplate, type SheetSlot, type StarterTemplateId } from '../../lib/starterTemplates'
import { TEMPLATE_TEXT, type StarterCopy } from './copy'

const SCALE = 0.5

/** Simple head-and-body silhouettes drawn to scale, labelled with their logical height or head count. */
function SilhouetteStrip({ slots, label }: { slots: readonly SheetSlot[]; label: string }) {
  const tallest = Math.max(...slots.map(slot => slot.height)) * SCALE
  const widths = slots.map(slot => Math.max(8, slot.height * SCALE * 0.38))
  const lefts = widths.map((_, index) => 4 + widths.slice(0, index).reduce((sum, width) => sum + width + 10, 0))
  const total = lefts.length ? lefts[lefts.length - 1] + widths[widths.length - 1] + 4 : 8
  const figures = slots.map((slot, index) => {
    const height = slot.height * SCALE
    const head = height / (slot.heads ?? 3.5)
    const width = widths[index]
    const left = lefts[index]
    const top = tallest - height + 4
    return <g key={index}>
      <circle cx={left + width / 2} cy={top + head / 2} r={head / 2} />
      <rect x={left} y={top + head} width={width} height={height - head} rx={Math.min(6, width / 3)} />
      <text x={left + width / 2} y={tallest + 18} textAnchor="middle" fontSize={10} fill="currentColor">{slot.heads ?? slot.height}</text>
    </g>
  })
  return <svg role="img" aria-label={label} width={total} height={tallest + 24} style={{ display: 'block', fill: '#9a8b78', maxWidth: '100%' }}>{figures}</svg>
}

interface TemplatePickerProps {
  lang: Lang
  copy: StarterCopy
  value: StarterTemplateId
  disabled: boolean
  onChange: (id: StarterTemplateId) => void
}

export default function TemplatePicker({ lang, copy, value, disabled, onChange }: TemplatePickerProps) {
  const text = TEMPLATE_TEXT[lang]
  const template = starterTemplate(value)
  const preview = <Flex vertical gap={6} style={{ maxWidth: 420 }}>
    <Typography.Text>{text[value].note}</Typography.Text>
    {template.slots && <>
      <SilhouetteStrip slots={template.slots} label={`${text[value].label} · ${copy.silhouettes}`} />
      <Typography.Text type="secondary">{copy.sizeNote}</Typography.Text>
    </>}
  </Flex>
  return <Flex vertical gap={4}>
    <span>{copy.template}</span>
    <Flex gap={6} align="center">
      <Select<StarterTemplateId> aria-label={copy.template} value={value} disabled={disabled} onChange={onChange}
        style={{ minWidth: 240 }} popupMatchSelectWidth={false}
        options={STARTER_TEMPLATES.map(entry => ({ value: entry.id, label: text[entry.id].label }))} />
      <Popover content={preview} title={copy.silhouettes} trigger={['hover', 'click']}>
        <Button aria-label={copy.silhouettes}>?</Button>
      </Popover>
    </Flex>
  </Flex>
}
