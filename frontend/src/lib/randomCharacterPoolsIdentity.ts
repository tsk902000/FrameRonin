// Original FrameRonin option pools for the identity and world fields of the random character designer.
// Entries are "中文|English|日本語"; a leading "*" marks an unusual option that the "regular" filter leaves out.

export const GENDER_POOL: readonly string[] = [
  '男性|male|男性', '女性|female|女性', '*中性外表|androgynous|中性的', '*性别不明|of unclear gender|性別不詳',
  '*少年气的女性|boyish woman|ボーイッシュな女性', '*秀气的男性|gentle-featured man|線の細い男性',
]

export const OCCUPATION_POOL: readonly string[] = [
  '巡山猎人|mountain hunter|山の狩人', '城门卫兵|city gate guard|城門の衛兵', '流浪乐师|wandering musician|旅の楽師',
  '药铺学徒|apothecary apprentice|薬屋の見習い', '码头搬运工|dock porter|波止場の荷運び', '驿站信使|relay courier|宿場の飛脚',
  '铁匠|blacksmith|鍛冶屋', '书院学者|academy scholar|書院の学者', '茶摊老板|tea stall owner|茶屋の店主',
  '游方郎中|travelling physician|旅の医者', '镖局镖师|caravan escort|隊商の護衛', '渔夫|fisher|漁師', '木匠|carpenter|大工',
  '裁缝|tailor|仕立て屋', '厨师|cook|料理人', '图书抄写员|library copyist|図書館の写字生', '戏班武生|opera stage fighter|芝居一座の立ち回り役',
  '灯塔看守|lighthouse keeper|灯台守', '赏金猎人|bounty hunter|賞金稼ぎ', '见习骑士|squire|従騎士',
  '游侠剑客|wandering swordsman|流浪の剣客', '武馆教头|martial school instructor|武館の師範', '县衙捕役|county constable|県役所の捕り手',
  '酒楼跑堂|tavern runner|酒楼の給仕', '渡口船夫|ferry boatman|渡し舟の船頭', '说书先生|storyteller|講談師',
  '采药人|herb gatherer|薬草採り', '铸剑师|swordsmith|刀鍛冶', '绣工|embroiderer|刺繍職人',
  '佣兵剑士|mercenary swordsman|傭兵の剣士', '森林弓手|forest archer|森の弓使い', '学徒法师|apprentice mage|見習い魔法使い',
  '神殿祭司|temple cleric|神殿の司祭', '旅店老板|innkeeper|宿屋の主人', '吟游诗人|bard|吟遊詩人', '炼金术士|alchemist|錬金術師',
  '地图绘制师|cartographer|地図職人', '皮革匠|leatherworker|革職人', '牧羊人|shepherd|羊飼い',
  '外卖骑手|delivery rider|配達ライダー', '咖啡师|barista|バリスタ', '大学生|university student|大学生', '修车工|car mechanic|自動車整備士',
  '街头画家|street painter|路上の絵描き', '便利店店员|convenience store clerk|コンビニ店員', '摄影师|photographer|写真家',
  '程序员|programmer|プログラマー', '护士|nurse|看護師', '消防员|firefighter|消防士', '花店店员|florist|花屋の店員',
  '公交司机|bus driver|バス運転手', '学校老师|school teacher|学校の先生', '快递员|parcel courier|宅配便の配達員',
  '健身教练|gym trainer|ジムのトレーナー', '农夫|farmer|農夫', '面包师|baker|パン職人', '陶匠|potter|陶工', '织工|weaver|織り手',
  '园丁|gardener|庭師', '船长|ship captain|船長', '矿工|miner|鉱夫', '石匠|stonemason|石工', '钟表匠|watchmaker|時計職人',
  '图书管理员|librarian|司書', '考古学者|archaeologist|考古学者', '植物学家|botanist|植物学者', '街头魔术师|street magician|大道芸の手品師',
  '杂技演员|acrobat|軽業師', '养蜂人|beekeeper|養蜂家', '登山向导|mountain guide|山岳ガイド',
  '*星舰机械师|starship mechanic|宇宙船の整備士', '*符咒师|talisman scribe|護符師', '*机甲驾驶员|mech pilot|ロボットパイロット',
  '*驯龙人|dragon handler|竜使い', '*星际快递员|interstellar courier|星間配達員', '*亡灵术士学徒|necromancer’s apprentice|死霊術師の弟子',
  '*时空巡警|time patrol officer|時空パトロール隊員', '*魔兽医生|monster veterinarian|魔獣のお医者さん', '*占星师|astrologer|占星術師',
  '*御剑修士|flying-sword cultivator|飛剣の修行者', '*天空海盗|sky pirate|空賊', '*网络潜行者|netrunner|ネットランナー',
  '*傀儡师|puppeteer of living dolls|からくり人形使い',
]

