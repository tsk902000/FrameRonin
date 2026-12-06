import type { BuildingCategory, BuildingClass, BuildingStyle, BuildParams, RoofKind, Trilingual } from './buildingTypes'
import type { BuildingRecipe } from './buildingRecipe'
import { WUXIA_CLASSES, WUXIA_STYLE_DEFAULTS } from './wuxiaBuildings'
import { WUXIA_EXTRA_CLASSES } from './wuxiaBuildingsExtra'
import { STYLE_CLASSES, STYLE_DEFAULTS } from './styleBuildings'
import { STYLE_EXTRA_CLASSES } from './styleBuildingsExtra'
import { WUXIA_THIRD_CLASSES } from './wuxiaBuildingsThird'
import { STYLE_THIRD_CLASSES } from './styleBuildingsThird'
import { STYLE_FOURTH_CLASSES } from './styleBuildingsFourth'
import { shade } from './buildingBodies'
import { LOOK_KEYWORDS, LOOK_LABELS, PRESET_THEMES, themedParams, type PresetLook } from './buildingPresetThemes'

/** Original classes of every style, first wave first, so each style's first class and first dwelling stay the same. */
export const BUILDING_CLASSES: readonly BuildingClass[] = [
  ...WUXIA_CLASSES, ...WUXIA_EXTRA_CLASSES, ...WUXIA_THIRD_CLASSES, ...STYLE_CLASSES, ...STYLE_EXTRA_CLASSES, ...STYLE_THIRD_CLASSES,
  ...STYLE_FOURTH_CLASSES,
]
const byId = new Map(BUILDING_CLASSES.map(c => [c.id, c]))

export function getClass(id: string): BuildingClass | undefined {
  return byId.get(id)
}

/** Catalogue waves, oldest first. A recipe records its wave, so classes added later never re-roll a saved town. */
const WAVES: readonly (readonly BuildingClass[])[] = [
  [...WUXIA_CLASSES, ...STYLE_CLASSES], [...WUXIA_EXTRA_CLASSES, ...STYLE_EXTRA_CLASSES], [...WUXIA_THIRD_CLASSES, ...STYLE_THIRD_CLASSES],
  STYLE_FOURTH_CLASSES,
]
/** Wave of the current catalogue: new towns mix plots from every class. */
export const CATALOGUE_WAVE = WAVES.length
/** Wave of the 89-class catalogue that recipes saved before they recorded a wave were generated from. */
export const LEGACY_CATALOGUE_WAVE = 2
const waveById = new Map(WAVES.flatMap((classes, index) => classes.map(c => [c.id, index + 1] as const)))

/** The catalogue wave that added the class. */
export function classWave(cls: BuildingClass): number {
  return waveById.get(cls.id) ?? CATALOGUE_WAVE
}

/** Classes offered for a style; the mixed style can use every class. */
export function classesForStyle(style: BuildingStyle): BuildingClass[] {
  return style === 'mixed' ? [...BUILDING_CLASSES] : BUILDING_CLASSES.filter(c => c.style === style)
}

const NEUTRAL: BuildParams = {
  width: 7, depth: 6, floors: 1, floorHeight: 3, plinth: 0.3, roof: 'gable', roofPitch: 0.8, overhang: 0.5, eaveCurve: 0, doubleEave: false,
  windows: 2, windowSize: 1, door: 'plain', balcony: false, columns: false, sign: false, chimney: false, lanterns: false,
  wall: '#dbb888', tile: '#476c62', trim: '#644c40', accent: '#9c4f32',
}

export function styleDefaults(style: BuildingStyle): Partial<BuildParams> {
  return style === 'wuxia' ? WUXIA_STYLE_DEFAULTS : STYLE_DEFAULTS[style]
}

const mid = (range: readonly [number, number]) => Math.round((range[0] + range[1]) / 2 * 2) / 2

/** Standard parameters for a class: neutral base, its style defaults, class defaults and a mid-range footprint. */
export function classBaseParams(cls: BuildingClass): BuildParams {
  return { ...NEUTRAL, ...styleDefaults(cls.style), ...cls.defaults, width: mid(cls.footprint.w), depth: mid(cls.footprint.d), floors: cls.floors[0], roof: cls.roofs[0] }
}

