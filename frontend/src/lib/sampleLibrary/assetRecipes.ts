import type { Lang } from '../../i18n/locales'
import type { StudioKind } from '../assetStudio/types'

/**
 * Sample Library recipes for the Weapon, Object and Effect Studios: what was picked and typed, so the library can
 * show the request next to the sheet it produced. `scripts/generate-samples.mjs` runs them through the studios' own
 * batches, prompts and clean-up. Ids share one namespace with the character recipes (each names a folder).
 */
export interface AssetRecipe {
  id: string
  kind: StudioKind
  names: Record<Lang, string>
  /** The theme line as typed into the studio; empty leaves every entry to its own description. */
  theme: string
  /** Catalogue entry IDs in the order they are picked, drawn with their default frame counts. */
  entries: readonly string[]
  /** One of VIEWS[kind]; the studio's default when left out. */
  view?: string
  /** Weapons only: keep the weapons to scale with each other. */
  relative?: boolean
}

export const ASSET_RECIPES: readonly AssetRecipe[] = [
  {
    id: 'weapons-armoury-icons', kind: 'weapon',
    names: { en: 'Armoury · inventory icons', zh: '军械库 · 背包图标', ja: '武器庫・インベントリアイコン' },
    theme: 'well-kept steel with dark leather grips and brass fittings',
    entries: ['w0101', 'w0301', 'w0404', 'w0503', 'w0507', 'w0602', 'w0604', 'w0702', 'w0902'],
  },
  {
    id: 'weapons-elemental-upright', kind: 'weapon', view: 'upright', relative: true,
    names: { en: 'Elemental weapons · upright and to scale', zh: '元素武器 · 竖直且保持比例', ja: '属性武器・縦向き、大きさの比率を保つ' },
    theme: '',
    entries: ['w0109', 'w0110', 'w0111', 'w0112', 'w0310', 'w0410', 'w0411', 'w0904', 'w0905'],
  },
  {
    id: 'objects-tavern-room', kind: 'object',
    names: { en: 'Tavern room · map objects', zh: '酒馆房间 · 地图物件', ja: '酒場の部屋・マップオブジェクト' },
    theme: 'a cosy medieval tavern, warm oak and iron',
    entries: ['o0101', 'o0105', 'o0108', 'o0112', 'o0120', 'o0203', 'o0205', 'o0206', 'o0208'],
  },
  {
    id: 'objects-item-icons', kind: 'object',
    names: { en: 'Potions, food and treasure · item icons', zh: '药水、食物与财宝 · 物品图标', ja: 'ポーション・食べ物・財宝のアイテムアイコン' },
    theme: '',
    entries: ['o0301', 'o0302', 'o0401', 'o0403', 'o0407', 'o0501', 'o0505', 'o0511', 'o0512'],
  },
  {
    id: 'effects-elemental', kind: 'effect',
    names: { en: 'Slash, fire, ice and lightning', zh: '斩击、火、冰与雷', ja: '斬撃・炎・氷・雷' },
    theme: '',
    entries: ['e0101', 'e0302', 'e0401', 'e0501'],
  },
  {
    id: 'effects-light-and-dark', kind: 'effect',
    names: { en: 'Healing light and shadow · glowing and dark effects', zh: '治疗之光与暗影 · 发光与暗色特效', ja: '癒やしの光と影・光るエフェクトと暗いエフェクト' },
    theme: '',
    entries: ['e1301', 'e0903', 'e1001', 'e1007'],
  },
]

export const ASSET_RECIPES_BY_ID: ReadonlyMap<string, AssetRecipe> = new Map(ASSET_RECIPES.map(recipe => [recipe.id, recipe]))
