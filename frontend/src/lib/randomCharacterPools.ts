// Original FrameRonin character option pools. Each entry is "中文|English|日本語"; a leading "*" marks
// an unusual option that the "regular" filter leaves out. The option arrays live in the randomCharacterPools*.ts
// modules; this file keeps the field order, groups and labels.
import {
  ACCESSORY_POOL, BACKPACK_POOL, BODY_POOL, HANDS_POOL, HEAD_POOL, MATERIAL_POOL, OUTERWEAR_POOL, PANTS_POOL, SHOES_POOL, WAIST_POOL,
} from './randomCharacterPoolsOutfit'
import {
  EYES_POOL, FACE_POOL, HAIR_COLOUR_POOL, HAIR_POOL, HEIGHT_POOL, MARKS_POOL, PHYSIQUE_POOL, SKIN_POOL,
} from './randomCharacterPoolsAppearance'
import {
  BELIEF_POOL, ENVIRONMENT_POOL, ERA_POOL, GENDER_POOL, OCCUPATION_POOL, SOCIAL_ROLE_POOL, SPECIES_POOL, WORLD_POOL,
} from './randomCharacterPoolsIdentity'

export const FIELD_GROUPS = ['identity', 'world', 'appearance', 'outfit', 'equipment'] as const
export type FieldGroup = typeof FIELD_GROUPS[number]

export interface RawField {
  key: string
  group: FieldGroup
  label: readonly [zh: string, en: string, ja: string]
  pool: readonly string[]
}

/** One designer option in every UI language; `exotic` options are left out by the "regular" filter. */
export interface CharacterOption {
  zh: string
  en: string
  ja: string
  exotic: boolean
}

/** Parses one "中文|English|日本語" pool entry (a leading "*" marks it exotic); missing languages fall back to English. */
export function parseOption(entry: string): CharacterOption {
  const exotic = entry.startsWith('*')
  const [zh, en, ja] = (exotic ? entry.slice(1) : entry).split('|')
  const english = en || zh
  return { zh, en: english, ja: ja || english, exotic }
}

export const MIN_AGE = 8
export const MAX_AGE = 80
const REGULAR_AGE_MIN = 16
const REGULAR_AGE_MAX = 60

const AGES = Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, i) => {
  const age = i + MIN_AGE
  return `${age < REGULAR_AGE_MIN || age > REGULAR_AGE_MAX ? '*' : ''}${age}岁|${age} years old|${age}歳`
})

export const RAW_FIELDS: readonly RawField[] = [
  { key: 'age', group: 'identity', label: ['年龄', 'Age', '年齢'], pool: AGES },
  { key: 'gender', group: 'identity', label: ['性别', 'Gender', '性別'], pool: GENDER_POOL },
  { key: 'occupation', group: 'identity', label: ['职业', 'Occupation', '職業'], pool: OCCUPATION_POOL },
  { key: 'species', group: 'identity', label: ['种族', 'Species', '種族'], pool: SPECIES_POOL },
  { key: 'socialRole', group: 'identity', label: ['身份地位', 'Social role', '身分'], pool: SOCIAL_ROLE_POOL },
  { key: 'world', group: 'world', label: ['世界观', 'World', '世界観'], pool: WORLD_POOL },
  { key: 'era', group: 'world', label: ['时代', 'Era', '時代'], pool: ERA_POOL },
  { key: 'environment', group: 'world', label: ['生活环境', 'Home', '生活環境'], pool: ENVIRONMENT_POOL },
  { key: 'belief', group: 'world', label: ['信念', 'Belief', '信念'], pool: BELIEF_POOL },
  { key: 'hair', group: 'appearance', label: ['发型', 'Hairstyle', '髪型'], pool: HAIR_POOL },
  { key: 'hairColor', group: 'appearance', label: ['发色', 'Hair colour', '髪色'], pool: HAIR_COLOUR_POOL },
  { key: 'eyes', group: 'appearance', label: ['眼睛与瞳色', 'Eyes', '目と瞳'], pool: EYES_POOL },
  { key: 'face', group: 'appearance', label: ['面部特征', 'Face', '顔立ち'], pool: FACE_POOL },
  { key: 'skin', group: 'appearance', label: ['肤色与表面', 'Skin', '肌'], pool: SKIN_POOL },
  { key: 'physique', group: 'appearance', label: ['体型', 'Build', '体格'], pool: PHYSIQUE_POOL },
  { key: 'height', group: 'appearance', label: ['身高', 'Height', '身長'], pool: HEIGHT_POOL },
  { key: 'marks', group: 'appearance', label: ['辨识标记', 'Distinctive mark', '目印'], pool: MARKS_POOL },
  { key: 'head', group: 'outfit', label: ['头部装饰', 'Headwear', '頭装備'], pool: HEAD_POOL },
  { key: 'body', group: 'outfit', label: ['上身服装', 'Top', '上半身'], pool: BODY_POOL },
  { key: 'pants', group: 'outfit', label: ['裤装与下装', 'Bottoms', '下半身'], pool: PANTS_POOL },
  { key: 'shoes', group: 'outfit', label: ['鞋靴', 'Footwear', '靴'], pool: SHOES_POOL },
  { key: 'outerwear', group: 'outfit', label: ['披风与外搭', 'Outerwear', '外套'], pool: OUTERWEAR_POOL },
  { key: 'hands', group: 'outfit', label: ['手套与护臂', 'Gloves', '手袋'], pool: HANDS_POOL },
  { key: 'waist', group: 'outfit', label: ['腰部装饰', 'Waist', '腰回り'], pool: WAIST_POOL },
  { key: 'material', group: 'outfit', label: ['主要材质', 'Main material', '主な素材'], pool: MATERIAL_POOL },
  { key: 'backpack', group: 'equipment', label: ['背部行囊', 'Back', '背中の荷物'], pool: BACKPACK_POOL },
  { key: 'accessory', group: 'equipment', label: ['随身配饰', 'Accessory', 'アクセサリー'], pool: ACCESSORY_POOL },
]
