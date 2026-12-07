// Original SpriteBook option pools for the outfit and equipment fields of the random character designer.
// Entries are "中文|English|日本語"; a leading "*" marks an unusual option that the "regular" filter leaves out.
// The regular setting packs (randomCharacterPacks.ts) pick their options from these pools by English text.

export const HEAD_POOL: readonly string[] = [
  '无头饰|no headwear|頭装備なし', '宽檐草帽|wide straw hat|つば広の麦わら帽子', '红色头巾|red headscarf|赤い頭巾', '羊毛针织帽|wool knit cap|毛糸のニット帽',
  '皮革飞行帽|leather aviator cap|革の飛行帽', '发带|headband|ヘアバンド', '兜帽|hood|フード', '竹笠|bamboo hat|竹の笠',
  '束发布巾|cloth hair wrap|布の髪包み', '垂纱斗笠|veiled bamboo hat|垂れ布付きの笠', '玉簪|jade hairpin|玉のかんざし', '木簪|wooden hairpin|木のかんざし',
  '书生方巾|scholar’s square cap|学者の四角い頭巾', '小发冠|small hair crown|小さな髪冠', '刺绣抹额|embroidered forehead band|刺繍の額当て',
  '皮帽|leather cap|革の帽子', '素银头环|plain silver circlet|簡素な銀のサークレット', '宽檐旅行帽|wide traveller’s hat|つば広の旅帽',
  '羽毛贝雷帽|feathered beret|羽根付きのベレー帽', '锁甲头罩|mail coif|鎖頭巾', '铁盔|iron helmet|鉄兜', '花环|flower wreath|花冠',
  '棒球帽|baseball cap|野球帽', '头戴耳机|over-ear headphones|ヘッドホン', '渔夫帽|bucket hat|バケットハット', '发夹|hair clips|ヘアクリップ',
  '安全帽|hard hat|安全ヘルメット', '贝雷帽|beret|ベレー帽', '遮阳帽|sun visor|サンバイザー', '骑行头盔|bike helmet|自転車用ヘルメット',
  '推到头顶的太阳镜|sunglasses pushed up on the head|頭に上げたサングラス', '毛皮帽|fur hat|毛皮の帽子', '水手帽|sailor cap|水兵帽',
  '厨师帽|chef’s toque|コック帽', '礼帽|top hat|シルクハット', '牛仔帽|cowboy hat|カウボーイハット', '发间插花|flower in the hair|髪に挿した花',
  '缎带蝴蝶结|ribbon bow|リボン', '缠头巾|wrapped turban|ターバン', '无边小帽|skullcap|縁なしの丸帽',
  '*鹿角头饰|antler circlet|鹿角の髪飾り', '*机械护目镜|brass goggles|真鍮のゴーグル', '*王冠|crown|王冠', '*魔法尖帽|pointed witch hat|とんがり帽子',
  '*猫耳发箍|cat-ear headband|猫耳カチューシャ', '*头上的狐狸面具|fox mask on the head|頭に載せた狐面', '*光环头饰|halo ornament|光輪の飾り',
  '*VR头显|VR headset|VRヘッドセット', '*宇航头盔|space helmet|宇宙ヘルメット', '*角盔|horned helmet|角付きの兜',
]

