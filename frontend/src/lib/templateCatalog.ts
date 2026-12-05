import type { Lang } from '../i18n/locales'
import { TEMPLATE_DATA } from './templateCatalogData'

export type L10n = Readonly<Record<Lang, string>>

export const ASPECT_RATIOS = ['auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9'] as const
export type AspectRatio = typeof ASPECT_RATIOS[number]

export type TemplateGroup =
  | 'rpgmaker'
  | 'character'
  | 'monster'
  | 'fullChar'
  | 'community'
  | 'portrait'
  | 'threeKingdoms'
  | 'scene'

/** One outlined area of a locally drawn layout guide, measured in guide cells. */
export interface GuideRegion {
  col: number
  row: number
  cols: number
  rows: number
  label: string
}

/** Original layout guide drawn in the browser when no publisher sample is used. */
export interface LayoutGuideSpec {
  cols: number
  rows: number
  cellW: number
  cellH: number
  rowLabels?: readonly string[]
  regions?: readonly GuideRegion[]
}

export interface TemplateVariant {
  id: string
  label: L10n
  /** File names under https://frameronin.com/base/, fetched only at runtime. */
  publisherSamples: readonly string[]
  /** Extra sentence for the prompt, e.g. body type. */
  note?: string
}

export interface TemplateWorkflowLink {
  presetId: string
  autoRun: boolean
  /** Show the processed sheet as the main result and keep the original secondary. */
  returnProcessed?: boolean
  /** Hide the generated original once processed outputs exist. */
  hideGenerated?: boolean
}

export interface PromptOnlyScene {
  prefix: string
  placeholder: L10n
}

export interface ApiTemplate {
  id: string
  group: TemplateGroup
  title: L10n
  geminiUrl?: string
  /** Default subject when the user leaves the description empty. */
  subject: string
  /** Layout text matching the local guide. */
  layout: string
  guide?: LayoutGuideSpec
  publisherSamples?: readonly string[]
  variants?: { label: L10n; options: readonly TemplateVariant[] }
  workflow?: TemplateWorkflowLink
  defaultAspectRatio?: AspectRatio
  promptOnly?: PromptOnlyScene
  /** Replaces the empty-hands rule, e.g. a shooter that must keep its weapon. */
  handheld?: string
  noRoleImage?: boolean
  kind?: 'sheet' | 'portrait' | 'illustration'
  /** Publisher preview image (frameronin.com), shown only on request. */
  publisherPreview?: string
}

export const TEMPLATE_GROUPS: readonly { id: TemplateGroup; title: L10n }[] = [
  { id: 'rpgmaker', title: { en: 'RPG Maker walkers', zh: 'RPG Maker 行走图', ja: 'RPGツクール歩行グラ' } },
  { id: 'character', title: { en: 'Standard characters', zh: '常规角色', ja: '標準キャラクター' } },
  { id: 'fullChar', title: { en: 'Full character actions', zh: '全人物动作', ja: 'キャラクター全アクション' } },
  { id: 'monster', title: { en: 'Monsters and animals', zh: '怪物与动物', ja: 'モンスターと動物' } },
  { id: 'portrait', title: { en: 'Portraits and illustrations', zh: '头像与立绘', ja: '顔グラと立ち絵' } },
  { id: 'threeKingdoms', title: { en: 'Three Kingdoms', zh: '三国风', ja: '三国志風' } },
  { id: 'community', title: { en: 'Community presets', zh: '大杂烩预设', ja: 'コミュニティプリセット' } },
  { id: 'scene', title: { en: 'Scenes (prompt only)', zh: '场景（仅提示词）', ja: 'シーン（プロンプトのみ）' } },
]

export const API_TEMPLATES: readonly ApiTemplate[] = TEMPLATE_DATA

export function findTemplate(id: string | undefined): ApiTemplate | undefined {
  return id ? API_TEMPLATES.find(template => template.id === id) : undefined
}

export function findTemplateByGeminiUrl(url: string): ApiTemplate | undefined {
  return API_TEMPLATES.find(template => template.geminiUrl === url)
}

export function templateVariant(template: ApiTemplate, variantId: string): TemplateVariant | undefined {
  const options = template.variants?.options
  return options?.find(option => option.id === variantId) ?? options?.[0]
}

/** Publisher sample names for the chosen variant (empty when the template has none). */
export function templatePublisherSamples(template: ApiTemplate, variantId: string): readonly string[] {
  return templateVariant(template, variantId)?.publisherSamples ?? template.publisherSamples ?? []
}
