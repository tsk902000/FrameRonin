import { Button, Checkbox, Flex, InputNumber, Typography } from 'antd'
import { defaultWeapon, withGrip, withoutFrameGrip, type NpcEntry, type NpcGrip, type NpcWeapon } from '../../lib/npcLibrary'
import { WEAPON_TYPES, WEAPONS } from '../../lib/npcWeapons'
import type { NpcCopy } from './npcCopy'

interface Props {
  entry: NpcEntry
  clipName: string
  frameIndex: number
  perFrame: boolean
  lang: 'en' | 'zh' | 'ja'
  copy: NpcCopy
  onPerFrame: (value: boolean) => void
  onChange: (weapon: NpcWeapon | null) => void
}

function NumberInput({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return <label style={{ display: 'grid', gap: 2 }}>
    <span>{label}</span>
    <InputNumber aria-label={label} value={value} min={min} max={max} step={step} precision={2}
      onChange={next => { if (typeof next === 'number') onChange(next) }} />
  </label>
}

export default function NpcWeaponEditor({ entry, clipName, frameIndex, perFrame, lang, copy, onPerFrame, onChange }: Props) {
  const weapon = entry.weapon
  const frameCount = entry.clips[clipName]?.frames.length ?? 0
  const ownGrip = weapon?.frames[clipName]?.[frameIndex] ?? null
  const grip: NpcGrip | null = weapon ? (perFrame && ownGrip ? ownGrip : weapon.grip) : null
  const setGrip = (patch: Partial<NpcGrip>) => weapon && onChange(withGrip(weapon, clipName, frameCount, frameIndex, perFrame, patch))
  const choose = (id: string) => onChange(id ? { ...(weapon ?? defaultWeapon(entry, id)), id } : null)
  return <Flex vertical gap={8}>
    <label>{copy.weapon} <select aria-label={copy.weapon} value={weapon?.id ?? ''} onChange={event => choose(event.target.value)}>
      <option value="">{copy.weaponNone}</option>
      {WEAPON_TYPES.map(type => <optgroup key={type} label={copy.weaponTypes[type]}>
        {WEAPONS.filter(item => item.type === type).map(item => <option key={item.id} value={item.id}>{item.name[lang]}</option>)}
      </optgroup>)}
    </select></label>
    {weapon && grip && <>
      <Flex gap={10} wrap="wrap">
        <NumberInput label={copy.weaponScale} value={weapon.scale} min={0.25} max={8} step={0.25} onChange={scale => onChange({ ...weapon, scale })} />
        <NumberInput label={copy.swing} value={weapon.swing} min={0} max={360} step={5} onChange={swing => onChange({ ...weapon, swing })} />
        <NumberInput label={copy.gripX} value={grip.x} min={-8192} max={8192} step={1} onChange={x => setGrip({ x })} />
        <NumberInput label={copy.gripY} value={grip.y} min={-8192} max={8192} step={1} onChange={y => setGrip({ y })} />
        <NumberInput label={copy.gripAngle} value={grip.angle} min={-360} max={360} step={5} onChange={angle => setGrip({ angle })} />
      </Flex>
      <Flex gap={8} wrap="wrap" align="center">
        <Checkbox checked={perFrame} onChange={event => onPerFrame(event.target.checked)}>{copy.perFrame}</Checkbox>
        {ownGrip && <Button size="small" onClick={() => onChange(withoutFrameGrip(weapon, clipName, frameIndex))}>{copy.clearFrame}</Button>}
      </Flex>
      <Typography.Text type="secondary">{copy.gripHelp}</Typography.Text>
    </>}
  </Flex>
}
