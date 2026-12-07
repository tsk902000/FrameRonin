import { CATALOG_BY_ID, weaponTypeOf, type WeaponType } from './catalog'
import { MAX_EXTRA_VARIANTS, NO_ADJUST, type WeaponAdjust, type WeaponConfig } from './result'
import { variantById, variantsOfType, type Element, type Material, type Shape } from './weapons'

/** Weapon type an action uses: its assigned appearance, else its catalogue category. */
export function actionWeaponType(config: WeaponConfig, actionId: string): WeaponType | undefined {
  const assigned = variantById(config.assignments[actionId])
  const action = CATALOG_BY_ID.get(actionId)
  return assigned?.type ?? (action ? weaponTypeOf(action) : undefined)
}

export function assignVariant(config: WeaponConfig, actionId: string, variantId: string | null): WeaponConfig {
  return { ...config, assignments: { ...config.assignments, [actionId]: variantId && variantById(variantId) ? variantId : null } }
}

export function composeVariantId(type: WeaponType, material: Material, element: Element, shape: Shape): string {
  return `${type}-${material}-${element}-${shape}`
}

/** Cycles through "no weapon" and every appearance of the action's weapon type ([ and ] keys). */
export function stepAssignment(config: WeaponConfig, actionId: string, step: number): WeaponConfig {
  const type = actionWeaponType(config, actionId) ?? 'sword'
  const cycle: (string | null)[] = [null, ...variantsOfType(type).map(variant => variant.id)]
  const current = Math.max(0, cycle.indexOf(config.assignments[actionId] ?? null))
  const next = cycle[((current + step) % cycle.length + cycle.length) % cycle.length]
  return assignVariant(config, actionId, next)
}

/** Applies one appearance to every action that uses the same weapon type. */
export function assignToType(config: WeaponConfig, variantId: string): WeaponConfig {
  const variant = variantById(variantId)
  if (!variant) return config
  const assignments = Object.fromEntries(Object.keys(config.assignments).map(actionId =>
    [actionId, actionWeaponType(config, actionId) === variant.type ? variant.id : config.assignments[actionId]]))
  return { ...config, assignments }
}

export function setAdjust(config: WeaponConfig, actionId: string, patch: Partial<WeaponAdjust>): WeaponConfig {
  return { ...config, adjust: { ...config.adjust, [actionId]: { ...(config.adjust[actionId] ?? NO_ADJUST), ...patch } } }
}

export function setFrameGrip(config: WeaponConfig, actionId: string, frame: number, point: [number, number]): WeaponConfig {
  return { ...config, frameGrips: { ...config.frameGrips, [actionId]: { ...(config.frameGrips[actionId] ?? {}), [frame]: point } } }
}

/** Mirrors one action's hand-placed grips left-right, to follow its frames after they were flipped. */
export function mirrorGrips(config: WeaponConfig, actionId: string, cell: number): WeaponConfig {
  const grips = config.frameGrips[actionId]
  if (!grips) return config
  const mirrored = Object.fromEntries(Object.entries(grips).map(([frame, [x, y]]) => [frame, [cell - x, y] as [number, number]]))
  return { ...config, frameGrips: { ...config.frameGrips, [actionId]: mirrored } }
}

export function clearFrameGrips(config: WeaponConfig, actionId: string): WeaponConfig {
  const rest = Object.fromEntries(Object.entries(config.frameGrips).filter(([id]) => id !== actionId))
  return { ...config, frameGrips: rest }
}

export function setExtras(config: WeaponConfig, ids: readonly string[]): WeaponConfig {
  return { ...config, extras: ids.filter(id => variantById(id)).slice(0, MAX_EXTRA_VARIANTS) }
}
