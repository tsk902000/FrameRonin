import { useState } from 'react'
import { Button, Checkbox, Empty, Flex, Input, InputNumber, Segmented, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CATEGORIES, MAX_FRAMES, MAX_PLUS_ONE_COVERED, MIN_FRAMES, searchCatalog, type ActionCategory, type CatalogAction } from '../lib/customActions/catalog'
import { CUSTOM_COPY, fill, type CustomCopy } from '../lib/customActions/copy'
import { MAX_SELECTED, totalFrames } from '../lib/customActions/jobs'
import { setActionFrames, toggleAction, type SelectedAction } from '../lib/customActions/selection'
import CustomActionPreview from './CustomActionPreview'

interface Props {
  choices: SelectedAction[]
  onChange: (choices: SelectedAction[]) => void
  maxPlusOne: boolean
  onMaxPlusOne: (value: boolean) => void
}

interface TileProps {
  action: CatalogAction
  choice?: SelectedAction
  covered: boolean
  copy: CustomCopy
  name: string
  onToggle: () => void
  onFrames: (frames: number) => void
}

function ActionTile({ action, choice, covered, copy, name, onToggle, onFrames }: TileProps) {
  const frames = choice?.frames ?? action.frames
  const meta = `${action.id} · ${copy[action.facing]} · ${frames} · ${action.loop ? copy.loop : copy.once}`
  return <div className={`ca-tile${choice ? ' is-selected' : ''}${covered ? ' is-disabled' : ''}`} data-action-id={action.id}>
    <button type="button" className="ca-toggle" aria-pressed={!!choice} aria-label={name} disabled={covered} title={action.prompt} onClick={onToggle}>
      <CustomActionPreview action={action} frames={frames} label={name} />
      <span className="ca-name">{name}</span>
      <span className="ca-meta">{covered ? copy.inMax : meta}</span>
    </button>
    {choice && !covered && <label className="ca-frames">{copy.frames}
      <InputNumber size="small" min={MIN_FRAMES} max={MAX_FRAMES} precision={0} value={choice.frames} style={{ width: 64 }}
        aria-label={fill(copy.framesOf, { name })} onChange={value => { if (value !== null) onFrames(value) }} />
    </label>}
  </div>
}

export default function CustomActionsCatalog({ choices, onChange, maxPlusOne, onMaxPlusOne }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<ActionCategory | 'all'>('all')
  const visible = searchCatalog(query, category)
  const effective = choices.filter(choice => !maxPlusOne || !MAX_PLUS_ONE_COVERED.has(choice.id))

  function toggle(id: string) {
    const adding = !choices.some(choice => choice.id === id)
    if (adding && choices.length >= MAX_SELECTED) {
      void message.warning(fill(copy.limit, { n: MAX_SELECTED }))
      return
    }
    onChange(toggleAction(choices, id))
  }

  return <section aria-labelledby="ca-selection">
    <Typography.Title level={4} id="ca-selection">{copy.selection}</Typography.Title>
    <Flex gap={12} wrap align="center">
      <Input.Search allowClear aria-label={copy.search} placeholder={copy.search} value={query} onChange={event => setQuery(event.target.value)} style={{ maxWidth: 260 }} />
      <Segmented<ActionCategory | 'all'> value={category} onChange={setCategory}
        options={[{ value: 'all', label: copy.all }, ...CATEGORIES.map(value => ({ value, label: copy[value] }))]} />
    </Flex>
    <Flex gap={12} wrap align="center" style={{ marginTop: 12 }}>
      <Checkbox checked={maxPlusOne} onChange={event => onMaxPlusOne(event.target.checked)}>{copy.maxPlusOne}</Checkbox>
      <Typography.Text strong role="status">{fill(copy.selected, { n: effective.length, frames: totalFrames(effective) })}</Typography.Text>
      <Button type="link" size="small" disabled={!choices.length} onClick={() => onChange([])}>{copy.clear}</Button>
    </Flex>
    <div className="ca-grid">
      {visible.map(action => <ActionTile key={action.id} action={action} copy={copy} name={action.names[lang]}
        choice={choices.find(choice => choice.id === action.id)} covered={maxPlusOne && MAX_PLUS_ONE_COVERED.has(action.id)}
        onToggle={() => toggle(action.id)} onFrames={frames => onChange(setActionFrames(choices, action.id, frames))} />)}
    </div>
    {!visible.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.empty} />}
    <Typography.Paragraph type="secondary">{copy.previewNote}</Typography.Paragraph>
  </section>
}