export const BODY_POOL: readonly string[] = [
  '亚麻衬衫配皮背心|linen shirt with a leather vest|麻のシャツに革のベスト', '短打劲装|short martial jacket|動きやすい短い武術着',
  '粗布长袍|rough cloth robe|粗布の長衣', '锁甲衫|mail shirt|鎖帷子', '棉质卫衣|cotton hoodie|綿のパーカー', '海军条纹衫|striped sailor top|ボーダーのセーラーシャツ',
  '绣花交领上衣|embroidered wrap top|刺繍入りの合わせ襟の上衣', '工装夹克|work jacket|ワークジャケット', '束袖箭衣|narrow-sleeved archer coat|筒袖の弓術着',
  '束腰外衣|belted tunic|ベルト付きのチュニック', '学徒长袍|apprentice robe|見習いのローブ', '牛仔衬衫|denim shirt|デニムシャツ',
  '青衫长袍|blue scholar’s gown|青い書生の長衣', '对襟短褂|button-front short jacket|前合わせの短い上着', '道袍|Taoist robe|道服',
  '素色僧衣|plain monk’s robe|簡素な僧衣', '长衫配立领马甲|long shirt with a high-collared vest|長衫に立ち襟のベスト', '粗布短衣|coarse short tunic|粗布の短衣',
  '窄袖骑装|narrow-sleeved riding tunic|筒袖の乗馬服', '棉袄|padded cotton jacket|綿入れの上着', '轻便皮质内甲|light leather under-armour|革の軽い内鎧',
  '皮甲|leather armour|革鎧', '羊毛紧身上衣|wool doublet|ウールのダブレット', '手织衬衫|homespun shirt|手織りのシャツ', '镶边罩袍|trimmed surcoat|縁取りのサーコート',
  '法师长袍|mage’s robe|魔法使いのローブ', '钢制胸甲|steel breastplate|鋼の胸当て', '猎人皮衣|hunter’s leather jerkin|狩人の革のジャーキン',
  '绣纹长衣|embroidered kirtle|刺繍入りのカートル', '衬衫配工作围裙|shirt with a work apron|シャツに作業用エプロン',
  '白色T恤|white T-shirt|白いTシャツ', '格子衬衫|plaid shirt|チェックのシャツ', '高领毛衣|turtleneck sweater|タートルネックのセーター',
  '校服西装外套|school blazer|学校のブレザー', '运动外套|track jacket|ジャージの上着', '针织开衫|knit cardigan|ニットカーディガン', 'Polo衫|polo shirt|ポロシャツ',
  '衬衫配领带|shirt and tie|シャツにネクタイ', '印花T恤|graphic tee|プリントTシャツ', '宽松罩衫|loose smock|ゆったりしたスモック', '毛皮背心|fur vest|毛皮のベスト',
  '和风宽袖上衣|kimono-sleeve top|着物袖の上衣', '无袖背心|sleeveless vest top|袖なしのベスト', '粗针羊毛毛衣|chunky wool sweater|厚手のウールセーター',
  '短袖麻衬衫|short-sleeved linen shirt|半袖の麻シャツ', '制服夹克|uniform jacket|制服のジャケット', '民族刺绣衬衫|embroidered folk blouse|民族刺繍のブラウス',
  '宽袖外衣|wide-sleeved jacket|袖の広い上着',
  '*发光线路机能服|tech suit with glowing seams|光る縫い目のテックスーツ', '*星空图案长袍|star-pattern robe|星空柄のローブ', '*龙鳞甲|dragon-scale armour|竜鱗の鎧',
  '*宇航服|spacesuit|宇宙服', '*发光符文长袍|robe with glowing runes|光るルーン入りのローブ', '*机械外骨骼|mechanical exoskeleton|機械の外骨格',
  '*羽毛编织上衣|feather-woven top|羽根で編んだ上衣', '*水晶胸甲|crystal breastplate|水晶の胸当て', '*藤蔓树叶衣|garment of vines and leaves|つると葉の衣',
  '*仙鹤羽衣|celestial feather robe|仙鶴の羽衣',
]

export const PANTS_POOL: readonly string[] = [
  '宽松工装裤|loose cargo trousers|ゆったりしたカーゴパンツ', '绑腿裤|wrapped leggings|脚絆を巻いたズボン', '及膝短裙|knee-length skirt|ひざ丈のスカート',
  '灯笼裤|bloomers|ちょうちんズボン', '马裤|riding breeches|乗馬ズボン', '褶裙|pleated skirt|プリーツスカート', '短裤配长袜|shorts with long socks|半ズボンにハイソックス',
  '宽口布裤|wide cloth trousers|幅広の布ズボン', '羊毛长裤|wool trousers|ウールのズボン', '牛仔裤|jeans|ジーンズ', '马面裙|horse-face pleated skirt|馬面スカート',
  '束脚裤|ankle-tied trousers|裾を絞ったズボン', '长裹裙|long wrap skirt|長い巻きスカート', '粗布长裤|coarse cloth trousers|粗布のズボン', '绸缎长裤|silk trousers|絹のズボン',
  '带护膝的长裤|trousers with knee guards|膝当て付きのズボン', '皮裤|leather trousers|革のズボン', '羊毛长裙|long wool skirt|長いウールのスカート',
  '布裤配护胫|cloth trousers with greaves|すね当て付きの布ズボン', '格纹短裙|plaid kilt|チェックのキルト', '链甲护腿|mail leggings|鎖のすね当て',
  '亚麻长裤|linen trousers|麻のズボン', '运动裤|track pants|ジャージのズボン', '卡其裤|chinos|チノパン', '牛仔短裤|denim shorts|デニムのショートパンツ',
  '阔腿裤|wide-leg trousers|ワイドパンツ', '西裤|suit trousers|スラックス', '背带裤|dungarees|オーバーオール', '及踝长裙|ankle-length skirt|くるぶし丈のスカート',
  '宽松吊裆裤|drop-crotch trousers|サルエルパンツ', '七分裤|cropped trousers|七分丈のズボン', '层叠长裙|long tiered skirt|ティアードのロングスカート',
  '裙裤|culottes|キュロット', '毛皮绑腿|fur leg wraps|毛皮の脚巻き', '打补丁的裤子|patched trousers|継ぎはぎのズボン',
  '*发光条纹裤|trousers with glowing stripes|光るラインのズボン', '*附魔金属护胫|enchanted metal greaves|魔力を帯びた金属のすね当て', '*鱼鳞裙|fish-scale skirt|魚鱗のスカート',
  '*云纹仙裙|cloud-pattern immortal’s skirt|雲紋の仙女の裳', '*星光长裤|starlit trousers|星明かりのズボン',
]

