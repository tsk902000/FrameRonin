import { useRef, useState, type DragEvent } from 'react'
import { Button, Input, Select } from 'antd'
import { CloudUploadOutlined, DeleteOutlined, LockOutlined } from '@ant-design/icons'
import type { UiIconCopy, UiIconPreset } from '../i18n/uiIconStudio'
import {
  DESCRIPTION_LIMIT, REFERENCE_TYPES, UI_ICON_ASPECT_RATIOS, UI_ICON_QUALITIES,
  type UiIconAspectRatio, type UiIconDraft, type UiIconMode, type UiIconQuality,
} from '../lib/uiIconStudio'

export type UiIconDraftUpdate = Partial<Pick<UiIconDraft, 'prompt' | 'aspectRatio' | 'quality'>>

interface UiIconEditorProps {
  mode: UiIconMode
  draft: UiIconDraft
  copy: UiIconCopy
  presets: readonly UiIconPreset[]
  disabled: boolean
  reading: boolean
  onReference: (file: File) => void
  onRemoveReference: () => void
  onChange: (update: UiIconDraftUpdate) => void
}

function Step({ index, title, note }: { index: string; title: string; note?: string }) {
  return <div className="ui-icon-step"><span>{index}</span><h3>{title}</h3>{note && <small>{note}</small>}</div>
}

function ReferenceDrop({ draft, copy, disabled, reading, onReference, onRemoveReference }: Omit<UiIconEditorProps, 'mode' | 'presets' | 'onChange'>) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const reference = draft.reference
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file && !disabled) onReference(file)
  }
  return <div className={`ui-icon-drop${dragging ? ' is-dragging' : ''}`} onDrop={drop}
    onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true) }} onDragLeave={() => setDragging(false)}>
    <input ref={input} type="file" hidden accept={REFERENCE_TYPES.join(',')} disabled={disabled} aria-label={copy.uploadLabel}
      onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) onReference(file)
      }} />
    <button type="button" className="ui-icon-drop-target" disabled={disabled} onClick={() => input.current?.click()}
      aria-label={reference ? copy.replaceLabel : copy.uploadLabel}>
      {reference ? <img src={reference.url} alt={copy.referenceAlt} /> : <>
        <CloudUploadOutlined aria-hidden="true" style={{ fontSize: 28 }} />
        <strong>{reading ? copy.reading : copy.uploadPrompt}</strong>
        <small>{copy.uploadLimits}</small>
      </>}
    </button>
    {reference && <div className="ui-icon-ref-info">
      <span title={reference.file.name}>{reference.file.name}<small>{reference.width} × {reference.height}</small></span>
      <Button size="small" type="text" icon={<DeleteOutlined />} disabled={disabled} aria-label={copy.removeLabel}
        onClick={onRemoveReference} />
    </div>}
  </div>
}

export default function UiIconEditor(props: UiIconEditorProps) {
  const { mode, draft, copy, presets, disabled, onChange } = props
  const extract = mode === 'extract'
  const promptLabel = extract ? copy.promptExtract : copy.promptIcon
  return <section className="ui-icon-panel" aria-label={copy.settings}>
    <Step index="01" title={extract ? copy.uploadExtract : copy.uploadIcon} note={extract ? copy.required : copy.optional} />
    <ReferenceDrop {...props} />
    <Step index="02" title={extract ? copy.describeExtract : copy.describeIcon} />
    <div className="ui-icon-chips" role="group" aria-label={copy.presets}>
      {presets.map(([label, text]) => <button key={label} type="button" className="ui-icon-chip" disabled={disabled}
        onClick={() => onChange({ prompt: text })}>{label}</button>)}
    </div>
    <Input.TextArea aria-label={promptLabel} rows={5} value={draft.prompt} disabled={disabled} maxLength={DESCRIPTION_LIMIT}
      placeholder={extract ? copy.placeholderExtract : copy.placeholderIcon}
      onChange={event => onChange({ prompt: event.target.value })} />
    <span className="ui-icon-count" aria-live="polite">{draft.prompt.length} / {DESCRIPTION_LIMIT}</span>
    <p className="ui-icon-hint">{extract ? copy.hintExtract : copy.hintIcon}</p>
    <Step index="03" title={copy.aspect + ' · ' + copy.quality} />
    <div className="ui-icon-options">
      <label>{copy.aspect}
        <Select<UiIconAspectRatio> aria-label={copy.aspect} value={draft.aspectRatio} disabled={disabled} virtual={false}
          onChange={aspectRatio => onChange({ aspectRatio })}
          options={UI_ICON_ASPECT_RATIOS.map(value => ({ value, label: value === 'auto' ? copy.auto : value }))} />
      </label>
      <label>{copy.quality}
        <Select<UiIconQuality> aria-label={copy.quality} value={draft.quality} disabled={disabled}
          onChange={quality => onChange({ quality })}
          options={UI_ICON_QUALITIES.map(value => ({ value, label: copy.qualities[value] }))} />
      </label>
    </div>
    <p className="ui-icon-hint">{copy.optionsHint}</p>
    <div className="ui-icon-locked">
      <label><input type="checkbox" checked disabled readOnly /> {copy.transparent}</label>
      <span><LockOutlined aria-hidden="true" /> {copy.locked}</span>
    </div>
  </section>
}
