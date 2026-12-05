// In-world text for fanAIworld (action labels, events, context words) in zh/en/ja.
// UI chrome strings live next to the components in fanWorldUiCopy.ts.
import type { FanActionType, FanKiller, FanLang, FanMood, FanWeather } from './types'

export type FanArea = 'town' | 'outskirts' | 'wilderness' | 'shore' | 'foothills' | 'monsterCamp' | 'camp'
export type FanTimeOfDay = 'dawn' | 'day' | 'dusk' | 'night'
export type FanSafety = 'safe' | 'caution' | 'danger'
export type FanDirection = 'north' | 'south' | 'east' | 'west'
export type FanTargetKind = 'tree' | 'herbs' | 'monster' | 'boss' | 'medkit'

export interface FanGameText {
  actions: Record<FanActionType, string>
  targets: Record<FanTargetKind, string>
  moods: Record<FanMood, string>
  areas: Record<FanArea, string>
  weather: Record<FanWeather, string>
  time: Record<FanTimeOfDay, string>
  safety: Record<FanSafety, string>
  directions: Record<FanDirection, string>
  killers: Record<FanKiller, string>
  landmarks: { town: string; hut: string; camp: string; water: string }
  events: {
    level: string; kill: string; gear: string; trade: string; pact: string; deliver: string
    down: string; eliminated: string; brStart: string; brWinner: string; brPlayerOut: string
  }
  memories: {
    sawThreat: string; chopped: string; herbs: string; talked: string; bitten: string; delivered: string
    decided: string; traded: string; pact: string; healed: string; player: string; leveled: string
  }
  ruleReasons: Record<FanActionType, string>
  playerName: string
  /** Shown as the current action while the NPC talks with the player. */
  talking: string
}

const zh: FanGameText = {
  actions: {
    wander: '四处走走', hold: '原地待命', patrol: '在住处附近巡视', gather_wood: '砍伐{target}',
    deliver_wood: '把 {n} 份木材送回小镇', gather_herbs: '在{target}采草药', hail: '向 {target} 打招呼',
    trade: '与 {target} 交换物资', pact: '与 {target} 结盟同行', follow_ally: '与盟友 {target} 同行',
    attack_monster: '攻击{target}', attack_boss: '挑战{target}', flee: '远离危险', rest_village: '回小镇补血休整',
    level_up: '修炼升到 Lv.{n}', br_rush_center: '冲进安全区', br_skirt_inside: '贴着安全区边缘移动',
    br_seek_medkit: '拾取{target}', br_use_medkit: '使用医药包',
  },
  targets: { tree: '一棵树', herbs: '草药丛', monster: '野怪', boss: '首领野怪', medkit: '医药包' },
  moods: { calm: '平静', cheerful: '愉快', focused: '专注', wary: '警惕', afraid: '害怕', tired: '疲惫', proud: '得意' },
  areas: { town: '小镇', outskirts: '小镇郊外', wilderness: '荒野', shore: '水边', foothills: '山脚', monsterCamp: '兽人小屋附近', camp: '出发营地' },
  weather: { snow: '小雪', petal: '樱花风', leaf: '落叶纷飞' },
  time: { dawn: '清晨', day: '白天', dusk: '黄昏', night: '夜晚' },
  safety: { safe: '安全', caution: '需警惕', danger: '危险' },
  directions: { north: '北', south: '南', east: '东', west: '西' },
  killers: { poison: '毒圈', monster: '野怪', boss: '首领野怪' },
  landmarks: { town: '小镇（{d} 米，{dir}）', hut: '兽人小屋（{d} 米，{dir}）', camp: '出发营地（{d} 米）', water: '水域（{d} 米，{dir}）' },
  events: {
    level: '{name} 升到了 Lv.{n}。', kill: '{name} 击败了{target}。', gear: '{name} 从首领身上拿到了首领装备。',
    trade: '{a} 与 {b} 交换了物资。', pact: '{a} 与 {b} 结盟同行。', deliver: '{name} 把 {n} 份木材送到小镇（库存 {stock}）。',
    down: '{name} 被{killer}击倒，将回小镇休养。', eliminated: '{name} 被{killer}击杀，剩余 NPC {n}。',
    brStart: '大逃杀开始，{n} 名 NPC 参赛。', brWinner: '游戏结束，胜利者 {name}。', brPlayerOut: '你被{killer}淘汰了。',
  },
  memories: {
    sawThreat: '在附近看到{target}', chopped: '砍了木头', herbs: '采到了草药', talked: '和 {name} 聊了几句',
    bitten: '被{target}咬了一口', delivered: '把木材送回了小镇', decided: '决定：{label}', traded: '和 {name} 做了交易',
    pact: '和 {name} 结成同盟', healed: '在小镇恢复了体力', player: '旅行者对我说：{text}', leveled: '升到了 Lv.{n}',
  },
  ruleReasons: {
    wander: '附近没什么急事，随便看看', hold: '先观察一下周围', patrol: '照看自己的地盘', gather_wood: '小镇需要木材',
    deliver_wood: '背包里的木材够多了', gather_herbs: '草药能换钱也能疗伤', hail: '想和附近的人打个招呼',
    trade: '互通有无对双方都好', pact: '结伴更安全', follow_ally: '跟紧盟友', attack_monster: '有把握击退野怪',
    attack_boss: '想挑战首领拿装备', flee: '血量不够，先躲开威胁', rest_village: '需要回镇上养伤',
    level_up: '经验足够，可以修炼升级', br_rush_center: '毒圈在缩，必须进圈', br_skirt_inside: '在圈边观望更稳妥',
    br_seek_medkit: '医药包能救命', br_use_medkit: '血量偏低，赶紧用药',
  },
  playerName: '旅行者',
  talking: '正在和旅行者交谈',
}