export const SHOES_POOL: readonly string[] = [
  '皮靴|leather boots|革のブーツ', '草鞋|straw sandals|わらじ', '布鞋|cloth shoes|布靴', '帆布鞋|canvas sneakers|キャンバススニーカー',
  '高筒靴|tall riding boots|乗馬用のロングブーツ', '木屐|wooden clogs|下駄', '赤脚|barefoot|裸足', '黑布短靴|black cloth ankle boots|黒い布の短靴',
  '系带软靴|laced soft boots|紐付きの柔らかなブーツ', '跑步鞋|running shoes|ランニングシューズ', '系带工装靴|lace-up work boots|編み上げのワークブーツ',
  '绣花鞋|embroidered slippers|刺繍の布靴', '厚底官靴|thick-soled official boots|厚底の官靴', '麻鞋|hemp shoes|麻の靴', '千层底布鞋|layered-sole cloth shoes|千層底の布靴',
  '皮革短靴|leather ankle boots|革のショートブーツ', '轻便快靴|light running boots|軽い早駆け靴', '尖头软鞋|pointed soft shoes|先の尖った柔らかい靴',
  '毛皮里靴|fur-lined boots|毛皮裏のブーツ', '木底鞋|wooden-soled shoes|木底の靴', '铁靴|iron sabatons|鉄の足甲', '绑带凉鞋|strapped sandals|ストラップサンダル',
  '皮鞋|leather dress shoes|革靴', '乐福鞋|loafers|ローファー', '雨靴|rain boots|長靴', '人字拖|flip-flops|ビーチサンダル', '高帮球鞋|high-top sneakers|ハイカットスニーカー',
  '登山鞋|hiking boots|登山靴', '厚底短靴|chunky ankle boots|厚底のショートブーツ', '毡靴|felt boots|フェルトのブーツ', '雪地靴|snow boots|スノーブーツ',
  '莫卡辛软鞋|moccasins|モカシン', '系带长靴|lace-up knee boots|編み上げのロングブーツ', '分趾袜|split-toe socks|足袋', '涉水胶靴|fisher’s waders|漁師の胴長',
  '*飞翼靴|winged boots|翼のついたブーツ', '*发光球鞋|light-up sneakers|光るスニーカー', '*悬浮靴|hover boots|浮遊ブーツ', '*踏云履|cloud-stepping shoes|雲を踏む履物',
  '*蹄形靴|hoof-shaped boots|ひづめ形のブーツ',
]