export const SPECIES_POOL: readonly string[] = [
  '人类|human|人間', '*精灵|elf|エルフ', '*矮人|dwarf|ドワーフ', '*兽人|beastfolk|獣人', '*半龙人|half-dragon|半竜人',
  '*机器人|robot|ロボット', '*狐妖|fox spirit|狐の妖', '*史莱姆人|slime person|スライム族', '*半身人|halfling|ハーフリング',
  '*半兽人|orc|オーク', '*哥布林|goblin|ゴブリン', '*蜥蜴人|lizardfolk|リザードマン', '*猫族|cat-folk|猫族', '*狼族|wolf-folk|狼族',
  '*兔族|rabbit-folk|兎族', '*鸟人|bird-folk|鳥人', '*人鱼|merfolk|人魚', '*小妖精|fairy|妖精', '*石魔像|stone golem|ストーンゴーレム',
  '*仿生人|android|アンドロイド', '*幽灵|ghost|幽霊', '*吸血鬼|vampire|吸血鬼', '*有角魔族|horned demon-kin|角のある魔族',
  '*天使后裔|angel-blooded|天使の末裔', '*蘑菇人|mushroom folk|キノコ族', '*树精|dryad|ドライアド', '*巨人后裔|giant-blooded|巨人の末裔',
  '*鬼族|oni|鬼', '*狸猫妖|tanuki spirit|化け狸', '*虫族|insectfolk|虫人', '*发条人偶|clockwork automaton|ぜんまい人形',
  '*外星访客|alien visitor|異星からの来訪者', '*水晶生命|crystal being|結晶生命体', '*熊族|bear-folk|熊族', '*雪人族|yeti-folk|雪男族',
  '*影之民|shadow-folk|影の民', '*星灵|star spirit|星の精',
]

export const SOCIAL_ROLE_POOL: readonly string[] = [
  '平民|commoner|平民', '没落贵族|fallen noble|没落貴族', '商人之子|merchant’s child|商人の子', '退役士兵|retired soldier|退役兵',
  '寺院弟子|temple disciple|寺院の弟子', '城镇官吏|town official|町役人', '流亡者|exile|亡命者', '新人冒险者|novice adventurer|新米冒険者',
  '门派弟子|sect disciple|門派の弟子', '武林世家子弟|scion of a martial clan|武門の家の子', '退隐侠客|retired wanderer|引退した侠客',
  '江湖新人|newcomer to the jianghu|江湖の新参者', '乡绅之子|country squire’s child|郷紳の子', '行会成员|guild member|ギルドの一員',
  '骑士团见习生|knightly order trainee|騎士団の訓練生', '村长之子|village elder’s child|村長の子', '宫廷仆从|palace servant|宮廷の使用人',
  '上班族|office worker|会社員', '学生会成员|student council member|生徒会役員', '打工族|part-time worker|アルバイト',
  '小店店主之子|shopkeeper’s child|商店の子', '社区志愿者|community volunteer|地域ボランティア', '转学生|transfer student|転校生',
  '视频主播|video streamer|動画配信者', '创业者|small business founder|起業家', '新来的租客|new tenant|新しい入居者',
  '孤儿院长大|raised in an orphanage|孤児院育ち', '学者世家出身|from a family of scholars|学者一家の出', '农家子弟|farm family’s child|農家の子',
  '渔村出身|from a fishing village|漁村の出', '游牧部族成员|nomad tribe member|遊牧民の一員', '富商继承人|wealthy merchant’s heir|豪商の跡取り',
  '养子|adopted child|養子', '旅人|traveller|旅人', '隐居者|recluse|隠遁者', '前任护卫|former bodyguard|元護衛',
  '*隐世高人|hidden master|隠れた達人', '*王族继承人|royal heir|王家の継承者', '*隐姓埋名的公主|princess in hiding|身を隠す王女',
  '*被诅咒的血脉|bearer of a cursed bloodline|呪われた血筋', '*神谕代言人|oracle of a god|神託の巫者', '*转生者|reincarnated soul|転生者',
  '*失忆的英雄|amnesiac hero|記憶を失った英雄', '*秘密结社特工|secret society agent|秘密結社の工作員',
]