const en: FanGameText = {
  actions: {
    wander: 'Wander around', hold: 'Hold position', patrol: 'Patrol near home', gather_wood: 'Chop {target}',
    deliver_wood: 'Deliver {n} wood to town', gather_herbs: 'Gather herbs at {target}', hail: 'Hail {target}',
    trade: 'Trade goods with {target}', pact: 'Form a pact with {target}', follow_ally: 'Travel with ally {target}',
    attack_monster: 'Attack {target}', attack_boss: 'Challenge {target}', flee: 'Flee from danger', rest_village: 'Return to town to heal',
    level_up: 'Train to reach Lv.{n}', br_rush_center: 'Run into the safe zone', br_skirt_inside: 'Hold the safe zone edge',
    br_seek_medkit: 'Pick up {target}', br_use_medkit: 'Use a medkit',
  },
  targets: { tree: 'a tree', herbs: 'a herb patch', monster: 'a monster', boss: 'a boss monster', medkit: 'a medkit' },
  moods: { calm: 'calm', cheerful: 'cheerful', focused: 'focused', wary: 'wary', afraid: 'afraid', tired: 'tired', proud: 'proud' },
  areas: { town: 'Town', outskirts: 'Town outskirts', wilderness: 'Wilderness', shore: 'Shore', foothills: 'Foothills', monsterCamp: 'Near a monster hut', camp: 'Starting camp' },
  weather: { snow: 'light snow', petal: 'blossom wind', leaf: 'falling leaves' },
  time: { dawn: 'dawn', day: 'day', dusk: 'dusk', night: 'night' },
  safety: { safe: 'safe', caution: 'caution', danger: 'danger' },
  directions: { north: 'north', south: 'south', east: 'east', west: 'west' },
  killers: { poison: 'the zone', monster: 'a monster', boss: 'a boss monster' },
  landmarks: { town: 'Town ({d} m {dir})', hut: 'Monster hut ({d} m {dir})', camp: 'Starting camp ({d} m)', water: 'Water ({d} m {dir})' },
  events: {
    level: '{name} reached Lv.{n}.', kill: '{name} defeated {target}.', gear: '{name} took boss gear from the fallen boss.',
    trade: '{a} and {b} traded goods.', pact: '{a} and {b} formed a pact.', deliver: '{name} delivered {n} wood to town (stock {stock}).',
    down: '{name} was knocked out by {killer} and will recover in town.', eliminated: '{name} was eliminated by {killer}. NPCs alive: {n}.',
    brStart: 'Battle royale started with {n} NPCs.', brWinner: 'Match over. Winner: {name}.', brPlayerOut: 'You were eliminated by {killer}.',
  },
  memories: {
    sawThreat: 'Saw {target} nearby', chopped: 'Chopped some wood', herbs: 'Picked herbs', talked: 'Chatted with {name}',
    bitten: 'Was bitten by {target}', delivered: 'Delivered wood to town', decided: 'Decided: {label}', traded: 'Traded with {name}',
    pact: 'Formed a pact with {name}', healed: 'Recovered in town', player: 'The traveler said: {text}', leveled: 'Reached Lv.{n}',
  },
  ruleReasons: {
    wander: 'Nothing urgent nearby, looking around', hold: 'Watching the surroundings first', patrol: 'Keeping an eye on my area',
    gather_wood: 'The town needs timber', deliver_wood: 'My pack is full of wood', gather_herbs: 'Herbs sell well and heal',
    hail: 'Want to greet someone nearby', trade: 'A swap helps us both', pact: 'Safer in company', follow_ally: 'Staying with my ally',
    attack_monster: 'I can drive that monster off', attack_boss: 'Boss gear is worth the risk', flee: 'Too hurt, getting away',
    rest_village: 'Need to heal in town', level_up: 'Enough experience to train', br_rush_center: 'The zone is closing, get inside',
    br_skirt_inside: 'Watching from the zone edge', br_seek_medkit: 'A medkit could save me', br_use_medkit: 'HP is low, heal now',
  },
  playerName: 'Traveler',
  talking: 'Talking with the traveler',
}

