/** Locally written option tables for the Free Image preset composers. Labels are [zh, en, ja]. */

export type Labels = readonly [string, string, string]

export interface PresetOption {
  id: string
  label: Labels
  /** English wording placed in the agent prompt. */
  prompt: string
}

function option(id: string, label: Labels, prompt: string): PresetOption {
  return { id, label, prompt }
}

export const uiAssets: readonly PresetOption[] = [
  option('portrait-frame', ['角色头像框（九宫格）', 'Character portrait frame (9-slice)', 'キャラ顔枠（9 スライス）'], 'character portrait frame as a 9-slice panel'),
  option('party-row', ['队伍成员条目（九宫格）', 'Party member row (9-slice)', 'パーティ行（9 スライス）'], 'party member list row as a 9-slice panel'),
  option('inventory-window', ['背包窗口背景（九宫格）', 'Inventory window (9-slice)', 'インベントリ窓（9 スライス）'], 'inventory window background as a 9-slice panel'),
  option('item-slot', ['物品格（常态/选中）', 'Item slot (normal and selected)', 'アイテム枠（通常・選択）'], 'square item slot in normal and selected states'),
  option('stats-panel', ['角色属性面板', 'Character stats panel', 'ステータスパネル'], 'character attribute panel background'),
  option('equipment-panel', ['装备面板（九宫格）', 'Equipment panel (9-slice)', '装備パネル（9 スライス）'], 'equipment panel as a 9-slice panel'),
  option('gear-slots', ['武器与防具槽', 'Weapon and armour slots', '武器・防具スロット'], 'weapon and armour slot frames'),
  option('skill-panel', ['技能面板（九宫格）', 'Skill panel (9-slice)', 'スキルパネル（9 スライス）'], 'skill tree panel as a 9-slice panel'),
  option('hotbar', ['技能格与快捷栏', 'Skill slots and hotbar', 'スキル枠とホットバー'], 'skill slot and action hotbar'),
  option('bars', ['生命/法力/体力条', 'Health, mana and stamina bars', 'HP・MP・スタミナバー'], 'health, mana and stamina bar frames with separate fill strips'),
  option('quest-panel', ['任务日志面板（九宫格）', 'Quest log panel (9-slice)', 'クエストログ（9 スライス）'], 'quest log panel as a 9-slice panel'),
  option('quest-row', ['任务条目（九宫格）', 'Quest list row (9-slice)', 'クエスト行（9 スライス）'], 'quest list row as a 9-slice panel'),
  option('dialogue', ['对话框与名牌（九宫格）', 'Dialogue box and name plate (9-slice)', '会話ウィンドウと名札（9 スライス）'], 'dialogue box with a separate speaker name plate, both as 9-slice panels'),
  option('notice', ['系统提示框（九宫格）', 'System notice box (9-slice)', 'システム通知（9 スライス）'], 'system notice and toast box as a 9-slice panel'),
  option('buttons', ['按钮四态：常态/悬停/按下/禁用', 'Button set: normal, hover, pressed, disabled', 'ボタン 4 状態'], 'one button in four states side by side: normal, hover, pressed and disabled'),
  option('tabs', ['页签与分类按钮', 'Tabs and category buttons', 'タブとカテゴリボタン'], 'tab and category buttons in active and inactive states'),
  option('shop', ['商店面板与商品条目', 'Shop panel and product row', 'ショップと商品行'], 'shop panel background with a product list row'),
  option('tooltip', ['物品说明框（九宫格）', 'Item tooltip (9-slice)', 'アイテム説明枠（9 スライス）'], 'item tooltip box as a 9-slice panel'),
  option('minimap', ['小地图框与地名牌', 'Minimap frame and map title plate', 'ミニマップ枠と地名プレート'], 'round or square minimap frame with a map title plate'),
  option('reward', ['奖励弹窗背景', 'Loot and reward popup', '報酬ポップアップ'], 'loot and quest reward popup background'),
  option('controls', ['复选框/开关/滑条', 'Checkbox, toggle and slider', 'チェック・トグル・スライダー'], 'checkbox, toggle switch and slider track with knob'),
  option('scrollbar', ['滚动条与关闭按钮', 'Scrollbar and close button', 'スクロールバーと閉じるボタン'], 'vertical scrollbar track with thumb, and a small close button'),
]
export const defaultUiAssets: readonly string[] = ['inventory-window', 'item-slot', 'bars', 'dialogue', 'buttons']

