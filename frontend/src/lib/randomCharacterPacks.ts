import type { CharacterOption, RandomSource } from './randomCharacter'

// Original FrameRonin setting packs for the "regular" random character mode. Each pack keeps occupation, world,
// environment and every outfit field inside one coherent setting, so a wuxia jacket never meets canvas sneakers.
// Entries are "中文|English".

export type SettingPackId = 'wuxia' | 'fantasy' | 'modern'

export interface SettingPack {
  id: SettingPackId
  fields: Readonly<Record<string, readonly CharacterOption[]>>
}

const RAW_PACKS: Readonly<Record<SettingPackId, Readonly<Record<string, readonly string[]>>>> = {
  wuxia: {
    occupation: ['游侠剑客|wandering swordsman', '镖局镖师|caravan escort', '武馆教头|martial school instructor', '游方郎中|travelling physician', '县衙捕役|county constable', '酒楼跑堂|tavern runner', '渡口船夫|ferry boatman'],
    world: ['江湖武侠|wuxia martial world'],
    era: ['古代|ancient times'],
    environment: ['山村|mountain village', '运河小镇|canal town', '竹林茅屋|bamboo grove hut', '江边渡口|riverside ferry landing'],
    head: ['无头饰|no headwear', '竹笠|bamboo hat', '发带|headband', '束发布巾|cloth hair wrap'],
    body: ['短打劲装|short martial jacket', '粗布长袍|rough cloth robe', '绣花交领上衣|embroidered wrap top', '束袖箭衣|narrow-sleeved archer coat'],
    pants: ['绑腿裤|wrapped leggings', '宽口布裤|wide cloth trousers', '褶裙|pleated skirt'],
    shoes: ['布鞋|cloth shoes', '草鞋|straw sandals', '黑布短靴|black cloth ankle boots'],
    outerwear: ['无外套|no outerwear', '雨蓑|straw rain cape', '素色披风|plain travel cloak'],
    waist: ['布腰带|cloth sash', '玉佩|jade pendant', '绳结腰带|knotted rope belt'],
    material: ['粗麻布|coarse linen', '棉布|cotton', '丝绸|silk'],
    backpack: ['无背包|nothing on the back', '卷起的铺盖|rolled bedroll', '书箱|book case', '药篓|herb basket'],
    accessory: ['酒葫芦|wine gourd', '铜铃|small bronze bell', '编织手链|braided bracelet', '折扇|folding fan'],
  },
  fantasy: {
    occupation: ['见习骑士|squire', '佣兵剑士|mercenary swordsman', '森林弓手|forest archer', '学徒法师|apprentice mage', '神殿祭司|temple cleric', '铁匠|blacksmith', '旅店老板|innkeeper'],
    world: ['剑与魔法的中世纪|medieval sword and sorcery'],
    era: ['中世纪|middle ages'],
    environment: ['王都|royal capital', '森林小屋|forest cabin', '港口城|port town', '边境要塞|border fortress'],
    head: ['无头饰|no headwear', '兜帽|hood', '皮帽|leather cap', '素银头环|plain silver circlet'],
    body: ['亚麻衬衫配皮背心|linen shirt with a leather vest', '锁甲衫|mail shirt', '束腰外衣|belted tunic', '学徒长袍|apprentice robe'],
    pants: ['马裤|riding breeches', '羊毛长裤|wool trousers', '及膝短裙|knee-length skirt'],
    shoes: ['皮靴|leather boots', '高筒靴|tall riding boots', '系带软靴|laced soft boots'],
    outerwear: ['无外套|no outerwear', '短斗篷|short cape', '毛皮披肩|fur shawl', '旅行斗篷|travel cloak'],
    waist: ['宽皮带|wide leather belt', '挂满小袋的腰带|belt with many pouches', '布腰带|cloth sash'],
    material: ['柔软皮革|soft leather', '羊毛|wool', '粗麻布|coarse linen'],
    backpack: ['无背包|nothing on the back', '旅行背包|travel backpack', '卷起的铺盖|rolled bedroll'],
    accessory: ['护身符项链|amulet necklace', '围巾|scarf', '皮革小药袋|leather herb pouch', '铜戒指|copper ring'],
  },
  modern: {
    occupation: ['外卖骑手|delivery rider', '咖啡师|barista', '大学生|university student', '修车工|car mechanic', '街头画家|street painter', '便利店店员|convenience store clerk', '摄影师|photographer'],
    world: ['现代都市|modern city'],
    era: ['当代|present day'],
    environment: ['公寓楼|apartment block', '商业街|shopping street', '城郊小区|suburban neighbourhood', '港口城|port town'],
    head: ['无头饰|no headwear', '棒球帽|baseball cap', '羊毛针织帽|wool knit cap', '头戴耳机|over-ear headphones'],
    body: ['棉质卫衣|cotton hoodie', '工装夹克|work jacket', '海军条纹衫|striped sailor top', '牛仔衬衫|denim shirt'],
    pants: ['宽松工装裤|loose cargo trousers', '牛仔裤|jeans', '褶裙|pleated skirt', '短裤配长袜|shorts with long socks'],
    shoes: ['帆布鞋|canvas sneakers', '跑步鞋|running shoes', '系带工装靴|lace-up work boots'],
    outerwear: ['无外套|no outerwear', '牛仔外套|denim jacket', '风衣|trench coat', '羽绒背心|puffer vest'],
    waist: ['宽皮带|wide leather belt', '腰包|bum bag', '帆布腰带|canvas belt'],
    material: ['棉布|cotton', '帆布|canvas', '牛仔布|denim'],
    backpack: ['无背包|nothing on the back', '双肩书包|school backpack', '斜挎包|crossbody bag'],
    accessory: ['围巾|scarf', '眼镜|round glasses', '腕表|wristwatch', '手机挂绳|phone lanyard'],
  },
}

function parse(entry: string): CharacterOption {
  const [zh, en] = entry.split('|')
  return { zh, en: en ?? zh, exotic: false }
}

export const SETTING_PACKS: readonly SettingPack[] = (Object.keys(RAW_PACKS) as SettingPackId[]).map(id => ({
  id,
  fields: Object.fromEntries(Object.entries(RAW_PACKS[id]).map(([key, pool]) => [key, pool.map(parse)])),
}))

/** Every option the packs offer for a field (undefined when no pack covers it), for the regular designer list. */
export function packOptions(key: string): readonly CharacterOption[] | undefined {
  const all = SETTING_PACKS.flatMap(pack => pack.fields[key] ?? [])
  if (!all.length) return undefined
  return all.filter((option, index) => all.findIndex(other => other.en === option.en) === index)
}

function matches(pack: SettingPack, key: string, value: string): boolean {
  const text = value.trim()
  return (pack.fields[key] ?? []).some(option => option.zh === text || option.en === text)
}

/**
 * Picks the setting for a regular draw. Values that are kept (locked, or not being re-drawn) vote for the packs
 * containing them, so re-drawing one field stays in the setting of the rest; with no votes any pack may be drawn.
 */
export function choosePack(kept: Readonly<Record<string, string>>, random: RandomSource): SettingPack {
  const scores = SETTING_PACKS.map(pack => Object.entries(kept).filter(([key, value]) => matches(pack, key, value)).length)
  const best = Math.max(...scores)
  const candidates = SETTING_PACKS.filter((_, index) => scores[index] === best)
  return candidates[Math.floor(random() * candidates.length) % candidates.length]
}
