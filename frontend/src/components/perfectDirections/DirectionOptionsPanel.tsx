import { useRef } from 'react'
import { Button, Checkbox, Flex, Input, Radio, Typography } from 'antd'
import { DIRECTION_CELL_SIZES, isHexColor, WEAPON_PROMPT_LIMIT, type DirectionCellSize, type DirectionOptions } from '../../lib/perfectDirections'
import { IMAGE_TYPES } from '../../lib/spriteCanvas'
import BlobImage from '../BlobImage'
import type { PerfectCopy } from './copy'

const WEAPON_PREVIEW = { maxWidth: 72, maxHeight: 72, imageRendering: 'pixelated', objectFit: 'contain' } as const

interface DirectionOptionsPanelProps {
  value: DirectionOptions
  onChange: (next: DirectionOptions) => void
  copy: PerfectCopy
  disabled: boolean
  complexMode: boolean
  onOpenRandom: () => void
  /** The optional weapon reference image (simple mode, while a weapon is attached). */
  weaponImage: File | null
  onWeaponImage: (file: File | null) => void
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

/** Attached weapon: a description and an optional image of the weapon alone, both folded into every view. */
function WeaponFields({ value, onChange, copy, disabled, weaponImage, onWeaponImage }: Omit<DirectionOptionsPanelProps, 'complexMode' | 'onOpenRandom'>) {
  const input = useRef<HTMLInputElement>(null)
  return <Flex vertical gap={6}>
    <Checkbox checked={value.attachWeapon} disabled={disabled}
      onChange={event => onChange({ ...value, attachWeapon: event.target.checked })}>{copy.attachWeapon}</Checkbox>
    {value.attachWeapon && <>
      <Input aria-label={copy.weaponPrompt} placeholder={copy.weaponPlaceholder} maxLength={WEAPON_PROMPT_LIMIT} disabled={disabled}
        value={value.weaponPrompt} onChange={event => onChange({ ...value, weaponPrompt: event.target.value })} />
      <Flex gap={8} align="center" wrap="wrap">
        <Button size="small" disabled={disabled} onClick={() => input.current?.click()}>{copy.weaponChoose}</Button>
        <input ref={input} type="file" hidden aria-label={copy.weaponChoose} accept={IMAGE_TYPES.join(',')} onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) onWeaponImage(file)
        }} />
        {weaponImage && <>
          <BlobImage blob={weaponImage} alt={copy.attachWeapon} style={WEAPON_PREVIEW} />
          <Button size="small" disabled={disabled} onClick={() => onWeaponImage(null)}>{copy.weaponRemove}</Button>
        </>}
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.weaponHint}</Typography.Text>
    </>}
  </Flex>
}

function CellSizeField({ value, onChange, copy, disabled }: Pick<DirectionOptionsPanelProps, 'value' | 'onChange' | 'copy' | 'disabled'>) {
  const options: { value: DirectionCellSize; label: string }[] = [
    { value: 'auto', label: copy.cellAuto }, ...DIRECTION_CELL_SIZES.map(size => ({ value: size, label: `${size} px` })),
  ]
  return <Flex vertical gap={4}>
    <Flex gap={8} align="center" wrap="wrap">
      <span>{copy.cellSize}</span>
      <Radio.Group aria-label={copy.cellSize} disabled={disabled} value={value.cellSize} options={options} optionType="button" size="small"
        onChange={event => onChange({ ...value, cellSize: event.target.value as DirectionCellSize })} />
    </Flex>
    {value.cellSize !== 'auto' && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.cellHint}</Typography.Text>}
  </Flex>
}

/** Background, rendering, camera, cell size and weapon options that are folded into the direction prompt and grid. */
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
      {!complexMode && <Checkbox checked={value.poseGuide !== false} disabled={disabled}
        onChange={event => set('poseGuide', event.target.checked)}>{copy.poseGuide}</Checkbox>}
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{value.keepBackground ? copy.keepBackgroundHint : copy.backgroundHint}</Typography.Text>
    <CellSizeField value={value} onChange={onChange} copy={copy} disabled={disabled} />
    {!complexMode && <WeaponFields {...props} />}
  </Flex>
}