export const uiDirections: readonly PresetOption[] = [
  option('scrap', ['废土 · 旧金属与警示条纹', 'Wasteland · scrap metal and hazard stripes', '荒野 · 古い金属と警告ストライプ'], 'salvaged scrap metal, rivets, rust and yellow-black hazard stripes'),
  option('jrpg', ['经典 JRPG · 金饰与宝石', 'Classic JRPG · gilded trim and gems', '王道 JRPG · 金細工と宝石'], 'royal blue fields with gilded filigree trim and inset gems'),
  option('y2k', ['千禧 · 半透明塑料与镀铬', 'Y2K · translucent plastic and chrome', 'Y2K · 半透明樹脂とクロム'], 'translucent candy plastic, glossy chrome bevels and bubble highlights'),
  option('neon', ['赛博 · 霓虹与全息', 'Cyberpunk · neon and hologram', 'サイバー · ネオンとホログラム'], 'dark glass panels with neon edge light and holographic scan lines'),
  option('modern', ['现代 · 简洁几何', 'Modern · clean geometry', 'モダン · すっきりした幾何学'], 'clean geometric shapes, thin strokes and soft neutral surfaces'),
  option('dynasty', ['古风 · 木雕铜饰与云纹', 'Ancient China · carved wood, bronze and clouds', '古代中国 · 木彫り・青銅・雲文'], 'carved dark wood, bronze corner caps and auspicious cloud motifs'),
  option('jade', ['修仙 · 玉饰符箓与灵光', 'Xianxia · jade, talismans and spirit glow', '仙侠 · 玉飾り・霊符・霊光'], 'pale jade plates, paper talismans and a faint spiritual glow'),
  option('gothic', ['暗黑 · 石质铁艺与猩红', 'Dark fantasy · stone, wrought iron and crimson', 'ダーク · 石と鉄細工と深紅'], 'weathered stone, wrought iron scrollwork and deep crimson accents'),
]

export const uiRenders: readonly PresetOption[] = [
  option('pixel', ['像素 · 硬边统一像素密度', 'Pixel art · hard edges, one pixel scale', 'ドット · 硬いエッジと統一密度'], 'crisp pixel art with hard edges and one consistent pixel scale'),
  option('pbr', ['写实 · PBR 材质', 'Realistic · PBR materials', 'リアル · PBR 質感'], 'realistic PBR materials with physically plausible lighting'),
  option('ink', ['水墨 · 宣纸与晕染', 'Ink wash · paper grain and bleeding ink', '水墨 · 和紙とにじみ'], 'ink-wash painting on textured paper with soft ink bleeding'),
  option('painted', ['手绘 · 厚涂笔触', 'Hand-painted · thick brush strokes', '手描き · 厚塗り'], 'hand-painted fantasy rendering with visible thick brush strokes'),
  option('flat', ['扁平矢量 · 色块与几何', 'Flat vector · solid shapes', 'フラット · ベタ塗りと幾何学'], 'flat vector shapes with solid fills and simple geometric outlines'),
  option('stylized3d', ['风格化 3D · 体积光', 'Stylised 3D · volumetric light', 'スタイライズ 3D · ボリュームライト'], 'stylised 3D rendering with soft volumetric light and sculpted forms'),
]

