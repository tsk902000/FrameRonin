// Original built-in roster material for fanAIworld: roles, factions and name pools.
// None of this comes from the hosted product; it is written for the local fork.
import type { FanAccessory, FanActionType, FanHome, FanLang, FanTemperament } from './types'

type Local = Record<FanLang, string>

export interface FanRoleDef {
  id: string
  label: Local
  home: FanHome
  canTrade: boolean
  questGiver: boolean
  accessory: FanAccessory
  palette: { top: string; bottom: string; accent: string }
  temperament: FanTemperament
  skills: Local[]
  background: Local
  quest: { title: Local; objective: Local } | null
  /** Extra weight the rule brain gives these actions for this role. */
  bias: Partial<Record<FanActionType, number>>
}

const L = (en: string, zh: string, ja: string): Local => ({ en, zh, ja })
const T = (bravery: number, sociability: number, diligence: number, greed: number): FanTemperament => ({ bravery, sociability, diligence, greed })

export const FAN_ROLES: readonly FanRoleDef[] = [
  { id: 'camp_keeper', label: L('Camp keeper', '营地看守', 'キャンプ番'), home: 'camp', canTrade: true, questGiver: true, accessory: 'hat',
    palette: { top: '#7a4b2a', bottom: '#3d3a33', accent: '#d9a441' }, temperament: T(0.5, 0.8, 0.6, 0.3),
    skills: [L('Fire keeping', '守火', '火の番'), L('Road news', '路况消息', '街道の噂')],
    background: L('Keeps the fire burning at the roadside camp for {faction}.', '替{faction}看守路边营地的篝火。', '{faction}のために街道脇のキャンプの火を守っている。'),
    quest: { title: L('Dry firewood', '干柴', '乾いた薪'), objective: L('Bring 3 wood back to the camp fire.', '带 3 份木材回到营地篝火。', '薪を 3 個キャンプの焚き火へ持ち帰る。') },
    bias: { hold: 0.35, patrol: 0.3, hail: 0.15 } },
  { id: 'bard', label: L('Travelling bard', '游吟诗人', '吟遊詩人'), home: 'camp', canTrade: false, questGiver: false, accessory: 'lute',
    palette: { top: '#8c2f5a', bottom: '#2f3550', accent: '#f0c36a' }, temperament: T(0.3, 0.95, 0.3, 0.2),
    skills: [L('Ballads', '叙事歌', 'バラッド'), L('Rumours', '传闻', '噂話')],
    background: L('Collects stories along the roads and sings them for {faction}.', '沿路收集故事，为{faction}传唱。', '街道で物語を集め、{faction}のために歌う。'),
    quest: null, bias: { hail: 0.35, pact: 0.15, wander: 0.1 } },
  { id: 'innkeeper', label: L('Innkeeper', '旅店老板', '宿屋の主人'), home: 'town', canTrade: true, questGiver: true, accessory: 'apron',
    palette: { top: '#9a6b3f', bottom: '#4a3b2c', accent: '#f2eee5' }, temperament: T(0.3, 0.85, 0.7, 0.6),
    skills: [L('Brewing', '酿酒', '醸造'), L('Gossip', '八卦', '世間話')],
    background: L('Runs the warm inn in town and hears every traveller first.', '经营镇上的暖和旅店，总是最先听到旅人的消息。', '町の暖かな宿を営み、旅人の話を真っ先に聞く。'),
    quest: { title: L('Hearth wood', '炉火木柴', '暖炉の薪'), objective: L('Deliver 4 wood to the town stock.', '向小镇库存送 4 份木材。', '町の在庫に木材を 4 個届ける。') },
    bias: { hold: 0.3, trade: 0.25, patrol: 0.2 } },
  { id: 'smith', label: L('Blacksmith', '铁匠', '鍛冶屋'), home: 'town', canTrade: true, questGiver: true, accessory: 'apron',
    palette: { top: '#4b4f57', bottom: '#2b2b2b', accent: '#e06a2c' }, temperament: T(0.6, 0.4, 0.9, 0.5),
    skills: [L('Forging', '锻造', '鍛造'), L('Repairs', '修补', '修理')],
    background: L('Forges tools and blades for {faction} and pays well for boss trophies.', '为{faction}打造工具与刀剑，高价收购首领战利品。', '{faction}のために道具と刃物を打ち、ボスの戦利品を高く買う。'),
    quest: { title: L('Trophy steel', '战利品钢材', '戦利品の鋼'), objective: L('Defeat a boss monster and bring its gear.', '击败一只首领野怪并带回装备。', 'ボスモンスターを倒し装備を持ち帰る。') },
    bias: { trade: 0.2, patrol: 0.2, level_up: 0.15 } },
  { id: 'reeve', label: L('Town reeve', '镇长', '町長'), home: 'town', canTrade: false, questGiver: true, accessory: 'cane',
    palette: { top: '#2f4a7a', bottom: '#2a2a35', accent: '#d8c27a' }, temperament: T(0.4, 0.75, 0.6, 0.3),
    skills: [L('Order', '治理', '統治'), L('Ledger', '账簿', '帳簿')],
    background: L('Keeps the ledger of the town stores and worries about the roads.', '管着小镇仓库的账簿，总担心道路的安全。', '町の倉庫の帳簿を預かり、街道の安全を案じている。'),
    quest: { title: L('Clear the road', '清理道路', '街道の掃除'), objective: L('Defeat 2 monsters near the town.', '击败小镇附近的 2 只野怪。', '町の近くのモンスターを 2 体倒す。') },
    bias: { hold: 0.25, hail: 0.2, patrol: 0.25 } },
  { id: 'guard', label: L('Town guard', '镇卫兵', '町の衛兵'), home: 'town', canTrade: false, questGiver: false, accessory: 'helmet',
    palette: { top: '#5a6b7c', bottom: '#30363d', accent: '#b8402f' }, temperament: T(0.9, 0.4, 0.7, 0.2),
    skills: [L('Spear drill', '枪术', '槍術'), L('Night watch', '守夜', '夜警')],
    background: L('Patrols the fence line for {faction}.', '为{faction}沿着围栏巡逻。', '{faction}として柵沿いを巡回する。'),
    quest: null, bias: { attack_monster: 0.35, patrol: 0.3, attack_boss: 0.15 } },
  { id: 'herbalist', label: L('Herbalist', '草药师', '薬草師'), home: 'wild', canTrade: true, questGiver: true, accessory: 'satchel',
    palette: { top: '#4f7a3a', bottom: '#3b3a2a', accent: '#e9d27c' }, temperament: T(0.35, 0.6, 0.8, 0.4),
    skills: [L('Remedies', '配药', '調合'), L('Plant lore', '草木知识', '植物の知識')],
    background: L('Knows every herb patch between the town and the hills.', '熟悉小镇到山丘之间的每一片草药丛。', '町から丘までの薬草の茂みを知り尽くしている。'),
    quest: { title: L('Frost remedy', '御寒药方', '寒さの薬'), objective: L('Gather 3 bundles of herbs.', '采集 3 份草药。', '薬草を 3 束集める。') },
    bias: { gather_herbs: 0.45, trade: 0.15 } },
  { id: 'woodcutter', label: L('Woodcutter', '樵夫', '木こり'), home: 'wild', canTrade: true, questGiver: false, accessory: 'axe',
    palette: { top: '#a33b2f', bottom: '#3b3326', accent: '#c9c9c9' }, temperament: T(0.55, 0.45, 0.95, 0.5),
    skills: [L('Felling', '伐木', '伐採'), L('Hauling', '搬运', '運搬')],
    background: L('Fells timber for the town and hauls it in before dark.', '为小镇伐木，天黑前把木材运回去。', '町のために木を伐り、日暮れ前に運び込む。'),
    quest: null, bias: { gather_wood: 0.55, deliver_wood: 0.4 } },
  { id: 'hunter', label: L('Hunter', '猎人', '狩人'), home: 'wild', canTrade: true, questGiver: true, accessory: 'bow',
    palette: { top: '#5c4a2e', bottom: '#2f3a2a', accent: '#8fbf6a' }, temperament: T(0.85, 0.35, 0.6, 0.45),
    skills: [L('Archery', '箭术', '弓術'), L('Tracking', '追踪', '追跡')],
    background: L('Tracks monsters around the huts and sells the hides.', '在兽人小屋周围追踪野怪，卖掉兽皮。', '小屋の周りでモンスターを追い、皮を売る。'),
    quest: { title: L('Hut watch', '小屋侦察', '小屋の偵察'), objective: L('Scout a monster hut and report back.', '侦察一座兽人小屋并回来报告。', 'モンスター小屋を偵察して報告する。') },
    bias: { attack_monster: 0.4, attack_boss: 0.2, wander: 0.1 } },
  { id: 'peddler', label: L('Peddler', '行商', '行商人'), home: 'wild', canTrade: true, questGiver: false, accessory: 'satchel',
    palette: { top: '#c08a2b', bottom: '#4a3f30', accent: '#6fa0c9' }, temperament: T(0.35, 0.8, 0.5, 0.9),
    skills: [L('Haggling', '讨价还价', '値切り'), L('Appraisal', '鉴定', '目利き')],
    background: L('Walks the roads with a heavy pack for {faction}.', '背着沉重的货包为{faction}跑商。', '重い荷を背負い{faction}のために街道を歩く。'),
    quest: null, bias: { trade: 0.5, hail: 0.15, deliver_wood: 0.1 } },
  { id: 'scholar', label: L('Cartographer', '制图学者', '地図学者'), home: 'wild', canTrade: false, questGiver: true, accessory: 'hood',
    palette: { top: '#3f5d6b', bottom: '#2c2f38', accent: '#e8e1c7' }, temperament: T(0.4, 0.6, 0.75, 0.2),
    skills: [L('Surveying', '测绘', '測量'), L('Old scripts', '古文字', '古文字')],
    background: L('Maps the drifting coastline for {faction}.', '为{faction}绘制不断变化的海岸线。', '{faction}のために移ろう海岸線を地図にする。'),
    quest: { title: L('Far shore survey', '远岸测绘', '遠い岸の測量'), objective: L('Walk to the nearest shore and describe it.', '走到最近的水边并描述那里。', '最寄りの水辺へ行き様子を伝える。') },
    bias: { wander: 0.35, hail: 0.1 } },
  { id: 'adept', label: L('Apprentice mage', '见习法师', '見習い魔術師'), home: 'wild', canTrade: false, questGiver: false, accessory: 'staff',
    palette: { top: '#5b3f8c', bottom: '#2a2540', accent: '#7fd4e6' }, temperament: T(0.7, 0.5, 0.65, 0.3),
    skills: [L('Sparks', '火花术', '火花の術'), L('Wards', '护符', '結界')],
    background: L('Practises spells on monsters far from the town walls.', '在远离镇墙的地方拿野怪练习法术。', '町の柵から離れてモンスター相手に魔法を練習する。'),
    quest: null, bias: { attack_monster: 0.3, level_up: 0.25 } },
]

