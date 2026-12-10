import type { Lang } from '../../i18n/locales'

/**
 * Recipes of the Sample Library: what was asked of each studio, so the library can show the request next to the
 * image it produced. `scripts/generate-samples.mjs` runs them through the studios' own prompts and clean-up.
 */
export interface CharacterRecipe {
  id: string
  kind: 'character'
  names: Record<Lang, string>
  /** The description as typed into Character Studio. */
  description: string
  /** Catalogue action IDs in catalogue order, drawn with their default frame counts. */
  actions: readonly string[]
  /** "No weapons — cast spells instead". */
  caster?: boolean
}

export type SampleRecipe = CharacterRecipe

export const SAMPLE_RECIPES: readonly SampleRecipe[] = [
  {
    id: 'knight-movement', kind: 'character',
    names: { en: 'Knight · idle and walk, three directions', zh: '骑士 · 待机与行走（三方向）', ja: '騎士・待機と歩行（3 方向）' },
    description: 'a young knight in polished steel plate armour with a crimson cape, short brown hair and a blue tabard with a gold lion crest',
    actions: ['a001', 'a002', 'a003', 'a004', 'a005', 'a006'],
  },
  {
    id: 'ranger-bow', kind: 'character',
    names: { en: 'Ranger · bow, three directions', zh: '游侠 · 弓箭（三方向）', ja: 'レンジャー・弓（3 方向）' },
    description: 'a forest ranger with a green hooded cloak, an auburn braid, leather bracers and a quiver of arrows on the back',
    actions: ['a501', 'a502', 'a503', 'a504'],
  },
  {
    id: 'fire-mage-spells', kind: 'character', caster: true,
    names: { en: 'Fire mage · spell casting, three directions', zh: '火焰法师 · 施法（三方向）', ja: '炎の魔導士・詠唱（3 方向）' },
    description: 'a fire mage in a deep red robe with gold trim, a wide pointed hat and long silver hair',
    actions: ['a801', 'a802', 'a803', 'a804'],
  },
  {
    id: 'rogue-dagger', kind: 'character',
    names: { en: 'Rogue · dagger and dodge', zh: '盗贼 · 短剑与闪避', ja: '盗賊・短剣と回避' },
    description: 'a nimble rogue in a dark teal hooded tunic with a purple scarf, leather belt pouches and soft boots',
    actions: ['a018', 'a201', 'a202', 'a206'],
  },
  {
    id: 'villager-everyday', kind: 'character',
    names: { en: 'Villager · everyday emotes', zh: '村民 · 日常表情动作', ja: '村人・日常のしぐさ' },
    description: 'a cheerful village girl with a straw hat, blonde twin braids, a yellow dress and a white apron',
    actions: ['a020', 'a021', 'a028', 'a702'],
  },
  {
    id: 'barbarian-axe', kind: 'character',
    names: { en: 'Barbarian · axe and defeat', zh: '野蛮人 · 斧与阵亡', ja: 'バーバリアン・斧と敗北' },
    description: 'a burly barbarian with a wild red beard, a fur shoulder mantle, bare arms with blue war paint and a horned helm',
    actions: ['a022', 'a401', 'a402', 'a405'],
  },
  {
    id: 'guard-spear', kind: 'character',
    names: { en: 'Town guard · spear and guard', zh: '城镇卫兵 · 长枪与防御', ja: '衛兵・槍と防御' },
    description: 'a town guard in a blue and white surcoat over chain mail with an open-faced steel helmet',
    actions: ['a015', 'a301', 'a302', 'a307'],
  },
  {
    id: 'cleric-staff', kind: 'character',
    names: { en: 'Cleric · staff and healing', zh: '牧师 · 法杖与治疗', ja: '僧侶・杖と回復' },
    description: 'a gentle cleric in white and gold robes with a hooded mantle, long black hair and a sun pendant',
    actions: ['a601', 'a602', 'a603', 'a607'],
  },
  {
    id: 'swordswoman-combo', kind: 'character',
    names: { en: 'Swordswoman · slashes and combo', zh: '女剑士 · 斩击与连击', ja: '女剣士・斬撃とコンボ' },
    description: 'a wandering swordswoman with a long red ponytail, a blue travel coat, a white scarf and brown boots',
    actions: ['a101', 'a102', 'a105', 'a110'],
  },
  {
    id: 'scout-running', kind: 'character',
    names: { en: 'Scout · running, straight and diagonal', zh: '斥候 · 奔跑（正向与斜向）', ja: '斥候・走り（正面と斜め）' },
    description: 'a desert scout with a tan headscarf, brass goggles, a sand-coloured poncho and a leather satchel',
    actions: ['a007', 'a008', 'a009', 'm212', 'm213', 'm214'],
  },
  {
    id: 'squire-diagonal', kind: 'character',
    names: { en: 'Squire · idle and walk, three-quarter views', zh: '侍从 · 待机与行走（斜向）', ja: '従者・待機と歩行（斜め）' },
    description: 'a young squire with a green feathered cap, a brown leather jerkin over a cream shirt, a short blue cloak and a satchel at the hip',
    actions: ['a029', 'a030', 'a031', 'm214'],
  },
  {
    id: 'monk-unarmed', kind: 'character',
    names: { en: 'Monk · punch, kick, hurt and stunned', zh: '武僧 · 拳脚、受伤与眩晕', ja: '武僧・拳と蹴り、被弾と気絶' },
    description: 'a wandering monk with a shaved head, orange and white wrapped robes, wooden prayer beads and bandaged fists',
    actions: ['a012', 'a013', 'a023', 'a024'],
  },
  {
    id: 'explorer-traversal', kind: 'character',
    names: { en: 'Explorer · jump, push, pick up and climb', zh: '探险家 · 跳跃、推动、拾取与攀爬', ja: '探検家・ジャンプ、押す、拾う、登る' },
    description: 'a young explorer with a brown fedora, a khaki jacket, a red neckerchief, a backpack and a coiled rope',
    actions: ['a011', 'a025', 'a026', 'a027'],
  },
  {
    id: 'woodsman-work', kind: 'character',
    names: { en: 'Woodsman · fishing, mining, chopping and carrying', zh: '樵夫 · 钓鱼、挖矿、砍柴与搬运', ja: '木こり・釣り、採掘、薪割り、運搬' },
    description: 'a sturdy woodsman with a thick black moustache, a grey flat cap, a checked red shirt and brown overalls',
    actions: ['a705', 'a706', 'a707', 'a708'],
  },
  {
    id: 'frost-witch-spells', kind: 'character', caster: true,
    names: { en: 'Frost witch · channel, charge, area spell and summon', zh: '冰霜女巫 · 引导、蓄力、范围法术与召唤', ja: '氷の魔女・集中、溜め、範囲魔法、召喚' },
    description: 'a frost witch in a pale blue hooded robe with white fur trim, a silver circlet, short white hair and ice-blue gloves',
    actions: ['a805', 'a806', 'a809', 'a810'],
  },
  {
    id: 'bard-eight-directions', kind: 'character',
    names: { en: 'Bard · idle and walk, eight directions', zh: '吟游诗人 · 待机与行走（八方向）', ja: '吟遊詩人・待機と歩行（8 方向）' },
    description: 'a wandering bard with a wide-brimmed plum hat with a white plume, a teal coat with brass buttons, a lute slung across the back and tall brown boots',
    actions: ['a001', 'a002', 'a003', 'a004', 'a005', 'a006', 'a029', 'a030', 'a031', 'm214'],
  },
  {
    id: 'jester-emotes', kind: 'character',
    names: { en: 'Jester · bowing, shrugging, laughing and crying', zh: '小丑 · 鞠躬、耸肩、大笑与哭泣', ja: '道化師・お辞儀、肩すくめ、大笑い、泣く' },
    description: 'a court jester in a red and yellow diamond-patterned tunic with a two-pointed bell cap, a white ruff collar and curled-toe shoes',
    actions: ['a701', 'a712', 'a713', 'a714'],
  },
  {
    id: 'duelist-sword', kind: 'character',
    names: { en: 'Duelist · knocked down, spin slash, block and dash strike', zh: '决斗者 · 倒地、回旋斩、格挡与冲刺斩', ja: '決闘者・ダウン、回転斬り、受け、突進斬り' },
    description: 'a dashing duelist with a black wide-brimmed hat with a red feather, a white shirt under a dark green vest, black gloves and tall boots',
    actions: ['a014', 'a106', 'a107', 'a108'],
  },
  {
    id: 'skirmisher-javelin', kind: 'character',
    names: { en: 'Skirmisher · spear sweep, charge, javelin throw and twirl', zh: '散兵 · 横扫、冲锋、掷枪与舞枪', ja: '軽装兵・薙ぎ払い、突撃、槍投げ、槍回し' },
    description: 'a light skirmisher with a bronze crested helmet, a short white tunic with a red sash, bronze greaves and leather sandals',
    actions: ['a303', 'a304', 'a305', 'a306'],
  },
  {
    id: 'traveller-rest', kind: 'character',
    names: { en: 'Traveller · potion, sit, sleep and eat', zh: '旅人 · 喝药、坐下、睡觉与进食', ja: '旅人・ポーション、座る、眠る、食べる' },
    description: 'a young traveller with messy black hair, a grey-blue hooded cloak over a brown tunic, a bedroll strapped to the back and worn leather boots',
    actions: ['a016', 'a019', 'a703', 'a704'],
  },
  {
    id: 'huntress-bow', kind: 'character',
    names: { en: 'Huntress · crouch, rapid shots, high arc shot and backstep shot', zh: '女猎手 · 下蹲、连射、仰射与后跃射', ja: '女狩人・しゃがみ、連射、曲射、後退射ち' },
    description: 'a huntress with short dark hair under a wolf-pelt hood, a fur-trimmed brown leather jerkin over a moss-green tunic, a quiver on the back and soft hide boots',
    actions: ['a017', 'a505', 'a506', 'a507'],
  },
  {
    id: 'sage-meditation', kind: 'character',
    names: { en: 'Sage · meditate, hover and self buff', zh: '贤者 · 打坐、悬浮与自身增益', ja: '賢者・瞑想、浮遊、自己強化' },
    description: 'an elderly sage with a long white beard, a deep indigo robe embroidered with silver stars, a tall pointed hat and a rope belt',
    actions: ['a709', 'a716', 'a807'],
  },
  {
    id: 'islander-play', kind: 'character',
    names: { en: 'Islander · victory pose, point and swim', zh: '岛民 · 胜利姿势、指向与游泳', ja: '島の子・勝利ポーズ、指さし、泳ぐ' },
    description: 'a cheerful islander child with short sun-bleached hair, a flower garland around the neck, a sleeveless orange top, blue knee-length shorts and bare feet',
    actions: ['a710', 'a711', 'a715'],
  },
]

export const SAMPLE_RECIPES_BY_ID: ReadonlyMap<string, SampleRecipe> = new Map(SAMPLE_RECIPES.map(recipe => [recipe.id, recipe]))
