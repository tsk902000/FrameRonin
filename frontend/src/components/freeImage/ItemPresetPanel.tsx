import { useState } from 'react'
import { Button, Flex, Input, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { langIndex, presetText, type PresetTextKey } from '../../i18n/freeImagePresets'
import { backgroundColors, itemGridSizes, itemRenders, itemThemes, type ItemGridSize } from '../../lib/freeImagePresetData'
import { composeItemPrompt, defaultItemCells, filledItemCount, type ItemComposerState } from '../../lib/freeImagePresets'
import { ComposerShell, OptionSelect, SuggestInput, type ComposerPanelProps } from './composerParts'

interface CellGridProps {
  state: ItemComposerState
  onCell: (index: number, value: string) => void
}

function CellGrid({ state, onCell }: CellGridProps) {
  const { lang } = useLanguage()
  const pt = (key: PresetTextKey) => presetText(lang, key)
  return <div style={{ overflowX: 'auto' }}>
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${state.size}, minmax(88px, 1fr))`, gap: 4 }}>
      {Array.from({ length: state.size * state.size }, (_, index) => {
        const row = Math.floor(index / state.size) + 1, col = index % state.size + 1
        return <Input key={index} size="small" maxLength={60} value={state.cells[index] ?? ''}
          aria-label={`${pt('itemCell')} ${pt('row')} ${row} ${pt('col')} ${col}`}
          onChange={event => onCell(index, event.target.value)} />
      })}
    </div>
  </div>
}

/** Equal-grid item sheet composer with per-cell editing or a pasted list. */
export default function ItemPresetPanel({ disabled, onApply }: ComposerPanelProps) {
  const { lang } = useLanguage()
  const index = langIndex(lang)
  const pt = (key: PresetTextKey) => presetText(lang, key)
  const [state, setState] = useState<ItemComposerState>(() => ({
    size: 4, cells: defaultItemCells(4, index), manual: false, manualText: '', render: 'pixel', theme: itemThemes[0].label[index], background: '',
  }))
  const update = (patch: Partial<ItemComposerState>) => setState(current => ({ ...current, ...patch }))
  const total = state.size * state.size
  const filled = filledItemCount(state)
  const hasItems = state.manual ? !!state.manualText.trim() : filled > 0
  const problem = state.theme.trim() && hasItems ? null : pt('needItems')
  const prompt = composeItemPrompt(state)
  return <ComposerShell title={pt('itemTitle')} prompt={prompt} problem={problem} disabled={disabled}
    onFill={() => onApply({ prompt, aspect: '1:1', transparent: !state.background })}>
    <Flex gap={12} wrap>
      <OptionSelect label={pt('itemRender')} value={state.render} onChange={render => update({ render })}
        options={itemRenders.map(option => ({ value: option.id, label: option.label[index] }))} />
      <OptionSelect label={pt('gridSize')} value={String(state.size)}
        options={itemGridSizes.map(size => ({ value: String(size), label: `${size} × ${size} (${size * size} ${pt('cells')})` }))}
        onChange={value => { const size = Number(value) as ItemGridSize; update({ size, cells: defaultItemCells(size, index) }) }} />
      <OptionSelect label={pt('itemBg')} value={state.background} onChange={background => update({ background })}
        options={[{ value: '', label: pt('transparentBg') }, ...backgroundColors.map(color => ({ value: color.hex, label: `${color.label[index]} · ${color.hex}` }))]} />
    </Flex>
    <SuggestInput label={pt('itemTheme')} value={state.theme} options={itemThemes.map(option => option.label[index])} onChange={theme => update({ theme })} />
    <label><input type="checkbox" checked={state.manual} onChange={event => update({ manual: event.target.checked })} /> {pt('manualItems')}</label>
    {state.manual
      ? <label>{pt('manualItemsText')}<Input.TextArea value={state.manualText} maxLength={2400} rows={4} onChange={event => update({ manualText: event.target.value })} /></label>
      : <>
        <Flex gap={8} align="center" wrap>
          <Typography.Text>{pt('filled')} {filled} / {total} {pt('cells')}</Typography.Text>
          <Button size="small" onClick={() => update({ cells: defaultItemCells(state.size, index) })}>{pt('restore')}</Button>
        </Flex>
        <CellGrid state={state} onCell={(cell, value) => setState(current => ({ ...current, cells: current.cells.map((old, i) => i === cell ? value : old) }))} />
      </>}
    <Typography.Text type="secondary">{pt('splitHint')}</Typography.Text>
  </ComposerShell>
}
