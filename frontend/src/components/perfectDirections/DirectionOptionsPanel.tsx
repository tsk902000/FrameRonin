import { Button, Checkbox, Flex, Input, Radio, Typography } from 'antd'
import { isHexColor, type DirectionOptions } from '../../lib/perfectDirections'
import type { PerfectCopy } from './copy'

interface DirectionOptionsPanelProps {
  value: DirectionOptions
  onChange: (next: DirectionOptions) => void
  copy: PerfectCopy
  disabled: boolean
  complexMode: boolean
  onOpenRandom: () => void
}

function FinishedStyleFields({ value, onChange, copy, disabled, onOpenRandom }: Omit<DirectionOptionsPanelProps, 'complexMode'>) {
  return <Flex vertical gap={6}>
    <Typography.Text type="secondary">{copy.finishedHint}</Typography.Text>
    <label>{copy.characterPrompt}
      <Input.TextArea aria-label={copy.characterPrompt} rows={2} maxLength={1200} showCount disabled={disabled}
        placeholder={copy.characterPlaceholder} value={value.characterPrompt}
        onChange={event => onChange({ ...value, characterPrompt: event.target.value })} />
    </label>
    <Flex gap={8} wrap="wrap" align="center">
      <Button size="small" disabled={disabled} onClick={onOpenRandom}>{copy.randomSettings}</Button>
      <Checkbox checked={value.randomEachDraw} disabled={disabled}
        onChange={event => onChange({ ...value, randomEachDraw: event.target.checked })}>{copy.randomEach}</Checkbox>
    </Flex>
    {value.randomEachDraw && <Typography.Text type="secondary">{copy.randomEachHint}</Typography.Text>}
  </Flex>
}

/** Background, rendering and camera options that are folded into the direction prompt. */
export default function DirectionOptionsPanel(props: DirectionOptionsPanelProps) {
  const { value, onChange, copy, disabled, complexMode } = props
  const set = <K extends keyof DirectionOptions>(key: K, next: DirectionOptions[K]) => onChange({ ...value, [key]: next })
  return <Flex vertical gap={10}>
    {!complexMode && <Checkbox checked={value.finishedStyle} disabled={disabled}
      onChange={event => onChange({ ...value, finishedStyle: event.target.checked, nonPixel: event.target.checked ? false : value.nonPixel })}>
      {copy.finishedStyle}
    </Checkbox>}
    {!complexMode && value.finishedStyle && <FinishedStyleFields {...props} />}
    {!complexMode && <Flex gap={8} align="center" wrap="wrap">
      <span>{copy.directions}</span>
      <Radio.Group aria-label={copy.directions} disabled={disabled} value={value.count}
        onChange={event => set('count', event.target.value === 4 ? 4 : 8)}
        options={[{ value: 8, label: copy.eightDirections }, { value: 4, label: copy.fourDirections }]} />
    </Flex>}
    <Flex gap={12} wrap="wrap" align="center">
      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{copy.background}
        <input type="color" aria-label={copy.background} disabled={disabled} value={value.backgroundColor}
          onChange={event => { if (isHexColor(event.target.value)) set('backgroundColor', event.target.value.toLowerCase()) }} />
        <Typography.Text code>{value.backgroundColor.toUpperCase()}</Typography.Text>
      </label>
      <Checkbox checked={value.nonPixel} disabled={disabled || (!complexMode && value.finishedStyle)}
        onChange={event => set('nonPixel', event.target.checked)}>{copy.nonPixel}</Checkbox>
      <Checkbox checked={value.keepBackground} disabled={disabled}
        onChange={event => set('keepBackground', event.target.checked)}>{copy.keepBackground}</Checkbox>
      {!complexMode && <Checkbox checked={value.pureSide} disabled={disabled}
        onChange={event => set('pureSide', event.target.checked)}>{copy.pureSide}</Checkbox>}
      {!complexMode && <Checkbox checked={value.cameraPitch === 60} disabled={disabled}
        onChange={event => set('cameraPitch', event.target.checked ? 60 : 30)}>{copy.topDown60}</Checkbox>}
    </Flex>
  </Flex>
}
