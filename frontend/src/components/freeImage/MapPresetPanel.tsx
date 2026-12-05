import { useState } from 'react'
import { Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { presetText, type PresetTextKey } from '../../i18n/freeImagePresets'
import { composeMapPrompt, effectiveMapView, mapContentTemplates, mapStateFromPreset, type FreeMapView, type MapComposerState } from '../../lib/freeImagePresets'
import { findMapStyle, mapStylePresets } from '../../lib/mapStylePresets'
import { ComposerShell, OptionSelect, SuggestInput, type ComposerPanelProps } from './composerParts'

type LookField = 'medium' | 'style' | 'atmosphere' | 'setting'
const lookFields: readonly [LookField, PresetTextKey][] = [['medium', 'medium'], ['style', 'visualStyle'], ['atmosphere', 'atmosphere'], ['setting', 'world']]

/** Map and world composer built on the shared map style presets. */
export default function MapPresetPanel({ disabled, onApply }: ComposerPanelProps) {
  const { lang } = useLanguage()
  const pt = (key: PresetTextKey) => presetText(lang, key)
  const [state, setState] = useState<MapComposerState>(() => mapStateFromPreset(mapStylePresets[0], { view: 'topdown', content: '' }))
  const locked = findMapStyle(state.presetId)?.forcedView === 'angled45'
  const templated = state.presetId in mapContentTemplates
  const problem = state.content.trim() ? null : pt('needContent')
  const prompt = composeMapPrompt(state)
  return <ComposerShell title={pt('mapTitle')} prompt={prompt} problem={problem} disabled={disabled}
    onFill={() => onApply({ prompt, aspect: '16:9' })}>
    <OptionSelect label={pt('worldPreset')} value={state.presetId}
      options={mapStylePresets.map(preset => ({ value: preset.id, label: `${preset.label[lang]} · ${preset.summary[lang]}` }))}
      onChange={id => {
        const preset = findMapStyle(id)
        if (preset) setState(current => mapStateFromPreset(preset, current))
      }} />
    {lookFields.map(([field, label]) => <SuggestInput key={field} label={pt(label)} value={state[field]}
      options={mapStylePresets.map(preset => preset[field])} onChange={value => setState(current => ({ ...current, [field]: value }))} />)}
    <OptionSelect label={pt('mapView')} value={effectiveMapView(state)} disabled={locked}
      options={[{ value: 'topdown', label: pt('ortho') }, { value: 'angled45', label: pt('angled') }]}
      onChange={view => setState(current => ({ ...current, view: view as FreeMapView }))} />
    {locked && <Typography.Text type="secondary">{pt('viewLocked')}</Typography.Text>}
    <label>{pt('content')}
      <Input.TextArea value={state.content} maxLength={600} rows={2} placeholder={pt('contentPlaceholder')}
        onChange={event => setState(current => ({ ...current, content: event.target.value }))} />
    </label>
    <Typography.Text type="secondary">{pt(templated ? 'templateHint' : 'contentHint')}</Typography.Text>
  </ComposerShell>
}