export const OUTERWEAR_POOL: readonly string[] = [
  '无外套|no outerwear|上着なし', '短斗篷|short cape|短いケープ', '旅行长风衣|travel duster coat|旅用のダスターコート', '毛皮披肩|fur shawl|毛皮のショール',
  '雨蓑|straw rain cape|蓑', '军用大衣|military greatcoat|軍用の外套', '素色披风|plain travel cloak|無地の旅マント', '旅行斗篷|travel cloak|旅のマント',
  '牛仔外套|denim jacket|デニムジャケット', '风衣|trench coat|トレンチコート', '羽绒背心|puffer vest|ダウンベスト', '厚呢大氅|heavy wool mantle|厚手の大外套',
  '半臂|short-sleeved over-jacket|半臂（袖の短い上掛け）', '皮裘|fur-lined robe|毛皮裏の長衣', '薄绢披帛|light silk shawl|薄絹の肩掛け',
  '纱罩衫|gauze over-robe|紗の上衣', '夹棉外褂|quilted overcoat|綿入れの羽織', '羊毛斗篷|wool cloak|ウールのマント', '骑士披风|knight’s cape|騎士のケープ',
  '皮质长大衣|long leather coat|革のロングコート', '油布雨披|oilcloth rain cape|油布の雨合羽', '兜帽短披风|hooded mantle|フード付きの肩マント',
  '毛毡外套|felt overcoat|フェルトの外套', '羽绒服|puffer jacket|ダウンジャケット', '休闲西装|casual blazer|カジュアルなジャケット',
  '防雨夹克|rain shell jacket|レインジャケット', '皮夹克|leather jacket|革ジャン', '毛呢大衣|wool overcoat|ウールのコート', '连帽拉链衫|zip-up hoodie|ジップアップパーカー',
  '反光背心|high-visibility vest|反射ベスト', '飞行员夹克|bomber jacket|ボンバージャケット', '雨披|rain poncho|レインポンチョ', '毛毯披肩|blanket wrap|毛布の肩掛け',
  '渔夫油布外套|fisher’s oilskin|漁師の防水コート', '刺绣马甲|embroidered waistcoat|刺繍入りのベスト',
  '*星纹披风|star-pattern cloak|星模様のマント', '*羽毛斗篷|feather cloak|羽根のマント', '*影子斗篷|cloak of shadows|影のマント',
  '*能量护盾外衣|energy-field coat|エネルギー場のコート', '*龙翼披风|dragon-wing cape|竜の翼のケープ', '*极光披肩|aurora shawl|オーロラのショール',
]

export const HANDS_POOL: readonly string[] = [
  '无手套|bare hands|素手', '露指手套|fingerless gloves|指ぬきグローブ', '皮护腕|leather bracers|革の籠手', '布缠手|cloth hand wraps|手に巻いた布',
  '厚工作手套|thick work gloves|厚手の作業用手袋', '金属护臂|metal vambraces|金属の腕甲', '缠腕布带|wrist bindings|手首の巻き布', '铁护腕|iron wrist guards|鉄の手甲',
  '扳指|archer’s thumb ring|弓用の親指の指輪', '遮住手的长袖|long sleeves over the hands|手を隠す長い袖', '薄丝手套|thin silk gloves|薄い絹の手袋',
  '皮手套|leather gloves|革手袋', '链甲手套|mail gauntlets|鎖の手甲', '弓手护指|archer’s finger tab|弓用の指当て', '羊毛连指手套|wool mittens|ウールのミトン',
  '针织手套|knit gloves|ニットの手袋', '骑行手套|cycling gloves|サイクリンググローブ', '橡胶手套|rubber gloves|ゴム手袋', '手腕上的发圈|hair tie on the wrist|手首のヘアゴム',
  '运动护腕|sweatband|リストバンド', '园艺手套|gardening gloves|園芸用の手袋', '白手套|white gloves|白い手袋', '缠着绷带的前臂|bandaged forearms|包帯を巻いた前腕',
  '驯鹰手套|falconer’s glove|鷹匠の手袋', '戴满戒指的手指|rings on several fingers|いくつもの指輪', '刺绣袖套|embroidered arm sleeves|刺繍の腕カバー',
  '*发光护手|glowing gauntlets|光る籠手', '*机械手甲|mechanical gauntlet|機械の籠手', '*利爪手套|claw gloves|かぎ爪の手袋', '*符文护臂|rune-etched bracers|ルーンを刻んだ腕甲',
]

