import { useState } from 'react'
import { Alert, Button, Flex, Input, Popconfirm, Select, Tag, Typography } from 'antd'
import BlobImage from '../../BlobImage'
import {
  APPEARANCE_VIEWS, BEARD_OPTIONS, CAPE_OPTIONS, HELMET_OPTIONS, MAX_DESCRIPTION, MAX_DRAWS, MAX_REFERENCE_BYTES,
  type AppearanceView, type CharacterDesign, type ReskinProject,
} from '../../../lib/reskinProject'
import { loadSheet, ProjectImageError, SHEET_TYPES } from '../../../lib/reskinProjectFrames'
import { adoptDesign, removeDesign } from '../../../lib/reskinProjectOps'
import { frameList, type AdvancedCopy } from './advancedCopy'
import { errorMessage } from './advancedErrors'

export interface DesignPanelProps {
  copy: AdvancedCopy
  project: ReskinProject
  disabled: boolean
  update: (change: (project: ReskinProject) => ReskinProject) => Promise<unknown>
  onGenerate: () => Promise<void>
}

type DesignText = Pick<CharacterDesign, 'description' | 'capeColor'>

/** Character description, costume options and references, design draws and the design candidates to adopt. */
export default function DesignPanel({ copy, project, disabled, update, onGenerate }: DesignPanelProps) {
  const [text, setText] = useState<DesignText>({ description: project.design.description, capeColor: project.design.capeColor })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const design = project.design
  const locked = disabled || busy

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try { await task(); setError('') } catch (cause) { setError(errorMessage(copy, cause)) } finally { setBusy(false) }
  }

  const saveDesign = (patch: Partial<CharacterDesign>) => update(current => ({ ...current, design: { ...current.design, ...patch } }))
  const saveText = () => saveDesign({ description: text.description.slice(0, MAX_DESCRIPTION), capeColor: text.capeColor.slice(0, 60) })

  async function chooseReference(view: AppearanceView, file: File | undefined) {
    if (!file) return
    await run(async () => {
      if (!SHEET_TYPES.includes(file.type) || file.size > MAX_REFERENCE_BYTES) throw new Error(copy.referenceInvalid)
      await loadSheet(file).catch(() => { throw new ProjectImageError('decode', file.name) })
      await saveDesign({ references: { ...design.references, [view]: file } })
    })
  }

  const removeReference = (view: AppearanceView) => run(() => saveDesign({
    references: Object.fromEntries(Object.entries(design.references).filter(([key]) => key !== view)) }))

  return <Flex vertical gap={8}>
    <Typography.Title level={5} style={{ margin: 0 }}>{copy.designTitle}</Typography.Title>
    <label>{copy.description}
      <Input.TextArea aria-label={copy.description} value={text.description} maxLength={MAX_DESCRIPTION} disabled={locked}
        placeholder={copy.descriptionPlaceholder} autoSize={{ minRows: 2, maxRows: 6 }}
        onChange={event => setText({ ...text, description: event.target.value })} onBlur={() => void run(saveText)} /></label>
    <Flex gap={12} wrap align="center">
      <OptionSelect label={copy.cape} value={design.cape} options={CAPE_OPTIONS} names={copy.capes} disabled={locked}
        onChange={cape => void run(() => saveDesign({ cape }))} />
      <label>{copy.capeColor}{' '}
        <Input aria-label={copy.capeColor} value={text.capeColor} maxLength={60} placeholder={copy.capeColorPlaceholder} style={{ width: 160 }}
          disabled={locked || design.cape === 'none'} onChange={event => setText({ ...text, capeColor: event.target.value })}
          onBlur={() => void run(saveText)} /></label>
      <OptionSelect label={copy.helmet} value={design.helmet} options={HELMET_OPTIONS} names={copy.helmets} disabled={locked}
        onChange={helmet => void run(() => saveDesign({ helmet }))} />
      <OptionSelect label={copy.beard} value={design.beard} options={BEARD_OPTIONS} names={copy.beards} disabled={locked}
        onChange={beard => void run(() => saveDesign({ beard }))} />
    </Flex>
    <Typography.Text>{copy.references}</Typography.Text>
    <Flex gap={12} wrap>
      {APPEARANCE_VIEWS.map(view => <Flex key={view} vertical gap={4} align="flex-start">
        <label>{copy.viewNames[view]}{' '}
          <input type="file" aria-label={copy.viewNames[view]} accept={SHEET_TYPES.join(',')} disabled={locked}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void chooseReference(view, file) }} /></label>
        {design.references[view] && <Flex gap={6} align="center">
          <BlobImage blob={design.references[view]!} alt={copy.viewNames[view]} style={{ maxHeight: 64, imageRendering: 'pixelated' }} />
          <Button size="small" disabled={locked} onClick={() => void removeReference(view)}>{copy.remove}</Button>
        </Flex>}
      </Flex>)}
    </Flex>
    <Flex gap={8} wrap align="center">
      <DrawsSelect copy={copy} project={project} disabled={locked} update={update} />
      <Button type="primary" disabled={locked || !project.source} onClick={() => void run(async () => { await saveText(); await onGenerate() })}>
        {copy.generateDesign}</Button>
    </Flex>
    {error && <Alert type="error" showIcon title={error} />}
    <DesignCandidates copy={copy} project={project} disabled={locked} onAdopt={id => void run(() => update(current => adoptDesign(current, id)))}
      onRemove={id => void run(() => update(current => removeDesign(current, id)))} />
  </Flex>
}