export const uiThemes: readonly PresetOption[] = [
  option('survival', ['末日废土生存', 'Post-apocalyptic survival', '終末サバイバル'], 'post-apocalyptic survival game'),
  option('sword-magic', ['剑与魔法冒险', 'Sword and sorcery adventure', '剣と魔法の冒険'], 'sword and sorcery adventure RPG'),
  option('retro-digital', ['千禧复古数码', 'Retro-digital Y2K world', 'Y2K レトロデジタル'], 'retro-digital turn-of-the-millennium game'),
  option('neon-city', ['霓虹赛博都市', 'Neon cyberpunk city', 'ネオン都市'], 'neon cyberpunk city game'),
  option('urban-fantasy', ['现代都市幻想', 'Modern urban fantasy', '現代ファンタジー'], 'modern urban fantasy game'),
  option('wuxia', ['古代武侠江湖', 'Wuxia martial-arts world', '武侠の世界'], 'wuxia martial-arts RPG'),
  option('cultivation', ['东方修仙世界', 'Xianxia cultivation world', '修仙の世界'], 'xianxia cultivation RPG'),
  option('gothic-kingdom', ['暗黑哥特王国', 'Gothic dark kingdom', 'ゴシック暗黒王国'], 'gothic dark-fantasy action RPG'),
]

export const backgroundColors: readonly { hex: string; label: Labels }[] = [
  { hex: '#FFFFFF', label: ['白色', 'White', '白'] },
  { hex: '#000000', label: ['黑色', 'Black', '黒'] },
  { hex: '#808080', label: ['灰色', 'Grey', 'グレー'] },
  { hex: '#FF0000', label: ['红色', 'Red', '赤'] },
  { hex: '#00FF00', label: ['绿色', 'Green', '緑'] },
  { hex: '#0000FF', label: ['蓝色', 'Blue', '青'] },
  { hex: '#FFFF00', label: ['黄色', 'Yellow', '黄'] },
  { hex: '#00FFFF', label: ['青色', 'Cyan', 'シアン'] },
  { hex: '#FF00FF', label: ['品红', 'Magenta', 'マゼンタ'] },
  { hex: '#FFA500', label: ['橙色', 'Orange', 'オレンジ'] },
]

export const itemRenders: readonly PresetOption[] = [
  option('pixel', ['像素 · 硬边素材', 'Pixel art · hard-edged sprites', 'ドット · 硬いエッジ'], 'crisp pixel-art item sprites with hard edges, one pixel scale and a limited palette'),
  option('realistic', ['写实 · PBR 道具渲染', 'Realistic · PBR item renders', 'リアル · PBR アイテム'], 'realistic item renders with PBR materials and soft studio lighting'),
]

export const itemThemes: readonly PresetOption[] = [
  option('fantasy', ['通用冒险 · 经典奇幻', 'General adventure · classic fantasy', '冒険 · 王道ファンタジー'], 'classic fantasy adventure'),
  option('wasteland', ['末日废土 · 生存', 'Wasteland · survival', '荒野 · サバイバル'], 'post-apocalyptic survival'),
  option('cyberpunk', ['赛博朋克 · 霓虹都市', 'Cyberpunk · neon city', 'サイバーパンク'], 'neon cyberpunk'),
  option('modern', ['现代生存 · 都市探索', 'Modern survival · urban exploring', '現代サバイバル'], 'modern urban survival'),
  option('wuxia', ['古代武侠 · 江湖', 'Wuxia · martial world', '武侠 · 江湖'], 'ancient Chinese wuxia'),
  option('xianxia', ['东方修仙 · 仙侠', 'Xianxia · cultivation', '仙侠 · 修仙'], 'xianxia cultivation fantasy'),
  option('steampunk', ['蒸汽朋克 · 齿轮工业', 'Steampunk · gears and brass', 'スチームパンク'], 'steampunk brass-and-gears industry'),
  option('dark', ['暗黑奇幻 · 哥特', 'Dark fantasy · gothic', 'ダークファンタジー'], 'gothic dark fantasy'),
]

