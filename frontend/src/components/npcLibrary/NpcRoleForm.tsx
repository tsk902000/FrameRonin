import { Button, Flex, Input, InputNumber, Typography } from 'antd'
import { DEFEAT_MODES, NPC_LIMITS, PARTY_WEAPON_MODES, type NpcGameplay, type NpcRole, type ShopItem } from '../../lib/npcLibrary'
import type { NpcCopy } from './npcCopy'

type NumberLabel = 'hp' | 'speed' | 'runMultiplier' | 'cameraDistance' | 'attackDamage' | 'attackRange' | 'startCoins' | 'damage'
  | 'aggroRadius' | 'attackCooldown' | 'dropCoins' | 'followDistance' | 'joinRadius' | 'interactRadius'
interface NumberField { key: NumberLabel; min: number; max: number; step: number; integer?: boolean }

const HP: NumberField = { key: 'hp', min: 1, max: 9999, step: 1, integer: true }
const DAMAGE: NumberField = { key: 'damage', min: 0, max: 9999, step: 1, integer: true }
const SPEED: NumberField = { key: 'speed', min: 0.5, max: 30, step: 0.5 }
const RANGE: NumberField = { key: 'attackRange', min: 0.3, max: 10, step: 0.1 }
const RADIUS: NumberField = { key: 'interactRadius', min: 0.5, max: 20, step: 0.5 }

const FIELDS: Record<NpcRole, NumberField[]> = {
  player: [HP, SPEED, { key: 'runMultiplier', min: 1, max: 4, step: 0.05 }, { key: 'cameraDistance', min: 2, max: 40, step: 0.5 },
    { key: 'attackDamage', min: 0, max: 9999, step: 1, integer: true }, RANGE, { key: 'startCoins', min: 0, max: 999999, step: 1, integer: true }],
  enemy: [HP, DAMAGE, { ...SPEED, min: 0 }, { key: 'aggroRadius', min: 0, max: 50, step: 0.5 }, RANGE,
    { key: 'attackCooldown', min: 0.1, max: 10, step: 0.1 }, { key: 'dropCoins', min: 0, max: 99999, step: 1, integer: true }],
  party: [HP, DAMAGE, SPEED, { key: 'followDistance', min: 0.5, max: 20, step: 0.1 }, { key: 'joinRadius', min: 0.5, max: 20, step: 0.5 }],
  merchant: [RADIUS],
  talker: [RADIUS],
}

interface Props {
  gameplay: NpcGameplay
  clipNames: readonly string[]
  copy: NpcCopy
  onChange: (next: NpcGameplay) => void
}

function ShopItems({ items, copy, onChange }: { items: readonly ShopItem[]; copy: NpcCopy; onChange: (items: ShopItem[]) => void }) {
  const update = (index: number, patch: Partial<ShopItem>) => onChange(items.map((item, n) => n === index ? { ...item, ...patch } : item))
  return <Flex vertical gap={6}>
    <Typography.Text strong>{copy.items}</Typography.Text>
    {items.map((item, n) => <Flex key={n} gap={6} wrap="wrap" align="center">
      <Input aria-label={`${copy.itemName} ${n + 1}`} value={item.name} maxLength={40} style={{ width: 160 }}
        onChange={event => update(n, { name: event.target.value })} />
      <InputNumber aria-label={`${copy.price} ${n + 1}`} prefix={copy.price} min={0} max={99999} precision={0} value={item.price}
        onChange={value => { if (typeof value === 'number') update(n, { price: value }) }} />
      <InputNumber aria-label={`${copy.heal} ${n + 1}`} prefix={copy.heal} min={0} max={999} precision={0} value={item.heal}
        onChange={value => { if (typeof value === 'number') update(n, { heal: value }) }} />
      <Button aria-label={`${copy.removeItem} ${n + 1}`} onClick={() => onChange(items.filter((_, i) => i !== n))}>×</Button>
    </Flex>)}
    <Button style={{ alignSelf: 'start' }} disabled={items.length >= NPC_LIMITS.items}
      onClick={() => onChange([...items, { name: `Item ${items.length + 1}`, price: 1, heal: 0 }])}>{copy.addItem}</Button>
  </Flex>
}

function choice<T extends string>(label: string, value: T, options: readonly T[], names: Record<T, string> | null, onChange: (value: T) => void) {
  return <label>{label} <select aria-label={label} value={value} onChange={event => onChange(event.target.value as T)}>
    {options.map(option => <option key={option} value={option}>{names ? names[option] : option}</option>)}
  </select></label>
}

export default function NpcRoleForm({ gameplay, clipNames, copy, onChange }: Props) {
  const values = gameplay as unknown as Record<string, number>
  const setNumber = (field: NumberField, value: number) =>
    onChange({ ...gameplay, [field.key]: field.integer ? Math.round(value) : value } as NpcGameplay)
  return <Flex vertical gap={8}>
    <Typography.Text type="secondary">{copy.roleHelp[gameplay.role]}</Typography.Text>
    <Flex gap={10} wrap="wrap">
      {FIELDS[gameplay.role].map(field => <label key={field.key} style={{ display: 'grid', gap: 2 }}>
        <span>{copy[field.key]}</span>
        <InputNumber aria-label={copy[field.key]} min={field.min} max={field.max} step={field.step} precision={field.integer ? 0 : 2}
          value={values[field.key]} onChange={value => { if (typeof value === 'number') setNumber(field, value) }} />
      </label>)}
    </Flex>
    {gameplay.role === 'enemy' && <Flex gap={12} wrap="wrap">
      {choice(copy.attackClip, gameplay.attackClip, clipNames.includes(gameplay.attackClip) ? clipNames : [gameplay.attackClip, ...clipNames], null,
        attackClip => onChange({ ...gameplay, attackClip }))}
      {choice(copy.defeat, gameplay.defeat, DEFEAT_MODES, copy.defeatModes, defeat => onChange({ ...gameplay, defeat }))}
    </Flex>}
    {gameplay.role === 'party' && choice(copy.weaponMode, gameplay.weaponMode, PARTY_WEAPON_MODES, copy.weaponModes,
      weaponMode => onChange({ ...gameplay, weaponMode }))}
    {gameplay.role === 'merchant' && <ShopItems items={gameplay.items} copy={copy} onChange={items => onChange({ ...gameplay, items })} />}
  </Flex>
}