export const STYLE_LABELS: Record<BuildingStyle, Trilingual> = {
  wuxia: { zh: '武侠', en: 'Wuxia', ja: '武侠' }, forest: { zh: '森林', en: 'Forest', ja: '森' }, city: { zh: '城市', en: 'City', ja: '都市' },
  desert: { zh: '沙漠', en: 'Desert', ja: '砂漠' }, wasteland: { zh: '废土', en: 'Wasteland', ja: '荒廃地' }, mixed: { zh: '多风格', en: 'Mixed', ja: 'ミックス' },
}
export const CATEGORY_LABELS: Record<BuildingCategory, Trilingual> = {
  dwelling: { zh: '民居宅院', en: 'Dwellings', ja: '住居' }, inn: { zh: '旅馆酒馆', en: 'Inns & taverns', ja: '宿・酒場' },
  shop: { zh: '商铺集市', en: 'Shops & markets', ja: '店・市場' }, sacred: { zh: '寺观圣所', en: 'Temples & sanctuaries', ja: '寺社・聖堂' },
  workshop: { zh: '工坊', en: 'Workshops', ja: '工房' }, civic: { zh: '亭台公共', en: 'Pavilions & civic', ja: '公共・亭' },
  defense: { zh: '城防', en: 'Defences', ja: '防衛' }, bridge: { zh: '桥梁', en: 'Bridges', ja: '橋' }, water: { zh: '水利', en: 'Waterworks', ja: '水利' },
}
export const ROOF_LABELS: Record<RoofKind | 'auto', Trilingual> = {
  auto: { zh: '自动', en: 'Class default', ja: '自動' }, xieshan: { zh: '歇山', en: 'Hip-and-gable (xieshan)', ja: '入母屋' },
  wudian: { zh: '庑殿', en: 'Hip (wudian)', ja: '寄棟' }, cuanjian: { zh: '攒尖', en: 'Pyramidal (cuanjian)', ja: '宝形' },
  yingshan: { zh: '硬山', en: 'Flush gable (yingshan)', ja: '硬山' }, gable: { zh: '悬山双坡', en: 'Overhanging gable', ja: '切妻' },
  flat: { zh: '平顶', en: 'Flat', ja: '陸屋根' }, shed: { zh: '单坡', en: 'Shed', ja: '片流れ' }, dome: { zh: '穹顶', en: 'Dome', ja: 'ドーム' },
  vault: { zh: '拱顶', en: 'Barrel vault', ja: 'ヴォールト' },
}
export const VARIANT_LABELS: readonly Trilingual[] = [
  { zh: '标准', en: 'Standard', ja: '標準' }, { zh: '华丽', en: 'Grand', ja: '豪華' }, { zh: '朴素', en: 'Humble', ja: '素朴' },
  { zh: '沧桑', en: 'Weathered', ja: '古びた' }, { zh: '节庆', en: 'Festive', ja: '祭り' },
]
const FESTIVE_ACCENT = '#b8322a'
const round2 = (n: number) => Math.round(n * 100) / 100

type Palette = Pick<BuildParams, 'wall' | 'tile' | 'trim' | 'accent'>
const ALT_PALETTES: Record<BuildingStyle, [Palette, Palette]> = {
  wuxia: [{ wall: '#f0e6cf', tile: '#3b4654', trim: '#a1291f', accent: '#2d6670' }, { wall: '#c9b08c', tile: '#5c5b55', trim: '#6c4a35', accent: '#5f6f58' }],
  forest: [{ wall: '#e6cfa3', tile: '#3d5a7a', trim: '#4f3a2c', accent: '#b8862f' }, { wall: '#b7a27e', tile: '#5d6a4a', trim: '#5a4636', accent: '#7d5a3a' }],
  city: [{ wall: '#d8cfc0', tile: '#3d4350', trim: '#2b313c', accent: '#2f6f9f' }, { wall: '#a9a397', tile: '#6b6e73', trim: '#55585e', accent: '#8a5a44' }],
  desert: [{ wall: '#efd9b1', tile: '#2f7f93', trim: '#7a4b31', accent: '#c58b2e' }, { wall: '#c9a978', tile: '#b9976a', trim: '#6b4a33', accent: '#8f6a45' }],
  wasteland: [{ wall: '#7c8576', tile: '#5a6b72', trim: '#2f2f2c', accent: '#d26b2c' }, { wall: '#6f665c', tile: '#7a3b26', trim: '#3a332d', accent: '#9b8a5a' }],
  mixed: [{ wall: '#e3d6bd', tile: '#3f5f6b', trim: '#3c3a46', accent: '#b0703a' }, { wall: '#bfb39d', tile: '#7b5a4c', trim: '#565260', accent: '#6c8a54' }],
}

export type BuildingPreset = {
  id: string; style: BuildingStyle; classId: string; category: BuildingCategory; variant: number
  /** Seasonal or time-of-day look laid over the variant; 'classic' for the five core variants. */
  look: PresetLook
  names: Trilingual; params: BuildParams; search: string
}

