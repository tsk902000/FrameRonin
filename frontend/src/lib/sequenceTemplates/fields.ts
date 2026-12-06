import { l, o, type CountField, type Localized, type SelectField, type TemplateField, type TemplateOption, type TextField } from './types'

interface SelectExtra {
  initial?: string
  custom?: boolean
  when?: readonly string[]
  effect?: boolean
}

interface TextExtra {
  initial?: Localized
  placeholder?: Localized
  when?: readonly string[]
  effect?: boolean
}

export const OPTIONAL = l('Optional — leave empty if not needed', '可选，不需要时留空', '任意。不要なら空欄のまま')
export const NONE = l('none', '无', 'なし')
export const REF_WEAPON = l('the weapon in the reference', '参考图中的武器', '参照画像の武器')
export const FORWARD = l('toward the way the character faces', '角色面向的前方', 'キャラクターの正面方向')

export function example(en: string, zh: string, ja: string): Localized {
  return l('e.g. ' + en, '例如：' + zh, '例：' + ja)
}

/** Select field; the first option is the default unless another is given. Custom values are allowed by default. */
export function select(id: string, label: Localized, options: readonly TemplateOption[], extra: SelectExtra = {}): SelectField {
  return { kind: 'select', id, label, options, custom: extra.custom ?? true, initial: extra.initial ?? options[0].id, when: extra.when, effect: extra.effect }
}

export function text(id: string, label: Localized, extra: TextExtra = {}): TextField {
  return { kind: 'text', id, label, initial: extra.initial, placeholder: extra.placeholder ?? OPTIONAL, when: extra.when, effect: extra.effect }
}

export function count(id: string, label: Localized, initial: number, min: number, max: number, when?: readonly string[]): CountField {
  return { kind: 'count', id, label, initial, min, max, when }
}

export function effect(id: string, label = l('Effect', '特效', 'エフェクト'), when?: readonly string[]): TextField {
  return text(id, label, { initial: NONE, effect: true, when, placeholder: l('Keep "none" for a clean sheet without effects', '不需要特效时保留"无"', 'エフェクト不要なら「なし」のまま') })
}

export function direction(id: string, label = l('Direction', '方向', '方向'), when?: readonly string[]): TextField {
  return text(id, label, { initial: FORWARD, when })
}

export function character(id = 'f1'): TextField {
  return text(id, l('Character', '角色', 'キャラクター'), { initial: l('the character in the reference', '参考图中的角色', '参照画像のキャラクター') })
}

export function camera(id = 'f2'): SelectField {
  return select(id, l('Camera', '镜头视角', 'カメラ'), [
    o('side', 'Strict side view', '纯侧面', '真横から'),
    o('high', 'High three-quarter view', '斜上方俯视', '斜め上からの見下ろし'),
    o('front', 'Front view', '正面视角', '正面から'),
  ])
}

export function facing(id = 'f3'): SelectField {
  return select(id, l('Character facing', '角色朝向', 'キャラクターの向き'), [
    o('ref', 'As in the reference', '沿用参考图', '参照画像どおり'),
    o('left', 'Left', '左', '左'),
    o('right', 'Right', '右', '右'),
  ])
}

export function weapon(id = 'f4'): TextField {
  return text(id, l('Weapon', '武器', '武器'), { initial: REF_WEAPON })
}

export function grip(id = 'f5', both = false): SelectField {
  const hands = [o('right', 'Right hand', '右手', '右手'), o('left', 'Left hand', '左手', '左手')]
  return select(id, l('Grip', '持握方式', '持ち手'), both ? [...hands, o('both', 'Both hands', '双手', '両手')] : hands, { custom: both })
}

/** Character, camera and facing, plus weapon and grip for armed templates (fields f1–f5). */
export function fighter(armed: 'none' | 'one' | 'both'): TemplateField[] {
  const base: TemplateField[] = [character(), camera(), facing()]
  return armed === 'none' ? base : [...base, weapon(), grip('f5', armed === 'both')]
}