export const FAN_FACTIONS: readonly Local[] = [
  L('Frostmere Watch', '霜湖镇卫队', '霜湖の衛兵隊'),
  L('Cedar Road Guild', '杉道商队行会', '杉街道ギルド'),
  L('Lantern Scholars', '灯笼学社', '灯籠学舎'),
  L('Free Wanderers', '自由行者', '自由な旅人'),
  L('Grey Pine Lodge', '灰松伐木会', '灰松木こり組'),
  L('Hearthstone Shrine', '炉石社', '炉石の社'),
]

export const FAN_NAMES: Record<FanLang, readonly string[]> = {
  en: ['Ada', 'Bram', 'Cora', 'Dell', 'Edda', 'Finn', 'Gale', 'Hale', 'Iris', 'Jory', 'Kesta', 'Lio', 'Mara', 'Nils', 'Oona', 'Pell',
    'Quill', 'Rhea', 'Soren', 'Tamsin', 'Ulla', 'Vale', 'Wren', 'Yara', 'Zane', 'Arlo', 'Briar', 'Cass', 'Dune', 'Elm', 'Fern', 'Garr',
    'Hollis', 'Ivo', 'Juno', 'Kit', 'Lark', 'Moss', 'Nell', 'Orrin'],
  zh: ['阿岚', '柏舟', '采薇', '丁一', '尔雅', '方寸', '高歌', '寒江', '吉祥', '景行', '可期', '澜生', '墨白', '南星', '青禾', '平安',
    '秋水', '若谷', '山月', '听雪', '婉清', '小满', '云舒', '知秋', '子衿', '安澜', '北辰', '苍梧', '大川', '二丫', '飞白', '谷雨',
    '禾苗', '慧心', '金石', '九歌', '乐天', '明溪', '念慈', '星河'],
  ja: ['ハル', 'アオイ', 'レン', 'ミオ', 'ソラ', 'ユイ', 'カイ', 'ナギ', 'リク', 'サキ', 'トワ', 'ヒナ', 'ジン', 'ミナ', 'タク', 'ユキ',
    'コウ', 'ノア', 'セナ', 'ルカ', 'イブキ', 'カエデ', 'シオン', 'チヒロ', 'ツバサ', 'ナツメ', 'ヒカル', 'マコト', 'ヨル', 'ワカバ', 'アキ', 'イオリ',
    'ウタ', 'エマ', 'オト', 'キリ', 'クウ', 'ケイ', 'コハク', 'スズ'],
}

export const FAN_SKIN_TONES: readonly string[] = ['#f2d3b3', '#e0b48c', '#c68e63', '#9c6a45', '#7a4f33', '#f5e0c8']
export const FAN_HAIR_COLOURS: readonly string[] = ['#2b2118', '#5a3a22', '#a86a32', '#d8b26a', '#e6e2d8', '#3b2f4a', '#8a2f25']