export const WORLD_POOL: readonly string[] = [
  '剑与魔法的中世纪|medieval sword and sorcery|剣と魔法の中世', '江湖武侠|wuxia martial world|武侠の江湖', '现代都市|modern city|現代都市',
  '乡村田园|countryside village|田園の村', '海港群岛|harbour islands|港の群島', '沙漠商路|desert trade route|砂漠の交易路',
  '群雄割据的武林|rival martial sects|群雄割拠の武林', '江南水乡江湖|southern water-town jianghu|江南水郷の江湖',
  '封建王国边境|frontier of a feudal kingdom|封建王国の辺境', '城堡与骑士的时代|age of castles and knights|城と騎士の時代',
  '现代海边小镇|seaside town of today|現代の海辺の町', '大学城|university district|大学街', '北方雪国|northern snow country|北の雪国',
  '草原游牧之地|steppe nomad lands|草原の遊牧地', '雨林村落|rainforest villages|熱帯雨林の村々', '山中隐村|hidden mountain hamlet|山奥の隠れ里',
  '运河商都|canal trading city|運河の商都', '要塞边疆|fortified frontier|城塞の国境地帯', '古代王朝|ancient dynasty|古代王朝',
  '大航海时代|age of sail|大航海時代', '开拓时代荒野|frontier west|開拓時代の荒野',
  '*蒸汽朋克|steampunk|スチームパンク', '*赛博都市|cyberpunk metropolis|サイバーパンク都市', '*末日废土|post-apocalyptic wasteland|終末の荒野',
  '*星际殖民地|space colony|宇宙植民地', '*仙侠天宫|xianxia celestial court|仙侠の天宮', '*魔法学院都市|magic academy city|魔法学園都市',
  '*浮空群岛|floating sky islands|浮遊する空の群島', '*深海王国|undersea kingdom|海底王国', '*妖怪之乡|land of yokai|妖怪の里',
  '*童话森林|fairy-tale forest|おとぎ話の森', '*平行异世界|parallel otherworld|異世界', '*机械神国|clockwork theocracy|機械仕掛けの神国',
  '*恐龙时代|age of dinosaurs|恐竜時代', '*梦境世界|dream world|夢の世界',
]

export const ERA_POOL: readonly string[] = [
  '古代|ancient times|古代', '中世纪|middle ages|中世', '文艺复兴|renaissance|ルネサンス', '近代|early modern age|近世', '当代|present day|現代',
  '王朝盛世|golden age of a dynasty|王朝の黄金期', '乱世|age of turmoil|乱世', '建国之初|founding of the kingdom|建国の時代',
  '大战之后|years after a great war|大戦後の時代', '几年前|a few years ago|数年前', '九十年代|the 1990s|1990年代',
  '工业时代|industrial age|産業革命期', '二十世纪初|early twentieth century|20世紀初頭',
  '*近未来|near future|近未来', '*遥远未来|far future|遥かな未来', '*神话时代|age of myth|神話の時代', '*史前时代|prehistoric times|先史時代',
]