export const WAIST_POOL: readonly string[] = [
  '宽皮带|wide leather belt|幅広の革ベルト', '布腰带|cloth sash|布の帯', '工具腰包|tool belt|工具ベルト', '挂满小袋的腰带|belt with many pouches|小袋だらけのベルト',
  '绳结腰带|knotted rope belt|結んだ縄の帯', '玉佩|jade pendant|玉佩', '腰包|bum bag|ウエストポーチ', '帆布腰带|canvas belt|キャンバスベルト',
  '剑穗|sword tassel|剣の房飾り', '香囊|scented sachet|匂い袋', '锦带|brocade belt|錦の帯', '钱袋|coin purse|銭袋', '铜扣革带|bronze-buckled belt|青銅の留め金の帯',
  '木腰牌|wooden identity tag|木の身分札', '剑带|sword belt|剣帯', '药剂腰带|potion belt|薬瓶のベルト', '链式腰带|chain belt|鎖のベルト',
  '皮质钱袋|leather coin pouch|革の小銭入れ', '匕首鞘|dagger sheath|短剣の鞘', '腰间卷轴筒|scroll case on the belt|腰の巻物入れ', '编织腰带|woven belt|編みベルト',
  '腰带上的钥匙圈|key ring on the belt loop|ベルトループのキーリング', '系在腰间的外套|jacket tied around the waist|腰に巻いた上着',
  '腰挂手机套|phone holster|スマホホルダー', '挂扣水壶|carabiner water bottle|カラビナで下げた水筒', '尼龙快扣腰带|nylon buckle belt|ナイロンのバックルベルト',
  '工作围裙|work apron|作業用エプロン', '流苏腰带|tasselled sash|房付きの帯', '银扣腰带|silver-buckled belt|銀のバックルのベルト',
  '*发光腰带|glowing belt|光るベルト', '*挂着小精灵的腰带|belt with a tiny spirit companion|小さな精霊がぶら下がるベルト', '*能源电池腰带|power-cell belt|動力セルのベルト',
]

export const MATERIAL_POOL: readonly string[] = [
  '粗麻布|coarse linen|粗い麻布', '柔软皮革|soft leather|柔らかな革', '羊毛|wool|ウール', '丝绸|silk|絹', '帆布|canvas|帆布', '棉布|cotton|綿', '牛仔布|denim|デニム',
  '葛布|kudzu cloth|葛布', '苎麻|ramie|苧麻', '锦缎|brocade|錦', '手织粗棉|homespun cotton|手織りの綿', '绢纱|fine silk gauze|絹の紗', '毛毡|felt|フェルト',
  '钢制锁环|steel rings|鋼の鎖輪', '天鹅绒|velvet|ベルベット', '硬化皮革|hardened leather|硬化革', '细亚麻|fine linen|上質な麻', '尼龙|nylon|ナイロン',
  '涤纶|polyester|ポリエステル', '灯芯绒|corduroy|コーデュロイ', '针织|knitwear|ニット', '防水布|waterproof fabric|防水生地', '摇粒绒|fleece|フリース',
  '毛皮|fur|毛皮', '羊皮|sheepskin|羊革', '竹编|woven bamboo|竹編み', '草编|woven straw|わら編み', '蜡染布|batik cloth|ろうけつ染めの布',
  '扎染布|tie-dyed cloth|絞り染めの布', '拼布|patchwork|パッチワーク',
  '*合金板|alloy plates|合金板', '*龙鳞|dragon scales|竜の鱗', '*星光织物|starlight weave|星明かりの織物', '*发光纤维|glowing fibre|発光繊維',
  '*液态金属|liquid metal|液体金属', '*巨蛛丝|giant-spider silk|大蜘蛛の糸', '*云织锦|woven cloud|雲を織った布',
]

export const BACKPACK_POOL: readonly string[] = [
  '无背包|nothing on the back|背中に荷物なし', '旅行背包|travel backpack|旅のリュック', '卷起的铺盖|rolled bedroll|丸めた寝具', '书箱|book case|背負い本箱',
  '药篓|herb basket|薬草かご', '琴匣|instrument case|楽器ケース', '双肩书包|school backpack|通学リュック', '斜挎包|crossbody bag|ショルダーバッグ',
  '背在身后的剑|sword on the back|背負った剣', '包袱|cloth bundle|風呂敷包み', '竹背篓|bamboo pack basket|竹の背負いかご', '布囊装的琴|zither in a cloth bag|布袋に入れた琴',
  '背着的长枪|spear slung on the back|背負った槍', '油纸伞|oil-paper umbrella|番傘', '箭筒|quiver of arrows|矢筒', '背着的圆盾|round shield on the back|背負った丸盾',
  '背着的鲁特琴|lute on the back|背負ったリュート', '皮革行囊|leather knapsack|革の背嚢', '木法杖|wooden staff|木の杖', '相机包|camera bag|カメラバッグ',
  '吉他包|guitar case|ギターケース', '外卖保温箱|delivery thermal box|配達用の保温ボックス', '登山包|hiking pack|登山リュック', '帆布托特包|canvas tote|キャンバストート',
  '背着的滑板|skateboard on the back|背負ったスケートボード', '电脑包|laptop bag|ノートPCバッグ', '一捆木柴|bundle of firewood|薪の束', '鱼篓|fish creel|魚籠',
  '画板|drawing board|画板', '地图筒|map tube|地図筒', '扁担与竹篮|carrying pole with baskets|天秤棒とかご',
  '*小型机械翼|small mechanical wings|小さな機械の翼', '*背上的幼龙|a baby dragon on the back|背中の子竜', '*漂浮的魔法书|floating spellbooks|宙に浮かぶ魔導書',
  '*喷气背包|jetpack|ジェットパック', '*羽翼|feathered wings|羽根の翼', '*飞剑剑匣|flying-sword case|飛剣の箱', '*巨大的钥匙|giant key|巨大な鍵',
]