/** [English prompt name, zh, ja]. 100 distinct items so every grid size starts fully filled. */
const itemRows: readonly (readonly [string, string, string])[] = [
  ['one-handed sword', '单手剑', '片手剣'], ['two-handed greatsword', '双手大剑', '両手剣'], ['battle axe', '战斧', '戦斧'], ['spear', '长矛', '槍'],
  ['longbow', '长弓', 'ロングボウ'], ['crossbow', '弩', 'クロスボウ'], ['dagger', '匕首', '短剣'], ['war hammer', '战锤', 'ウォーハンマー'],
  ['magic staff', '法杖', '魔法の杖'], ['wand', '魔杖', 'ワンド'], ['revolver', '左轮手枪', 'リボルバー'], ['throwing knives', '飞刀', '投げナイフ'],
  ['katana', '武士刀', '刀'], ['whip', '长鞭', 'ムチ'], ['arrows in a quiver', '箭袋', '矢筒'], ['bomb', '炸弹', '爆弾'],
  ['wooden shield', '木盾', '木の盾'], ['iron shield', '铁盾', '鉄の盾'], ['helmet', '头盔', '兜'], ['chest armour', '胸甲', '胸当て'],
  ['gauntlets', '护手', '籠手'], ['leather boots', '皮靴', '革のブーツ'], ['hooded cloak', '兜帽斗篷', 'フード付きマント'], ['belt with pouches', '腰包皮带', 'ポーチ付きベルト'],
  ['gold ring', '金戒指', '金の指輪'], ['amulet necklace', '护身项链', 'アミュレット'], ['earrings', '耳坠', 'イヤリング'], ['crown', '王冠', '王冠'],
  ['health potion', '治疗药水', '回復薬'], ['mana potion', '法力药水', 'マナポーション'], ['stamina tonic', '体力药剂', 'スタミナ薬'], ['antidote', '解毒剂', '解毒剤'],
  ['elixir', '万能灵药', 'エリクサー'], ['bandage roll', '绷带', '包帯'], ['first-aid kit', '急救包', '救急箱'], ['herb bundle', '草药束', '薬草の束'],
  ['bread loaf', '面包', 'パン'], ['canned food', '罐头', '缶詰'], ['roasted meat', '烤肉', '焼き肉'], ['apple', '苹果', 'リンゴ'],
  ['cheese wedge', '奶酪', 'チーズ'], ['water flask', '水壶', '水筒'], ['fish', '鱼', '魚'], ['mushroom', '蘑菇', 'キノコ'],
  ['log of wood', '木材', '木材'], ['stone block', '石材', '石材'], ['iron ore', '铁矿石', '鉄鉱石'], ['copper ore', '铜矿石', '銅鉱石'],
  ['gold nugget', '金块', '金塊'], ['magic crystal', '魔法水晶', '魔法結晶'], ['leather hide', '皮革', '革'], ['cloth bolt', '布料', '布'],
  ['machine parts', '机械零件', '機械部品'], ['gears', '齿轮', '歯車'], ['rope coil', '绳索', 'ロープ'], ['nails and screws', '钉子螺丝', '釘とネジ'],
  ['pickaxe', '矿镐', 'つるはし'], ['shovel', '铁铲', 'シャベル'], ['hammer tool', '锤子', 'ハンマー'], ['fishing rod', '钓竿', '釣り竿'],
  ['torch', '火把', '松明'], ['flashlight', '手电筒', '懐中電灯'], ['lantern', '提灯', 'ランタン'], ['compass', '指南针', 'コンパス'],
  ['spyglass', '望远镜', '望遠鏡'], ['map scroll', '地图卷轴', '地図の巻物'], ['repair toolbox', '维修工具箱', '修理道具箱'], ['lockpicks', '开锁工具', 'ピッキング道具'],
  ['brass key', '黄铜钥匙', '真鍮の鍵'], ['ancient key', '远古钥匙', '古代の鍵'], ['locked treasure chest', '上锁宝箱', '鍵付き宝箱'], ['coin pouch', '金币袋', '金貨袋'],
  ['gold bar', '金条', '金の延べ棒'], ['rare gemstone', '稀有宝石', '希少な宝石'], ['ticket pass', '通行票', '通行券'], ['faction token', '阵营徽币', '勢力の証'],
  ['spell scroll', '魔法卷轴', '魔法の巻物'], ['spellbook', '法术书', '魔導書'], ['rune stone', '符文石', 'ルーン石'], ['magic orb', '魔法宝珠', '魔法のオーブ'],
  ['mystic charm', '神秘护符', '神秘のお守り'], ['relic shard', '遗物碎片', '遺物の欠片'], ['dragon scale', '龙鳞', '竜の鱗'], ['phoenix feather', '凤凰羽毛', '不死鳥の羽'],
  ['quest letter', '任务信件', '依頼の手紙'], ['guild badge', '公会徽章', 'ギルド章'], ['medal', '勋章', '勲章'], ['hourglass', '沙漏', '砂時計'],
  ['wooden crate', '木箱', '木箱'], ['candle', '蜡烛', 'ろうそく'], ['music box', '八音盒', 'オルゴール'], ['sea shell', '海螺', '巻き貝'],
  ['adventurer backpack', '冒险背包', '冒険者のリュック'], ['sleeping bag', '睡袋', '寝袋'], ['tent', '帐篷', 'テント'], ['battery', '电池', '電池'],
  ['fuel canister', '燃料罐', '燃料缶'], ['portable radio', '便携电台', '携帯無線機'], ['gas mask', '防毒面具', 'ガスマスク'], ['hunting trap', '捕猎陷阱', '罠'],
]

