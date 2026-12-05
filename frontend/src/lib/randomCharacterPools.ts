// Original FrameRonin character option pools. Each entry is "中文|English"; a leading "*" marks
// an unusual option that the "regular" filter leaves out.

export const FIELD_GROUPS = ['identity', 'world', 'appearance', 'outfit', 'equipment'] as const
export type FieldGroup = typeof FIELD_GROUPS[number]

export interface RawField {
  key: string
  group: FieldGroup
  label: readonly [zh: string, en: string, ja: string]
  pool: readonly string[]
}

const AGES = Array.from({ length: 63 }, (_, i) => {
  const age = i + 10
  return `${age < 16 || age > 60 ? '*' : ''}${age}岁|${age} years old`
})

export const RAW_FIELDS: readonly RawField[] = [
  { key: 'age', group: 'identity', label: ['年龄', 'Age', '年齢'], pool: AGES },
  { key: 'gender', group: 'identity', label: ['性别', 'Gender', '性別'], pool: ['男性|male', '女性|female', '*中性|androgynous', '*性别不明|of unclear gender'] },
  {
    key: 'occupation', group: 'identity', label: ['职业', 'Occupation', '職業'], pool: [
      '巡山猎人|mountain hunter', '城门卫兵|city gate guard', '流浪乐师|wandering musician', '药铺学徒|apothecary apprentice',
      '码头搬运工|dock porter', '驿站信使|relay courier', '铁匠|blacksmith', '书院学者|academy scholar', '茶摊老板|tea stall owner',
      '游方郎中|travelling physician', '镖局镖师|caravan escort', '渔夫|fisher', '木匠|carpenter', '裁缝|tailor', '厨师|cook',
      '图书抄写员|library copyist', '戏班武生|opera stage fighter', '灯塔看守|lighthouse keeper', '赏金猎人|bounty hunter',
      '见习骑士|squire', '*星舰机械师|starship mechanic', '*符咒师|talisman scribe', '*机甲驾驶员|mech pilot', '*驯龙人|dragon handler',
    ],
  },
  { key: 'species', group: 'identity', label: ['种族', 'Species', '種族'], pool: ['人类|human', '*精灵|elf', '*矮人|dwarf', '*兽人|beastfolk', '*半龙人|half-dragon', '*机器人|robot', '*狐妖|fox spirit', '*史莱姆人|slime person'] },
  { key: 'socialRole', group: 'identity', label: ['身份地位', 'Social role', '身分'], pool: ['平民|commoner', '没落贵族|fallen noble', '商人之子|merchant’s child', '退役士兵|retired soldier', '寺院弟子|temple disciple', '城镇官吏|town official', '流亡者|exile', '新人冒险者|novice adventurer', '*隐世高人|hidden master', '*王族继承人|royal heir'] },
  { key: 'world', group: 'world', label: ['世界观', 'World', '世界観'], pool: ['剑与魔法的中世纪|medieval sword and sorcery', '江湖武侠|wuxia martial world', '现代都市|modern city', '乡村田园|countryside village', '海港群岛|harbour islands', '沙漠商路|desert trade route', '*蒸汽朋克|steampunk', '*赛博都市|cyberpunk metropolis', '*末日废土|post-apocalyptic wasteland', '*星际殖民地|space colony', '*仙侠天宫|xianxia celestial court'] },
  { key: 'era', group: 'world', label: ['时代', 'Era', '時代'], pool: ['古代|ancient times', '中世纪|middle ages', '文艺复兴|renaissance', '近代|early modern age', '当代|present day', '*近未来|near future', '*遥远未来|far future'] },
  { key: 'environment', group: 'world', label: ['生活环境', 'Home', '生活環境'], pool: ['山村|mountain village', '港口城|port town', '王都|royal capital', '森林小屋|forest cabin', '草原帐篷|steppe tent', '雪原哨所|snowfield outpost', '运河小镇|canal town', '*浮空岛|floating island', '*地下城市|underground city'] },
  { key: 'belief', group: 'world', label: ['信念', 'Belief', '信念'], pool: ['守护家人|protect their family', '追求自由|seek freedom', '偿还旧债|repay an old debt', '寻找失踪的兄弟|find a missing sibling', '成为最强|become the strongest', '记录世界|record the world', '赎罪|atone for a mistake', '守住承诺|keep a promise'] },
  { key: 'hair', group: 'appearance', label: ['发型', 'Hairstyle', '髪型'], pool: ['短碎发|short tousled hair', '高马尾|high ponytail', '低双辫|low twin braids', '齐肩直发|shoulder-length straight hair', '寸头|buzz cut', '发髻|topknot bun', '波浪长发|long wavy hair', '侧分短发|side-parted short hair', '丸子头|space buns', '*刺猬头|spiky hedgehog hair'] },
  { key: 'hairColor', group: 'appearance', label: ['发色', 'Hair colour', '髪色'], pool: ['黑色|black', '深棕色|dark brown', '栗色|chestnut', '金色|blond', '红铜色|copper red', '灰白色|ash grey', '*银白色|silver white', '*青蓝色|teal blue', '*樱粉色|cherry pink'] },
  { key: 'eyes', group: 'appearance', label: ['眼睛与瞳色', 'Eyes', '目と瞳'], pool: ['深褐色眼睛|dark brown eyes', '琥珀色眼睛|amber eyes', '灰蓝色眼睛|grey-blue eyes', '绿色眼睛|green eyes', '下垂眼|droopy eyes', '锐利细眼|sharp narrow eyes', '*异色瞳|heterochromatic eyes', '*发光的金瞳|glowing golden eyes'] },
  { key: 'face', group: 'appearance', label: ['面部特征', 'Face', '顔立ち'], pool: ['雀斑|freckles', '圆脸|round face', '方下巴|square jaw', '浓眉|thick eyebrows', '酒窝|dimples', '高鼻梁|high nose bridge', '温和的微笑|gentle smile', '坚毅的表情|determined expression'] },
  { key: 'skin', group: 'appearance', label: ['肤色与表面', 'Skin', '肌'], pool: ['白皙|fair skin', '小麦色|wheat-toned skin', '古铜色|bronze skin', '深棕色|deep brown skin', '晒伤的脸颊|sunburnt cheeks', '*淡蓝色皮肤|pale blue skin', '*覆有细鳞|fine scales'] },
  { key: 'physique', group: 'appearance', label: ['体型', 'Build', '体格'], pool: ['纤细|slender', '结实|sturdy', '健壮|muscular', '圆润|plump', '高挑|lanky', '矮壮|stocky'] },
  { key: 'height', group: 'appearance', label: ['身高', 'Height', '身長'], pool: ['偏矮|short', '中等身高|average height', '偏高|tall', '*非常高大|very tall'] },
  { key: 'marks', group: 'appearance', label: ['辨识标记', 'Distinctive mark', '目印'], pool: ['眉骨上的旧伤疤|old scar over the brow', '脸颊上的创可贴|bandage on the cheek', '耳上的小金环|small gold ear ring', '手背纹身|tattoo on the back of the hand', '缺了一颗门牙|missing front tooth', '额前一缕白发|white streak in the fringe', '*发光的纹路|glowing markings'] },
  { key: 'head', group: 'outfit', label: ['头部装饰', 'Headwear', '頭装備'], pool: ['无头饰|no headwear', '宽檐草帽|wide straw hat', '红色头巾|red headscarf', '羊毛针织帽|wool knit cap', '皮革飞行帽|leather aviator cap', '发带|headband', '兜帽|hood', '竹笠|bamboo hat', '*鹿角头饰|antler circlet', '*机械护目镜|brass goggles'] },
  { key: 'body', group: 'outfit', label: ['上身服装', 'Top', '上半身'], pool: ['亚麻衬衫配皮背心|linen shirt with a leather vest', '短打劲装|short martial jacket', '粗布长袍|rough cloth robe', '锁甲衫|mail shirt', '棉质卫衣|cotton hoodie', '海军条纹衫|striped sailor top', '绣花交领上衣|embroidered wrap top', '工装夹克|work jacket', '*发光线路机能服|tech suit with glowing seams'] },
  { key: 'pants', group: 'outfit', label: ['裤装与下装', 'Bottoms', '下半身'], pool: ['宽松工装裤|loose cargo trousers', '绑腿裤|wrapped leggings', '及膝短裙|knee-length skirt', '灯笼裤|bloomers', '马裤|riding breeches', '褶裙|pleated skirt', '短裤配长袜|shorts with long socks'] },
  { key: 'shoes', group: 'outfit', label: ['鞋靴', 'Footwear', '靴'], pool: ['皮靴|leather boots', '草鞋|straw sandals', '布鞋|cloth shoes', '帆布鞋|canvas sneakers', '高筒靴|tall riding boots', '木屐|wooden clogs', '赤脚|barefoot'] },
  { key: 'outerwear', group: 'outfit', label: ['披风与外搭', 'Outerwear', '外套'], pool: ['无外套|no outerwear', '短斗篷|short cape', '旅行长风衣|travel duster coat', '毛皮披肩|fur shawl', '雨蓑|straw rain cape', '军用大衣|military greatcoat', '*星纹披风|star-pattern cloak'] },
  { key: 'hands', group: 'outfit', label: ['手套与护臂', 'Gloves', '手袋'], pool: ['无手套|bare hands', '露指手套|fingerless gloves', '皮护腕|leather bracers', '布缠手|cloth hand wraps', '厚工作手套|thick work gloves', '金属护臂|metal vambraces'] },
  { key: 'waist', group: 'outfit', label: ['腰部装饰', 'Waist', '腰回り'], pool: ['宽皮带|wide leather belt', '布腰带|cloth sash', '工具腰包|tool belt', '挂满小袋的腰带|belt with many pouches', '绳结腰带|knotted rope belt', '玉佩|jade pendant'] },
  { key: 'material', group: 'outfit', label: ['主要材质', 'Main material', '主な素材'], pool: ['粗麻布|coarse linen', '柔软皮革|soft leather', '羊毛|wool', '丝绸|silk', '帆布|canvas', '棉布|cotton', '*合金板|alloy plates'] },
  { key: 'backpack', group: 'equipment', label: ['背部行囊', 'Back', '背中の荷物'], pool: ['无背包|nothing on the back', '旅行背包|travel backpack', '卷起的铺盖|rolled bedroll', '书箱|book case', '药篓|herb basket', '琴匣|instrument case', '*小型机械翼|small mechanical wings'] },
  { key: 'accessory', group: 'equipment', label: ['随身配饰', 'Accessory', 'アクセサリー'], pool: ['围巾|scarf', '护身符项链|amulet necklace', '怀表|pocket watch', '铃铛|small bell', '眼镜|round glasses', '耳坠|drop earrings', '编织手链|braided bracelet', '*宠物小鸟停在肩上|pet bird on the shoulder'] },
]
