import type { Lang } from '../i18n/locales'

/**
 * Profession presets for Scene Character Draw: everyday work outfits, described plainly and modestly in each UI
 * language (the chip fills the description box in the current language).
 */
export interface ProfessionPreset {
  id: string
  label: Readonly<Record<Lang, string>>
  brief: Readonly<Record<Lang, string>>
}

export const STAGE_CAPACITY = 10
export const PROFESSION_CHIP_COUNT = 8

type Row = readonly [id: string, label: readonly [zh: string, en: string, ja: string], brief: readonly [zh: string, en: string, ja: string]]

const ROWS: readonly Row[] = [
  ['doctor', ['医生', 'Doctor', '医師'], ['一位医生，身穿及膝白大褂，内搭浅蓝衬衫和深色长裤，脖子上挂着听诊器。', 'A doctor in a knee-length white coat over a pale blue shirt and dark trousers, a stethoscope around the neck.', '膝丈の白衣に水色のシャツと濃い色のズボン、首に聴診器をかけた医師。']],
  ['teacher', ['教师', 'Teacher', '教師'], ['一位教师，穿着扣好的开衫、带领衬衫和西裤，手拿一本书和一支粉笔。', 'A teacher in a buttoned cardigan, collared shirt and slacks, holding a book and a piece of chalk.', 'ボタンを留めたカーディガンに襟付きシャツとスラックス姿で、本とチョークを持つ教師。']],
  ['lawyer', ['律师', 'Lawyer', '弁護士'], ['一位律师，身穿深色西装并系领带，提着皮质公文包。', 'A lawyer in a dark business suit and tie, carrying a leather briefcase.', '濃い色のスーツにネクタイを締め、革の書類かばんを持つ弁護士。']],
  ['chef', ['厨师', 'Chef', 'シェフ'], ['一位厨师，身穿白色双排扣厨师服、格纹长裤和围裙，戴着高高的厨师帽。', 'A chef in a white double-breasted jacket, checked trousers, apron and tall toque.', '白いダブルのコックコートにチェックのズボン、エプロンと高いコック帽のシェフ。']],
  ['barista', ['咖啡师', 'Barista', 'バリスタ'], ['一位咖啡师，穿长袖衬衫和棕色工作围裙，手端一杯咖啡。', 'A barista in a long-sleeved shirt and a brown work apron, holding a coffee cup.', '長袖シャツに茶色の作業エプロンを着け、コーヒーカップを持つバリスタ。']],
  ['firefighter', ['消防员', 'Firefighter', '消防士'], ['一位消防员，身穿带反光条的整套消防服和消防裤，戴着头盔。', 'A firefighter in a full turnout coat and trousers with reflective stripes and a helmet.', '反射材付きの防火衣とズボン一式にヘルメットをかぶった消防士。']],
  ['nurse', ['护士', 'Nurse', '看護師'], ['一位护士，穿宽松的青绿色护士服上衣和长裤、软底鞋，手拿写字板。', 'A nurse in loose teal scrubs with trousers and soft shoes, a clipboard in hand.', 'ゆったりした青緑のスクラブとズボン、柔らかい靴でクリップボードを持つ看護師。']],
  ['police', ['警察', 'Police officer', '警察官'], ['一位警察，身穿藏青色制服衬衫、长裤、执勤夹克并戴警帽。', 'A police officer in a navy uniform shirt, trousers, duty jacket and cap.', '紺の制服シャツとズボンに勤務用ジャケット、制帽の警察官。']],
  ['pilot', ['飞行员', 'Pilot', 'パイロット'], ['一位民航飞行员，身穿带金色袖条的藏青制服外套、白衬衫和长裤，戴着机长帽。', 'An airline pilot in a navy uniform jacket with gold stripes, white shirt, trousers and cap.', '金の袖章が付いた紺の制服ジャケットに白シャツとズボン、制帽のパイロット。']],
  ['farmer', ['农夫', 'Farmer', '農家'], ['一位农夫，穿牛仔背带裤、格子衬衫和靴子，戴草帽，扛着锄头。', 'A farmer in denim overalls, a plaid shirt, boots and a straw hat, carrying a hoe.', 'デニムのオーバーオールにチェックのシャツ、長靴と麦わら帽子で鍬を担ぐ農家。']],
  ['librarian', ['图书管理员', 'Librarian', '司書'], ['一位图书管理员，穿毛衣背心、长裙或长裤，戴眼镜，抱着一摞书。', 'A librarian in a sweater vest, long skirt or trousers and glasses, holding a stack of books.', 'ニットベストに長いスカートかズボン、眼鏡をかけて本の束を抱える司書。']],
  ['mechanic', ['机械师', 'Mechanic', '整備士'], ['一位机械师，穿沾着油污的连体工作服和靴子，手拿扳手。', 'A mechanic in grease-stained work coveralls and boots, holding a wrench.', '油汚れの付いたつなぎの作業服と安全靴で、レンチを持つ整備士。']],
  ['scientist', ['科学家', 'Scientist', '科学者'], ['一位科学家，穿实验服，戴护目镜和手套，手拿烧瓶。', 'A scientist in a lab coat, safety goggles and gloves, holding a flask.', '白衣に保護ゴーグルと手袋を着け、フラスコを持つ科学者。']],
  ['gardener', ['园丁', 'Gardener', '庭師'], ['一位园丁，系帆布围裙，穿长袖衬衫、长裤和雨靴，拿着修枝剪。', 'A gardener in a canvas apron, long-sleeved shirt, trousers and rubber boots, with pruning shears.', '帆布のエプロンに長袖シャツとズボン、ゴム長靴で剪定ばさみを持つ庭師。']],
  ['postal', ['邮递员', 'Postal carrier', '郵便配達員'], ['一位邮递员，穿制服外套和长裤，戴帽子，背着邮包。', 'A postal carrier in a uniform jacket, trousers and cap, with a mail satchel.', '制服の上着とズボンに帽子をかぶり、郵便かばんを提げた配達員。']],
  ['architect', ['建筑师', 'Architect', '建築家'], ['一位建筑师，穿利落的西装外套、衬衫和长裤，夹着卷起的图纸。', 'An architect in a smart blazer, shirt and trousers, carrying rolled blueprints.', 'きちんとしたジャケットにシャツとズボン姿で、丸めた図面を抱える建築家。']],
  ['photographer', ['摄影师', 'Photographer', '写真家'], ['一位摄影师，穿多口袋马甲、长袖衬衫和工装裤，拿着相机。', 'A photographer in a utility vest, long-sleeved shirt and cargo trousers with a camera.', 'ポケットの多いベストに長袖シャツとカーゴパンツ、カメラを持つ写真家。']],
  ['carpenter', ['木匠', 'Carpenter', '大工'], ['一位木匠，穿工作衬衫、结实的长裤和靴子，系着工具腰带，手拿锤子。', 'A carpenter in a work shirt, tool belt, sturdy trousers and boots, holding a hammer.', '作業シャツに工具ベルト、丈夫なズボンとブーツで金づちを持つ大工。']],
  ['paramedic', ['急救员', 'Paramedic', '救急隊員'], ['一位急救员，穿高可见度外套、制服长裤和靴子，提着急救箱。', 'A paramedic in a high-visibility jacket, uniform trousers and boots, carrying a medical kit.', '高視認性ジャケットに制服のズボンとブーツで、救急バッグを持つ救急隊員。']],
  ['musician', ['音乐家', 'Musician', '音楽家'], ['一位音乐家，穿深色演奏礼服，手持小提琴。', 'A musician in a dark concert suit, holding a violin.', '濃い色の演奏会用スーツを着て、バイオリンを持つ音楽家。']],
  ['flight-attendant', ['空乘', 'Flight attendant', '客室乗務員'], ['一位空乘，穿合身的藏青制服外套并系丝巾，搭配同色长裤和低跟鞋，推着一个小登机箱。', 'A flight attendant in a tailored navy uniform blazer with a neck scarf, matching trousers and low-heeled shoes, wheeling a small cabin bag.', '紺の制服ジャケットにスカーフ、揃いのズボンとローヒールで、小さな機内用キャリーを引く客室乗務員。']],
  ['train-attendant', ['列车员', 'Train attendant', '車掌'], ['一位列车员，穿带铜扣的墨绿制服外套和长裤，戴大檐帽，手拿检票钳。', 'A train attendant in a dark green uniform jacket with brass buttons, trousers and a peaked cap, holding a ticket punch.', '真鍮ボタンの深緑の制服ジャケットとズボンに制帽をかぶり、改札鋏を持つ車掌。']],
  ['ship-captain', ['船长', 'Ship captain', '船長'], ['一位船长，穿带金色肩章的白色双排扣制服、深色长裤，戴船长帽，手拿望远镜。', 'A ship captain in a white double-breasted officer’s jacket with gold epaulettes, dark trousers and a peaked cap, holding binoculars.', '金の肩章付きの白いダブルの制服に濃い色のズボン、船長帽をかぶり双眼鏡を持つ船長。']],
  ['secretary', ['秘书', 'Secretary', '秘書'], ['一位秘书，穿整洁的衬衫、扣好的开衫或西装外套和西裤，拿着记事本和笔。', 'A secretary in a neat blouse, a buttoned cardigan or blazer and tailored trousers, holding a planner and a pen.', 'きちんとしたブラウスにカーディガンかジャケット、テーラードパンツ姿で、手帳とペンを持つ秘書。']],
  ['engineer', ['工程师', 'Engineer', 'エンジニア'], ['一位工程师，在工作衬衫外穿高可见度背心，配结实长裤和安全靴，戴白色安全帽，拿着显示图纸的平板。', 'An engineer in a high-visibility vest over a work shirt, sturdy trousers, safety boots and a white hard hat, holding a tablet with drawings.', '作業シャツの上に高視認性ベスト、丈夫なズボンと安全靴、白いヘルメットで図面を表示したタブレットを持つエンジニア。']],
  ['veterinarian', ['兽医', 'Veterinarian', '獣医'], ['一位兽医，绿色护理服外披敞开的白大褂，穿长裤和软底鞋，脖子上挂着听诊器，怀里抱着一只小猫。', 'A veterinarian in green scrubs under an open white coat, trousers and soft shoes, a stethoscope around the neck and a kitten in their arms.', '緑のスクラブの上に白衣を羽織り、ズボンと柔らかい靴、首に聴診器をかけて子猫を抱く獣医。']],
  ['archaeologist', ['考古学家', 'Archaeologist', '考古学者'], ['一位考古学家，穿卷起袖子的卡其色野外衬衫、工装裤和靴子，戴宽檐帽，拿着毛刷和小铲。', 'An archaeologist in a khaki field shirt with rolled sleeves, cargo trousers, boots and a wide-brimmed hat, holding a brush and a trowel.', '袖をまくったカーキのフィールドシャツにカーゴパンツとブーツ、つば広帽をかぶり刷毛とこてを持つ考古学者。']],
  ['stage-singer', ['舞台歌手', 'Stage singer', 'ステージ歌手'], ['一位舞台歌手，穿长袖及地的缎面演出服，手握舞台麦克风。', 'A stage singer in a long-sleeved, floor-length satin performance outfit, holding a stage microphone.', '長袖で床まで届くサテンの舞台衣装を着て、ステージ用マイクを持つ歌手。']],
  ['fitness-coach', ['健身教练', 'Fitness coach', 'フィットネスコーチ'], ['一位健身教练，穿宽松运动T恤、运动长裤和跑鞋，挂着哨子，拿着水壶。', 'A fitness coach in a loose athletic T-shirt, full-length track trousers and running shoes, with a whistle and a water bottle.', 'ゆったりしたスポーツTシャツに長いトラックパンツとランニングシューズ、笛と水筒を持つフィットネスコーチ。']],
  ['racing-driver', ['赛车手', 'Racing driver', 'レーサー'], ['一位赛车手，穿全身防火赛车服、手套和赛车靴，腋下夹着头盔，服装上没有任何品牌标志。', 'A racing driver in a full-length fire-resistant racing suit with plain panels, gloves and racing boots, carrying a helmet under one arm.', 'ロゴのない全身耐火レーシングスーツにグローブとレーシングブーツ姿で、ヘルメットを小脇に抱えるレーサー。']],
  ['maid', ['女仆', 'Maid', 'メイド'], ['一位家政女仆，穿长袖及踝的深色工作裙、朴素的白围裙和平底鞋，拿着鸡毛掸子。', 'A housekeeping maid in a long-sleeved, ankle-length dark work dress, a plain white apron and flat shoes, holding a feather duster.', '長袖でくるぶし丈の濃い色の仕事着ドレスに無地の白いエプロン、平たい靴で羽ぼうきを持つメイド。']],
  ['server', ['餐厅服务员', 'Restaurant server', 'ホールスタッフ'], ['一位餐厅服务员，穿白色带领衬衫、黑色马甲、黑色长围裙和长裤，端着放有两只餐盘的托盘。', 'A restaurant server in a white collared shirt, black waistcoat, long black apron and trousers, carrying a tray with two plates.', '白い襟付きシャツに黒いベストと黒いロングエプロン、ズボン姿で、皿を二枚載せたトレーを運ぶホールスタッフ。']],
  ['bartender', ['调酒师', 'Bartender', 'バーテンダー'], ['一位调酒师，穿挽起袖子的熨烫衬衫、深色马甲和长裤，系领结，摇着雪克壶。', 'A bartender in a pressed shirt with rolled sleeves, a dark waistcoat, bow tie and trousers, shaking a cocktail shaker.', '袖をまくったアイロンの効いたシャツに濃い色のベスト、蝶ネクタイとズボンでシェーカーを振るバーテンダー。']],
  ['pastry-chef', ['甜点师', 'Pastry chef', 'パティシエ'], ['一位甜点师，穿白色厨师服、浅色围裙和长裤，戴软质烘焙帽，拿着裱花袋和一块小蛋糕。', 'A pastry chef in a white chef’s jacket, a pastel apron, trousers and a soft baker’s cap, holding a piping bag and a small cake.', '白いコックコートに淡い色のエプロンとズボン、柔らかい製菓帽で絞り袋と小さなケーキを持つパティシエ。']],
  ['hotel-manager', ['酒店经理', 'Hotel manager', 'ホテル支配人'], ['一位酒店经理，穿剪裁合身的炭灰色西装、白衬衫并系领带，佩戴姓名牌，拿着房卡和写字板。', 'A hotel manager in a well-cut charcoal suit, white shirt and tie with a name badge, holding a key card and a clipboard.', '仕立ての良いチャコールのスーツに白シャツとネクタイ、名札を付け、カードキーとクリップボードを持つホテル支配人。']],
]

export const PROFESSION_PRESETS: readonly ProfessionPreset[] = ROWS.map(([id, [zh, en, ja], [briefZh, briefEn, briefJa]]) => ({
  id, label: { zh, en, ja }, brief: { zh: briefZh, en: briefEn, ja: briefJa },
}))

/** A random selection of chips; the shuffle button draws a new one. */
export function shuffleProfessions(count = PROFESSION_CHIP_COUNT, random: () => number = Math.random): ProfessionPreset[] {
  const pool = [...PROFESSION_PRESETS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, count)
}

/** Stage ids after a new character arrives: it enters only while slots are free. */
export function enterStage(stage: readonly string[], id: string): string[] {
  if (stage.includes(id) || stage.length >= STAGE_CAPACITY) return [...stage]
  return [...stage, id]
}
