import { useState } from 'react'
import { Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { langIndex, presetText, type PresetTextKey } from '../../i18n/freeImagePresets'
import { backgroundColors, defaultUiAssets, uiAssets, uiDirections, uiRenders, uiThemes } from '../../lib/freeImagePresetData'
import { composeUiPrompt, uiAssetLines, type UiComposerState } from '../../lib/freeImagePresets'
import { ComposerShell, OptionSelect, SuggestInput, type ComposerPanelProps } from './composerParts'

function AssetChecklist({ state, onChange }: { state: UiComposerState; onChange: (assets: readonly string[]) => void }) {
  const { lang } = useLanguage()
  const index = langIndex(lang)
  const pt = (key: PresetTextKey) => presetText(lang, key)
  return <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
    <legend>{pt('assets')} · {pt('selected')} {state.assets.length}</legend>
    <Flex gap={8} wrap style={{ marginBottom: 6 }}>
      <Button size="small" onClick={() => onChange(uiAssets.map(asset => asset.id))}>{pt('selectAll')}</Button>
      <Button size="small" onClick={() => onChange(defaultUiAssets)}>{pt('defaults')}</Button>
    </Flex>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,230px),1fr))', gap: 4 }}>
      {uiAssets.map(asset => <label key={asset.id}>
        <input type="checkbox" checked={state.assets.includes(asset.id)} onChange={event => onChange(event.target.checked
          ? [...state.assets, asset.id] : state.assets.filter(id => id !== asset.id))} /> {asset.label[index]}
      </label>)}
    </div>
  </fieldset>
}

/** Game UI kit composer: asset checklist, art direction, render style, theme, background and shadow. */
export default function UiPresetPanel({ disabled, onApply }: ComposerPanelProps) {
  const { lang } = useLanguage()
  const index = langIndex(lang)
  const pt = (key: PresetTextKey) => presetText(lang, key)
  const [state, setState] = useState<UiComposerState>(() => ({
    assets: defaultUiAssets, custom: '', manual: false, manualText: '', direction: 'jrpg', render: 'pixel',
    theme: uiThemes[1].label[index], solid: false, background: backgroundColors[0].hex, noShadow: false,
  }))
  const update = (patch: Partial<UiComposerState>) => setState(current => ({ ...current, ...patch }))
  const problem = state.theme.trim() && uiAssetLines(state).length ? null : pt('needUi')
  const prompt = composeUiPrompt(state)
  return <ComposerShell title={pt('uiTitle')} prompt={prompt} problem={problem} disabled={disabled}
    onFill={() => onApply({ prompt, transparent: !state.solid })}>
    <Flex gap={12} wrap>
      <OptionSelect label={pt('direction')} value={state.direction} onChange={direction => update({ direction })}
        options={uiDirections.map(option => ({ value: option.id, label: option.label[index] }))} />
      <OptionSelect label={pt('render')} value={state.render} onChange={render => update({ render })}
        options={uiRenders.map(option => ({ value: option.id, label: option.label[index] }))} />
    </Flex>
    <SuggestInput label={pt('theme')} value={state.theme} options={uiThemes.map(option => option.label[index])} onChange={theme => update({ theme })} />
    <Flex gap={12} wrap align="center">
      <label><input type="checkbox" checked={state.solid} onChange={event => update({ solid: event.target.checked })} /> {pt('solid')}</label>
      <OptionSelect label={pt('bgColor')} value={state.background} disabled={!state.solid} onChange={background => update({ background })}
        options={backgroundColors.map(color => ({ value: color.hex, label: `${color.label[index]} · ${color.hex}` }))} />
      <label><input type="checkbox" checked={state.noShadow} onChange={event => update({ noShadow: event.target.checked })} /> {pt('noShadow')}</label>
      <label><input type="checkbox" checked={state.manual} onChange={event => update({ manual: event.target.checked })} /> {pt('manualUi')}</label>
    </Flex>
    <Typography.Text type="secondary">{pt('bgHint')}</Typography.Text>
    {state.manual
      ? <label>{pt('manualUiText')}<Input.TextArea value={state.manualText} maxLength={2400} rows={4} onChange={event => update({ manualText: event.target.value })} /></label>
      : <>
        <AssetChecklist state={state} onChange={assets => update({ assets })} />
        <label>{pt('customAssets')}<Input.TextArea value={state.custom} maxLength={1200} rows={2} onChange={event => update({ custom: event.target.value })} /></label>
      </>}
  </ComposerShell>
}