export const itemPresets: readonly { prompt: string; label: Labels }[] = itemRows.map(([prompt, zh, ja]) => ({
  prompt, label: [zh, prompt.charAt(0).toUpperCase() + prompt.slice(1), ja] as const,
}))

export const itemGridSizes = [4, 6, 8, 10] as const
export type ItemGridSize = typeof itemGridSizes[number]

export const characterStyles: readonly PresetOption[] = [
  option('classic-jrpg', ['经典 JRPG · 16-bit 冒险者', 'Classic JRPG · 16-bit adventurer', '王道 JRPG · 16bit 冒険者'], 'classic 16-bit console JRPG pixel character, bold readable silhouette, limited palette'),
  option('cel-2000', ['2000 年赛璐璐 · 官方设定稿', '2000s cel shading · model sheet', '2000 年代セル画 · 設定資料'], 'early-2000s Japanese RPG official model-sheet illustration, clean line art, two-tone cel shading'),
  option('cel-portrait', ['2000 年赛璐璐 · 单人立绘', '2000s cel shading · single portrait', '2000 年代セル画 · 単体立ち絵'], 'early-2000s Japanese RPG single character portrait, clean line art, cel shading, front full body'),
  option('y2k', ['千禧年 · 复古数码服饰', 'Y2K · retro-digital outfit', 'Y2K · レトロデジタル衣装'], 'Y2K retro-digital pixel character with glossy accessories and millennium streetwear'),
  option('modern-hd2d', ['现代 HD-2D · 当代服饰', 'Modern HD-2D · contemporary clothes', '現代 HD-2D · 現代服'], 'polished modern HD-2D pixel character in contemporary clothing'),
  option('cyberpunk', ['赛博朋克 · 霓虹义体', 'Cyberpunk · neon implants', 'サイバーパンク · ネオン義体'], 'neon cyberpunk pixel character with cybernetic implants and tech gear'),
  option('wasteland', ['末世废土 · 生存装备', 'Wasteland · survival gear', '荒野 · サバイバル装備'], 'gritty post-apocalyptic pixel character with patched survival gear'),
  option('ancient-china', ['中国古代 · 传统服饰', 'Ancient China · traditional dress', '古代中国 · 伝統衣装'], 'ancient Chinese pixel character in historically inspired traditional dress'),
  option('xianxia', ['修仙 · 仙侠水墨', 'Xianxia · ink-wash immortal', '仙侠 · 水墨の仙人'], 'xianxia pixel character with flowing robes and ink-wash fantasy accents'),
  option('chibi', ['可爱 Q 版 · 三头身', 'Chibi · three heads tall', 'ちびキャラ · 3 頭身'], 'cute chibi pixel character about three heads tall with a clear outline'),
]