interface OptionSelectProps<T extends string> {
  label: string
  value: T
  options: readonly T[]
  names: Record<T, string>
  disabled: boolean
  onChange: (value: T) => void
}

function OptionSelect<T extends string>({ label, value, options, names, disabled, onChange }: OptionSelectProps<T>) {
  return <label>{label}{' '}
    <Select<T> aria-label={label} value={value} disabled={disabled} style={{ minWidth: 150 }} onChange={onChange}
      options={options.map(option => ({ value: option, label: names[option] }))} /></label>
}

/** Number of draws per generation, shared by the design and full-sequence steps. */
export function DrawsSelect({ copy, project, disabled, update }: Pick<DesignPanelProps, 'copy' | 'project' | 'disabled' | 'update'>) {
  return <label>{copy.draws}{' '}
    <Select<number> aria-label={copy.draws} value={project.settings.draws} disabled={disabled} style={{ width: 80 }}
      options={Array.from({ length: MAX_DRAWS }, (_, i) => ({ value: i + 1, label: String(i + 1) }))}
      onChange={draws => void update(current => ({ ...current, settings: { ...current.settings, draws } }))} /></label>
}

interface DesignCandidatesProps {
  copy: AdvancedCopy
  project: ReskinProject
  disabled: boolean
  onAdopt: (id: string) => void
  onRemove: (id: string) => void
}

function DesignCandidates({ copy, project, disabled, onAdopt, onRemove }: DesignCandidatesProps) {
  return <Flex vertical gap={6}>
    <Typography.Text strong>{copy.designCandidates}</Typography.Text>
    {!project.designs.length && <Typography.Text type="secondary">{copy.noCandidates}</Typography.Text>}
    <Flex gap={12} wrap>
      {project.designs.map((candidate, index) => {
        const adopted = candidate.id === project.adoptedDesignId
        return <Flex key={candidate.id} vertical gap={4} align="flex-start" role="group" aria-label={`${copy.designCandidates} ${index + 1}`}
          style={{ border: adopted ? '2px solid #1677ff' : '1px solid #d9d9d9', padding: 6, borderRadius: 6 }}>
          <BlobImage blob={candidate.image} alt={`${copy.designCandidates} ${index + 1}`} style={{ maxWidth: 220, maxHeight: 160, imageRendering: 'pixelated' }} />
          <Typography.Text type="secondary">{copy.keyframes(frameList(candidate.keyframes))}</Typography.Text>
          <Flex gap={6}>
            {adopted ? <Tag color="blue">{copy.adopted}</Tag>
              : <Button size="small" disabled={disabled} onClick={() => onAdopt(candidate.id)}>{copy.adoptDesign}</Button>}
            <Popconfirm title={copy.remove} okText={copy.confirm} cancelText={copy.cancel} onConfirm={() => onRemove(candidate.id)}>
              <Button size="small" danger disabled={disabled}>{copy.remove}</Button>
            </Popconfirm>
          </Flex>
        </Flex>
      })}
    </Flex>
  </Flex>
}