const ja: FanGameText = {
  actions: {
    wander: 'あたりを歩く', hold: 'その場で待機', patrol: '持ち場の周りを巡回', gather_wood: '{target}を伐る',
    deliver_wood: '木材 {n} 個を町へ届ける', gather_herbs: '{target}で薬草を摘む', hail: '{target} に声をかける',
    trade: '{target} と物々交換', pact: '{target} と同盟を結ぶ', follow_ally: '仲間の {target} と行動',
    attack_monster: '{target}を攻撃', attack_boss: '{target}に挑む', flee: '危険から逃げる', rest_village: '町に戻って休む',
    level_up: '鍛錬して Lv.{n} へ', br_rush_center: '安全圏へ走る', br_skirt_inside: '安全圏の縁で待つ',
    br_seek_medkit: '{target}を拾う', br_use_medkit: '救急キットを使う',
  },
  targets: { tree: '木', herbs: '薬草の茂み', monster: 'モンスター', boss: 'ボスモンスター', medkit: '救急キット' },
  moods: { calm: '落ち着き', cheerful: '上機嫌', focused: '集中', wary: '警戒', afraid: '恐怖', tired: '疲労', proud: '得意' },
  areas: { town: '町', outskirts: '町はずれ', wilderness: '荒野', shore: '水辺', foothills: '山のふもと', monsterCamp: 'モンスター小屋の近く', camp: '出発キャンプ' },
  weather: { snow: '小雪', petal: '花吹雪', leaf: '落ち葉' },
  time: { dawn: '早朝', day: '昼', dusk: '夕方', night: '夜' },
  safety: { safe: '安全', caution: '注意', danger: '危険' },
  directions: { north: '北', south: '南', east: '東', west: '西' },
  killers: { poison: '収縮エリア', monster: 'モンスター', boss: 'ボス' },
  landmarks: { town: '町（{d} m・{dir}）', hut: 'モンスター小屋（{d} m・{dir}）', camp: '出発キャンプ（{d} m）', water: '水辺（{d} m・{dir}）' },
  events: {
    level: '{name} は Lv.{n} になった。', kill: '{name} は{target}を倒した。', gear: '{name} はボスの装備を手に入れた。',
    trade: '{a} と {b} が物々交換した。', pact: '{a} と {b} が同盟を結んだ。', deliver: '{name} が木材 {n} 個を町へ届けた（在庫 {stock}）。',
    down: '{name} は{killer}に倒され、町で療養する。', eliminated: '{name} は{killer}に倒された。生存 NPC {n}。',
    brStart: 'バトルロイヤル開始。参加 NPC {n} 人。', brWinner: '試合終了。勝者：{name}。', brPlayerOut: 'あなたは{killer}に倒された。',
  },
  memories: {
    sawThreat: '近くで{target}を見た', chopped: '木を伐った', herbs: '薬草を摘んだ', talked: '{name} と話した',
    bitten: '{target}に噛まれた', delivered: '町へ木材を届けた', decided: '決定：{label}', traded: '{name} と取引した',
    pact: '{name} と同盟を結んだ', healed: '町で回復した', player: '旅人の言葉：{text}', leveled: 'Lv.{n} になった',
  },
  ruleReasons: {
    wander: '急ぎの用はない。見て回る', hold: 'まず周囲を観察する', patrol: '持ち場を見張る', gather_wood: '町は木材が必要だ',
    deliver_wood: '荷物が木材でいっぱい', gather_herbs: '薬草は売れるし傷にも効く', hail: '近くの人に挨拶したい',
    trade: '交換すれば互いに得だ', pact: '一緒の方が安全', follow_ally: '仲間から離れない', attack_monster: 'あのモンスターなら倒せる',
    attack_boss: 'ボスの装備を狙う', flee: '傷が深い、離れよう', rest_village: '町で傷を癒やす', level_up: '経験が貯まった、鍛錬する',
    br_rush_center: 'エリアが縮む、中へ', br_skirt_inside: '縁で様子を見る', br_seek_medkit: '救急キットが命綱', br_use_medkit: 'HP が低い、回復する',
  },
  playerName: '旅人',
  talking: '旅人と話している',
}

export const FAN_GAME_TEXT: Record<FanLang, FanGameText> = { zh, en, ja }

/** Replaces {key} placeholders; unknown keys stay visible so mistakes are noticed. */
export function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match))
}
