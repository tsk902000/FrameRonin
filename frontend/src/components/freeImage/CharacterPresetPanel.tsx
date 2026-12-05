import { useState } from 'react'
import { Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { langIndex, presetText, type PresetTextKey } from '../../i18n/freeImagePresets'
import { characterStyles } from '../../lib/freeImagePresetData'
import { canvasText } from '../../i18n/freeImageCanvas'
import { composeCharacterPrompt, isPixelCharacterStyle, type CharacterComposerState, type CharacterOutput } from '../../lib/freeImagePresets'
import { ComposerShell, OptionSelect, type ComposerPanelProps } from './composerParts'

/** Character composer: style preset, description and a single figure or a front/side/back sheet; fills a matching art direction. */
export default function CharacterPresetPanel({ disabled, onApply }: ComposerPanelProps) {
  const { lang } = useLanguage()
  const index = langIndex(lang)
  const pt = (key: PresetTextKey) => presetText(lang, key)
  const [state, setState] = useState<CharacterComposerState>({ style: characterStyles[0].id, description: '', output: 'single' })
  const update = (patch: Partial<CharacterComposerState>) => setState(current => ({ ...current, ...patch }))
  const problem = state.description.trim() ? null : pt('needCharacter')
  const prompt = composeCharacterPrompt(state)
  return <ComposerShell title={pt('charTitle')} prompt={prompt} problem={problem} disabled={disabled}
    onFill={() => onApply({ prompt, aspect: state.output === 'threeView' ? '16:9' : '3:4',
      artStyle: canvasText(lang, isPixelCharacterStyle(state.style) ? 'characterBrief' : 'characterCelBrief') })}>
    <OptionSelect label={pt('charStyle')} value={state.style} onChange={style => update({ style })}
      options={characterStyles.map(option => ({ value: option.id, label: option.label[index] }))} />
    <label>{pt('charDesc')}
      <Input.TextArea value={state.description} maxLength={800} rows={2} placeholder={pt('charPlaceholder')}
        onChange={event => update({ description: event.target.value })} />
    </label>
    <Typography.Text type="secondary">{pt('charDescHint')}</Typography.Text>
    <OptionSelect label={pt('charOutput')} value={state.output} onChange={output => update({ output: output as CharacterOutput })}
      options={[{ value: 'single', label: pt('single') }, { value: 'threeView', label: pt('threeView') }]} />
  </ComposerShell>
}
