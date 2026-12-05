import { Button, Flex, InputNumber, Select, Switch, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { WEAPON_TYPES, type WeaponType } from '../lib/customActions/catalog'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { MAX_EXTRA_VARIANTS, NO_ADJUST, type WeaponAdjust, type WeaponConfig } from '../lib/customActions/result'
import {
  actionWeaponType, assignToType, assignVariant, clearFrameGrips, composeVariantId, setAdjust, setExtras, stepAssignment,
} from '../lib/customActions/weaponConfig'
import {
  ELEMENTS, MATERIALS, SHAPES, variantById, variantLabel, variantsOfType, weaponThumbnail, weaponWord,
  type Element, type Material, type Shape,
} from '../lib/customActions/weapons'

interface Props {
  config: WeaponConfig
  actionId: string
  cell: number
  showWeapon: boolean
  onShowWeapon: (value: boolean) => void
  onChange: (config: WeaponConfig) => void
}

interface Parts { type: WeaponType; material: Material; element: Element; shape: Shape }

const ADJUST_LIMITS: Record<keyof WeaponAdjust, [number, number, number]> = { dx: [-64, 64, 1], dy: [-64, 64, 1], rot: [-180, 180, 5], scale: [0.25, 3, 0.05] }

export default function CustomActionsWeapons({ config, actionId, cell, showWeapon, onShowWeapon, onChange }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const variant = variantById(config.assignments[actionId])
  const type = actionWeaponType(config, actionId)
  const adjust = config.adjust[actionId] ?? NO_ADJUST
  const usedTypes = [...new Set(Object.values(config.assignments).map(id => variantById(id)?.type).filter((item): item is WeaponType => !!item))]
  const compose = (patch: Partial<Parts>) => {
    const base: Parts = { type: variant?.type ?? type ?? 'sword', material: variant?.material ?? 'iron', element: variant?.element ?? 'none', shape: variant?.shape ?? 1, ...patch }
    onChange(assignVariant(config, actionId, composeVariantId(base.type, base.material, base.element, base.shape)))
  }

  return <Flex vertical gap={10} align="start" aria-label={copy.weapons} role="group">
    <Typography.Text type="secondary">{copy.layersNote}</Typography.Text>
    <Flex gap={8} align="center"><Switch aria-label={copy.showWeapon} checked={showWeapon} onChange={onShowWeapon} />{copy.showWeapon}</Flex>
    <Flex gap={8} align="center" wrap>
      {variant ? <img className="ca-weapon-thumb" src={weaponThumbnail(variant)} alt={variant.code} /> : <span className="ca-weapon-thumb" />}
      <Typography.Text strong data-testid="ca-weapon-label">{variant ? variantLabel(variant, lang) : copy.noWeapon}</Typography.Text>
      <Button size="small" onClick={() => onChange(stepAssignment(config, actionId, -1))}>{copy.prevWeapon}</Button>
      <Button size="small" onClick={() => onChange(stepAssignment(config, actionId, 1))}>{copy.nextWeapon}</Button>
    </Flex>
    <Flex gap={8} wrap align="center">
      <label>{copy.type} <Select<WeaponType | 'none'> aria-label={copy.type} value={variant?.type ?? 'none'} style={{ width: 120 }}
        onChange={value => value === 'none' ? onChange(assignVariant(config, actionId, null)) : compose({ type: value })}
        options={[{ value: 'none', label: copy.noWeapon }, ...WEAPON_TYPES.map(value => ({ value, label: weaponWord(lang, value) }))]} /></label>
      <label>{copy.material} <Select<Material> aria-label={copy.material} disabled={!variant} value={variant?.material ?? 'iron'} style={{ width: 100 }}
        onChange={material => compose({ material })} options={MATERIALS.map(value => ({ value, label: weaponWord(lang, value) }))} /></label>
      <label>{copy.element} <Select<Element> aria-label={copy.element} disabled={!variant} value={variant?.element ?? 'none'} style={{ width: 110 }}
        onChange={element => compose({ element })} options={ELEMENTS.map(value => ({ value, label: weaponWord(lang, value) }))} /></label>
      <label>{copy.shape} <Select<Shape> aria-label={copy.shape} disabled={!variant} value={variant?.shape ?? 1} style={{ width: 80 }}
        onChange={shape => compose({ shape })} options={SHAPES.map(value => ({ value, label: String(value) }))} /></label>
      {variant && <Button size="small" onClick={() => onChange(assignToType(config, variant.id))}>{fill(copy.applyType, { type: weaponWord(lang, variant.type) })}</Button>}
    </Flex>
    <Typography.Text strong>{copy.grip}</Typography.Text>
    <Flex gap={8} wrap align="center">
      {(Object.keys(ADJUST_LIMITS) as (keyof WeaponAdjust)[]).map(key => <label key={key}>{copy[key]} <InputNumber aria-label={copy[key]} size="small"
        min={ADJUST_LIMITS[key][0]} max={ADJUST_LIMITS[key][1]} step={ADJUST_LIMITS[key][2]} value={adjust[key]} style={{ width: 80 }}
        onChange={value => { if (value !== null) onChange(setAdjust(config, actionId, { [key]: value })) }} /></label>)}
      <Button size="small" disabled={!config.frameGrips[actionId]} onClick={() => onChange(clearFrameGrips(config, actionId))}>{copy.resetGrip}</Button>
    </Flex>
    <Typography.Text type="secondary">{copy.clickGrip}</Typography.Text>
    <label>{copy.handRadius} <InputNumber aria-label={copy.handRadius} size="small" min={0} max={Math.round(cell / 4)} value={config.handRadius}
      onChange={value => { if (value !== null) onChange({ ...config, handRadius: value }) }} /></label>
    {usedTypes.length > 0 && <label style={{ width: '100%' }}>{copy.extras}
      <Select<string[]> mode="multiple" aria-label={copy.extras} value={config.extras} maxCount={MAX_EXTRA_VARIANTS} style={{ width: '100%' }}
        onChange={ids => onChange(setExtras(config, ids))}
        options={usedTypes.map(group => ({ label: weaponWord(lang, group), options: variantsOfType(group).map(item => ({ value: item.id, label: variantLabel(item, lang) })) }))} />
    </label>}
  </Flex>
}