export const ENVIRONMENT_POOL: readonly string[] = [
  '山村|mountain village|山村', '港口城|port town|港町', '王都|royal capital|王都', '森林小屋|forest cabin|森の小屋',
  '草原帐篷|steppe tent|草原のテント', '雪原哨所|snowfield outpost|雪原の見張り所', '运河小镇|canal town|運河の町',
  '竹林茅屋|bamboo grove hut|竹林の庵', '江边渡口|riverside ferry landing|川辺の渡し場', '山寺门前|mountain temple gate|山寺の門前',
  '客栈后院|courtyard of a wayside inn|旅籠の裏庭', '古城街巷|old walled town lanes|古い城下の路地', '镖局大院|escort agency compound|鏢局の屋敷',
  '药谷|herb valley|薬草の谷', '茶山|tea-terraced hills|茶畑の丘', '边境要塞|border fortress|国境の砦', '山丘修道院|hilltop monastery|丘の修道院',
  '河畔磨坊|riverside mill|川辺の水車小屋', '矿山小镇|mining town|鉱山町', '集市广场|market square|市場の広場', '骑士庄园|knight’s manor|騎士の館',
  '湖畔渔村|lakeside fishing village|湖畔の漁村', '公寓楼|apartment block|集合住宅', '商业街|shopping street|商店街',
  '城郊小区|suburban neighbourhood|郊外の住宅地', '老城区小巷|old town alleys|下町の路地', '大学宿舍|university dormitory|大学の寮',
  '海边小镇|seaside town|海辺の町', '工业区|industrial district|工業地帯', '高层公寓|high-rise flat|高層マンション',
  '乡下老家|grandparents’ country house|田舎の実家', '沙漠绿洲|desert oasis|砂漠のオアシス', '海岛灯塔|island lighthouse|島の灯台',
  '高原牧场|highland pasture|高原の牧場', '沼泽高脚屋|stilt house in the marsh|湿地の高床式の家', '峡谷村落|canyon village|峡谷の集落',
  '火山脚下的村子|village below a volcano|火山のふもとの村', '河上船屋|river barge home|川船の住まい',
  '*浮空岛|floating island|浮島', '*地下城市|underground city|地下都市', '*巨树树屋|giant tree house|巨木のツリーハウス',
  '*废弃空间站|abandoned space station|廃棄された宇宙ステーション', '*魔法塔|wizard’s tower|魔法使いの塔', '*海底穹顶|undersea dome|海底ドーム',
  '*移动城堡|walking castle|動く城', '*妖怪夜市|yokai night market|妖怪の夜市',
]

export const BELIEF_POOL: readonly string[] = [
  '守护家人|protect their family|家族を守る', '追求自由|seek freedom|自由を求める', '偿还旧债|repay an old debt|昔の借りを返す',
  '寻找失踪的兄弟|find a missing sibling|行方不明の兄弟を探す', '成为最强|become the strongest|最強になる', '记录世界|record the world|世界を記録する',
  '赎罪|atone for a mistake|過ちを償う', '守住承诺|keep a promise|約束を守る', '重建故乡|rebuild their hometown|故郷を再建する',
  '开一家自己的店|open a shop of their own|自分の店を開く', '证明自己|prove themselves|自分の力を証明する', '查明真相|uncover the truth|真実を突き止める',
  '帮助弱者|help the weak|弱き者を助ける', '维护师门名誉|uphold their mentor’s honour|師の名誉を守る', '走遍天下|travel the whole world|世界中を旅する',
  '找到归属|find a place to belong|居場所を見つける', '报答恩人|repay a benefactor|恩人に報いる', '守护一片森林|protect a forest|森を守る',
  '学会所有歌谣|learn every song there is|あらゆる歌を覚える', '救治每个能救的人|heal everyone they can|救える人はすべて救う',
  '让家人过上好日子|give their family a better life|家族に楽をさせる', '找回失落的传家宝|recover a lost heirloom|失われた家宝を取り戻す',
  '和平化解争端|settle conflicts peacefully|争いを穏便に収める', '绝不说谎|never tell a lie|決して嘘をつかない',
  '完成师父遗愿|fulfil their master’s last wish|師の遺志を継ぐ', '揭开身世之谜|learn the truth of their birth|出生の秘密を知る',
  '成为传说|become a legend|伝説になる', '守住小镇的平静|keep the town peaceful|町の平穏を守る', '赢得一场大赛|win a great tournament|大きな大会で優勝する',
  '交到真正的朋友|make true friends|本当の友を作る', '画下最美的风景|paint the most beautiful view|最高の景色を描く', '守住秘密|guard a secret|秘密を守り抜く',
  '与过去和解|make peace with the past|過去と和解する', '寻找传说中的菜谱|find a legendary recipe|伝説のレシピを探す',
  '照顾弟弟妹妹|look after younger siblings|弟妹の面倒を見る', '发明改变生活的东西|invent something life-changing|暮らしを変える発明をする',
  '*打倒魔王|defeat the demon lord|魔王を倒す', '*解除自身诅咒|break their own curse|自らの呪いを解く', '*飞升成仙|ascend to immortality|仙人へと昇る',
  '*回到原来的世界|return to their own world|元の世界へ帰る', '*唤醒沉睡的神|wake a sleeping god|眠れる神を目覚めさせる',
]