export const ACCESSORY_POOL: readonly string[] = [
  '围巾|scarf|マフラー', '护身符项链|amulet necklace|お守りのネックレス', '怀表|pocket watch|懐中時計', '铃铛|small bell|小さな鈴', '眼镜|round glasses|丸眼鏡',
  '耳坠|drop earrings|揺れるイヤリング', '编织手链|braided bracelet|編み紐のブレスレット', '酒葫芦|wine gourd|酒のひょうたん', '铜铃|small bronze bell|小さな銅の鈴',
  '折扇|folding fan|扇子', '皮革小药袋|leather herb pouch|革の薬草袋', '铜戒指|copper ring|銅の指輪', '腕表|wristwatch|腕時計', '手机挂绳|phone lanyard|スマホのストラップ',
  '玉镯|jade bangle|翡翠の腕輪', '佛珠|prayer beads|数珠', '竹笛|bamboo flute|竹笛', '小算盘|small abacus|小さなそろばん', '红绳护符|red string charm|赤い紐のお守り',
  '毛笔|calligraphy brush|筆', '青铜令牌|bronze token|青銅の令牌', '羽毛笔|quill pen|羽根ペン', '银胸针|silver brooch|銀のブローチ', '骨珠项链|bone-bead necklace|骨のビーズのネックレス',
  '单片眼镜|monocle|片眼鏡', '狩猎号角|hunting horn|狩りの角笛', '一串旧钥匙|ring of old keys|古い鍵束', '卷起的地图|rolled map|丸めた地図',
  '无线耳机|wireless earbuds|ワイヤレスイヤホン', '珐琅徽章|enamel pins|ピンバッジ', '太阳镜|sunglasses|サングラス', '挂绳工牌|ID badge on a lanyard|首から下げたIDカード',
  '串珠手链|beaded bracelet|ビーズのブレスレット', '毛绒钥匙扣|plush keychain|ぬいぐるみキーホルダー', '运动手环|fitness band|活動量計',
  '拉到下巴的口罩|face mask pulled down to the chin|あごにずらしたマスク', '相片吊坠|locket|ロケットペンダント', '领巾|neckerchief|ネッカチーフ', '领结|bow tie|蝶ネクタイ',
  '指南针|compass|方位磁針', '小笔记本|small notebook|小さな手帳', '放大镜|magnifying glass|虫眼鏡', '口琴|harmonica|ハーモニカ', '花朵胸花|flower corsage|花のコサージュ',
  '挂绳哨子|whistle on a cord|紐付きの笛', '贝壳项链|seashell necklace|貝殻のネックレス', '木雕护符|carved wooden charm|木彫りのお守り', '羽毛耳饰|feather earring|羽根のイヤリング',
  '*宠物小鸟停在肩上|pet bird on the shoulder|肩に止まったペットの小鳥', '*肩上的小猫|cat on the shoulder|肩に乗った猫', '*漂浮的光球|floating light orb|浮かぶ光の玉',
  '*会说话的书|talking book|しゃべる本', '*水晶球|crystal ball|水晶玉', '*魔杖|magic wand|魔法の杖', '*全息手环|hologram wristband|ホログラムのリストバンド',
  '*小机器人助手|tiny robot helper|小さなロボット助手', '*鬼火灯笼|will-o’-wisp lantern|鬼火の提灯', '*肩上的小妖精|tiny fairy on the shoulder|肩の小さな妖精',
]