function variantParams(cls: BuildingClass, variant: number): BuildParams {
  const base = classBaseParams(cls)
  if (variant === 0) return base
  const [grand, humble] = ALT_PALETTES[cls.style]
  if (variant === 1) {
    const chinese = cls.style === 'wuxia' && ['dwelling', 'inn', 'sacred', 'shop'].includes(cls.category)
    return {
      ...base, ...grand, width: cls.footprint.w[1], depth: cls.footprint.d[1], floors: cls.floors[1], lanterns: true,
      doubleEave: base.doubleEave || chinese, eaveCurve: cls.style === 'wuxia' ? Math.min(1, base.eaveCurve + 0.25) : base.eaveCurve,
      roof: cls.roofs[cls.roofs.length > 1 ? 1 : 0],
    }
  }
  if (variant === 2) return {
    ...base, ...humble, width: cls.footprint.w[0], depth: cls.footprint.d[0], floors: cls.floors[0], sign: false, lanterns: false,
    doubleEave: false, balcony: base.balcony && cls.floors[0] > 1, plinth: Math.round(Math.max(0.15, base.plinth * 0.6) * 100) / 100,
  }
  if (variant === 3) return {
    ...base, wall: shade(humble.wall, -0.12), tile: shade(humble.tile, -0.1), trim: shade(humble.trim, -0.15), accent: shade(humble.accent, -0.2),
    roofPitch: round2(Math.max(0.2, base.roofPitch * 0.85)), eaveCurve: round2(base.eaveCurve * 0.6), windows: Math.max(0, base.windows - 1),
    lanterns: false, sign: false, roof: cls.roofs[cls.roofs.length - 1],
  }
  return {
    ...base, ...grand, accent: FESTIVE_ACCENT, lanterns: true, sign: true, floors: Math.min(cls.floors[1], cls.floors[0] + 1),
    eaveCurve: cls.style === 'wuxia' ? round2(Math.min(1, base.eaveCurve + 0.15)) : base.eaveCurve,
  }
}

const label = (t: Trilingual) => `${t.zh} ${t.en} ${t.ja}`

function searchText(cls: BuildingClass, p: BuildParams, variant: number, look: PresetLook): string {
  const flags = [
    p.balcony && 'balcony 阳台 バルコニー', p.lanterns && 'lantern 灯笼 提灯', p.doubleEave && 'double eave 重檐',
    p.sign && 'sign signboard 招牌 匾额 看板', p.columns && 'columns 柱', p.chimney && 'chimney 烟囱 煙突',
  ].filter(Boolean).join(' ')
  return [label(cls.names), label(VARIANT_LABELS[variant]), label(CATEGORY_LABELS[cls.category]), label(STYLE_LABELS[cls.style]),
    label(ROOF_LABELS[p.roof]), `${p.floors}f ${p.floors} floors ${p.floors}层 ${p.floors}階`, flags, cls.tags ?? '', cls.id,
    label(LOOK_LABELS[look]), LOOK_KEYWORDS[look]].join(' ').toLowerCase()
}

function preset(cls: BuildingClass, variant: number, look: PresetLook, params: BuildParams): BuildingPreset {
  const v = VARIANT_LABELS[variant], t = LOOK_LABELS[look], classic = look === 'classic'
  return {
    id: classic ? `${cls.id}:${variant}` : `${cls.id}:${variant}:${look}`, style: cls.style, classId: cls.id, category: cls.category, variant, look, params,
    names: classic ? { zh: `${cls.names.zh}·${v.zh}`, en: `${cls.names.en} · ${v.en}`, ja: `${cls.names.ja}・${v.ja}` }
      : { zh: `${cls.names.zh}·${v.zh}·${t.zh}`, en: `${cls.names.en} · ${v.en} · ${t.en}`, ja: `${cls.names.ja}・${v.ja}・${t.ja}` },
    search: searchText(cls, params, variant, look),
  }
}

const CORE_PRESETS: readonly BuildingPreset[] = BUILDING_CLASSES.flatMap(cls => VARIANT_LABELS.map((_, variant) => preset(cls, variant, 'classic', variantParams(cls, variant))))

/**
 * Original preset catalogue: every class in five variants (standard, grand, humble, weathered, festive), first in
 * their classic look (ids `<class>:<variant>`), then each again in the spring, autumn, winter and dusk looks
 * (ids `<class>:<variant>:<look>`), so 25 presets per class.
 */
export const BUILDING_PRESETS: readonly BuildingPreset[] = [
  ...CORE_PRESETS,
  ...PRESET_THEMES.flatMap(theme => CORE_PRESETS.map(core => preset(getClass(core.classId)!, core.variant, theme, themedParams(core.params, theme)))),
]

export type PresetFilter = {
  query?: string; style?: BuildingStyle | 'all'; category?: BuildingCategory | 'all'; look?: PresetLook | 'all'; favourites?: ReadonlySet<string> | null
}

/** Filters presets by style, category, look, favourites and every whitespace-separated query term. */
export function searchPresets(presets: readonly BuildingPreset[], filter: PresetFilter): BuildingPreset[] {
  const terms = (filter.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return presets.filter(p => (!filter.style || filter.style === 'all' || p.style === filter.style) &&
    (!filter.category || filter.category === 'all' || p.category === filter.category) &&
    (!filter.look || filter.look === 'all' || p.look === filter.look) &&
    (!filter.favourites || filter.favourites.has(p.id)) &&
    terms.every(term => p.search.includes(term)))
}

/** Applies a preset (and its style) to a recipe while keeping the town settings (layout, seed, count, centre, enclosure, lighting). */
export function applyPreset(recipe: BuildingRecipe, preset: BuildingPreset): BuildingRecipe {
  return { ...recipe, ...preset.params, classId: preset.classId, style: preset.style }
}
