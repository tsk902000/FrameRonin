// Original FrameRonin option pools for the appearance fields of the random character designer.
// Entries are "中文|English|日本語"; a leading "*" marks an unusual option that the "regular" filter leaves out.
// Non-"*" options here are drawn in every regular setting, so they stay neutral between wuxia, fantasy and modern.

export const HAIR_POOL: readonly string[] = [
  '短碎发|short tousled hair|無造作な短髪', '高马尾|high ponytail|高いポニーテール', '低双辫|low twin braids|低い二つ編み',
  '齐肩直发|shoulder-length straight hair|肩までのストレートヘア', '寸头|buzz cut|丸刈り', '发髻|topknot bun|頭頂のまげ',
  '波浪长发|long wavy hair|長いウェーブヘア', '侧分短发|side-parted short hair|サイド分けの短髪', '丸子头|space buns|ダブルお団子',
  '低马尾|low ponytail|低いポニーテール', '单侧麻花辫|single side braid|片側の三つ編み', '齐下巴短发|chin-length bob|あご丈のボブ',
  '蘑菇头|bowl cut|マッシュルームカット', '及腰长直发|waist-length straight hair|腰までのストレートヘア', '卷曲短发|short curly hair|短い巻き毛',
  '蓬松爆炸头|big afro|ボリュームのあるアフロ', '脏辫|locs|ドレッドロックス', '平头|crew cut|スポーツ刈り', '光头|shaved head|スキンヘッド',
  '半扎发|half-up hair|ハーフアップ', '利落的盘发|neat updo|すっきりしたまとめ髪', '编发头冠|braided crown|編み込みの冠ヘア',
  '双马尾|twin tails|ツインテール', '乱蓬蓬的长发|messy long hair|ぼさぼさの長髪', '后梳背头|slicked-back hair|オールバック',
  '中分长发|centre-parted long hair|センター分けの長髪', '狼尾发型|wolf cut|ウルフカット', '参差的碎刘海|uneven choppy fringe|不揃いな前髪',
  '厚刘海短发|short hair with a heavy fringe|重めの前髪の短髪', '卷发高马尾|curly high ponytail|巻き髪のポニーテール',
  '多股细辫|many thin braids|細い三つ編みをたくさん', '盘在头上的长辫|braids wound around the head|頭に巻いた三つ編み',
  '侧剃短发|undercut|ツーブロック', '小冠束起的长发|long hair tied under a small crown|小冠で結った長髪',
  '披肩长发|loose hair over the shoulders|肩に流した長髪', '遮住一只眼的刘海|fringe covering one eye|片目を隠す前髪',
  '天然卷|natural waves|天然パーマ', '低发髻|low bun|低いお団子', '编发马尾|braided ponytail|編み込みポニーテール',
  '毛躁短发|frizzy short hair|はねた短髪', '长鬓角短发|short hair with long sideburns|もみあげの長い短髪', '鲻鱼头|mullet|マレット',
  '齐刘海波波头|blunt bob|ぱっつんボブ', '一根翘起的呆毛|single sticking-up strand|アホ毛', '公主切|hime cut|姫カット',
  '头顶冲天辫|sprout ponytail on top|頭のてっぺんの小さな結び髪',
  '*刺猬头|spiky hedgehog hair|ツンツン頭', '*会发光的发丝|glowing strands|光る髪', '*飘浮的长发|floating long hair|宙に漂う長髪',
  '*羽毛状头发|feather-like hair|羽根のような髪', '*火焰般的头发|hair like flickering flames|炎のように揺れる髪',
]

export const HAIR_COLOUR_POOL: readonly string[] = [
  '黑色|black|黒', '深棕色|dark brown|焦げ茶', '栗色|chestnut|栗色', '金色|blond|金髪', '红铜色|copper red|赤銅色', '灰白色|ash grey|灰色',
  '浅棕色|light brown|明るい茶色', '蜂蜜色|honey blond|はちみつ色', '铂金色|platinum blond|プラチナブロンド', '草莓金|strawberry blond|ストロベリーブロンド',
  '赤褐色|auburn|赤褐色', '火红色|bright red|鮮やかな赤', '泛蓝光的黑色|blue-black|青みがかった黒', '炭灰色|charcoal grey|チャコールグレー',
  '银灰色|silver grey|シルバーグレー', '雪白色|white|白髪', '花白|salt-and-pepper|ごま塩', '姜黄色|ginger|ジンジャー', '沙金色|sandy blond|サンディブロンド',
  '红木色|mahogany|マホガニー', '黑发挑染金色|black with blond streaks|金のメッシュ入りの黒髪', '晒褪色的棕色|sun-bleached brown|日に焼けて色褪せた茶髪',
  '灰棕色|ash brown|アッシュブラウン', '焦糖色|caramel|キャラメル色',
  '*银白色|silver white|銀白色', '*青蓝色|teal blue|青緑', '*樱粉色|cherry pink|桜色', '*紫蓝渐变|purple-to-blue gradient|紫から青のグラデーション',
  '*薄荷绿|mint green|ミントグリーン', '*薰衣草紫|lavender|ラベンダー色', '*天蓝色|sky blue|空色', '*橘色|tangerine|オレンジ色',
  '*彩虹色|rainbow|虹色', '*翠绿色|emerald green|エメラルドグリーン', '*深紫色|deep violet|深紫', '*金属银|metallic silver|メタリックシルバー',
  '*黑白双色|split black and white|白黒ツートン', '*珊瑚粉|coral pink|コーラルピンク',
]

export const EYES_POOL: readonly string[] = [
  '深褐色眼睛|dark brown eyes|焦げ茶の瞳', '琥珀色眼睛|amber eyes|琥珀色の瞳', '灰蓝色眼睛|grey-blue eyes|灰青色の瞳', '绿色眼睛|green eyes|緑の瞳',
  '下垂眼|droopy eyes|たれ目', '锐利细眼|sharp narrow eyes|鋭い切れ長の目', '黑色眼睛|black eyes|黒い瞳', '浅褐色眼睛|hazel eyes|ヘーゼルの瞳',
  '天蓝色眼睛|sky-blue eyes|空色の瞳', '深蓝色眼睛|deep blue eyes|深い青の瞳', '灰色眼睛|grey eyes|灰色の瞳', '橄榄绿眼睛|olive-green eyes|オリーブ色の瞳',
  '圆圆的大眼睛|large round eyes|大きな丸い目', '上挑的猫眼|upturned cat-like eyes|つり目', '杏眼|almond-shaped eyes|アーモンド形の目',
  '单眼皮|single-lidded eyes|一重まぶた', '双眼皮|double-lidded eyes|二重まぶた', '总是笑眯眯的眼睛|smiling squinted eyes|いつも笑っている細目',
  '深邃的眼窝|deep-set eyes|彫りの深い目元', '浓密的睫毛|thick eyelashes|濃いまつげ', '疲惫的黑眼圈|tired dark circles|目の下のくま',
  '炯炯有神的眼睛|bright, lively eyes|生き生きとした目', '困倦的半睁眼|sleepy half-closed eyes|眠たげな半目', '单眼戴眼罩|eyepatch over one eye|片目に眼帯',
  '眼角笑纹|laugh lines at the eyes|目尻の笑いじわ', '温柔的眼神|gentle gaze|優しいまなざし', '警惕的眼神|wary gaze|警戒した目つき',
  '小而圆的眼睛|small round eyes|小さな丸い目', '眼距偏宽|wide-set eyes|離れ気味の目',
  '*异色瞳|heterochromatic eyes|オッドアイ', '*发光的金瞳|glowing golden eyes|光る金の瞳', '*竖瞳|slit pupils|縦長の瞳孔',
  '*星形瞳孔|star-shaped pupils|星形の瞳', '*全黑的眼睛|all-black eyes|真っ黒な目', '*机械义眼|mechanical eye|機械の義眼',
  '*紫色眼睛|violet eyes|紫の瞳', '*深红色眼睛|crimson eyes|深紅の瞳', '*银色眼睛|silver eyes|銀の瞳', '*额头的第三只眼|a third eye on the forehead|額の第三の目',
]

export const FACE_POOL: readonly string[] = [
  '雀斑|freckles|そばかす', '圆脸|round face|丸顔', '方下巴|square jaw|角ばったあご', '浓眉|thick eyebrows|太い眉', '酒窝|dimples|えくぼ',
  '高鼻梁|high nose bridge|高い鼻筋', '温和的微笑|gentle smile|穏やかな微笑み', '坚毅的表情|determined expression|意志の強い表情',
  '鹅蛋脸|oval face|卵形の顔', '心形脸|heart-shaped face|ハート形の顔', '长脸|long face|面長', '高颧骨|high cheekbones|高い頬骨',
  '尖下巴|pointed chin|とがったあご', '宽额头|broad forehead|広い額', '细眉|thin eyebrows|細い眉', '一字眉|straight brows|一文字眉',
  '八字眉|worried slanted brows|困り眉', '鹰钩鼻|hooked nose|わし鼻', '圆鼻头|button nose|ちょこんとした鼻', '宽鼻翼|broad nose|小鼻の張った鼻',
  '小虎牙|small fang tooth|八重歯', '圆鼓鼓的脸颊|soft round cheeks|ふっくらした頬', '络腮胡|full beard|ひげ面', '山羊胡|goatee|やぎひげ',
  '八字胡|moustache|口ひげ', '胡茬|stubble|無精ひげ', '修剪整齐的短须|neatly trimmed beard|整えた短いひげ', '抿嘴的笑|tight-lipped smile|口を結んだ笑み',
  '骄傲的神情|proud expression|誇らしげな表情', '害羞的神情|shy expression|はにかんだ表情', '冷淡的神情|cool, distant expression|クールな表情',
  '爽朗的大笑|hearty grin|豪快な笑顔', '若有所思|thoughtful look|物思いにふける顔', '严肃的神情|stern expression|厳しい表情',
  '调皮的笑|mischievous grin|いたずらっぽい笑み', '额头的皱纹|lined forehead|額のしわ', '晒红的鼻头|sun-reddened nose|日焼けで赤い鼻',
  '嘴角的小痣|small mole by the mouth|口元のほくろ', '分明的下颌线|defined jawline|すっきりしたあごの線',
  '*半张面具|half mask|半分の仮面', '*部族纹样面彩|tribal face paint|顔の紋様ペイント', '*覆着鳞片的脸颊|scaled cheeks|うろこのある頬',
]

export const SKIN_POOL: readonly string[] = [
  '白皙|fair skin|色白の肌', '小麦色|wheat-toned skin|小麦色の肌', '古铜色|bronze skin|ブロンズ色の肌', '深棕色|deep brown skin|深い褐色の肌',
  '晒伤的脸颊|sunburnt cheeks|日焼けした頬', '浅米色|light beige skin|明るいベージュの肌', '橄榄色|olive skin|オリーブ色の肌',
  '暖棕色|warm brown skin|温かみのある褐色の肌', '乌木色|ebony skin|黒檀色の肌', '红润的气色|rosy complexion|血色のよい肌',
  '苍白的气色|pale complexion|青白い肌', '健康的晒黑|healthy tan|健康的な日焼け', '饱经风霜的皮肤|weathered skin|風雨にさらされた肌',
  '干活留下的晒痕|farmer’s tan lines|作業でついた日焼け跡', '带白斑的皮肤|vitiligo patches|白斑のある肌', '容易泛红的脸颊|easily flushed cheeks|赤らみやすい頬',
  '金棕色|golden brown skin|黄金色がかった褐色の肌', '冷调的白皙|cool porcelain skin|透き通るような白い肌',
  '*淡蓝色皮肤|pale blue skin|淡い青の肌', '*覆有细鳞|fine scales|細かなうろこ', '*淡绿色皮肤|pale green skin|淡い緑の肌',
  '*石灰色皮肤|stone-grey skin|石灰色の肌', '*星点斑纹|skin dotted with starry specks|星のような斑点のある肌', '*树皮纹理|bark-textured skin|樹皮のような肌',
  '*半透明的皮肤|translucent skin|半透明の肌', '*淡紫色皮肤|lilac skin|藤色の肌',
]

export const PHYSIQUE_POOL: readonly string[] = [
  '纤细|slender|細身', '结实|sturdy|がっしり', '健壮|muscular|筋肉質', '圆润|plump|ふくよか', '高挑|lanky|ひょろりとした', '矮壮|stocky|ずんぐりした',
  '匀称|well-proportioned|均整の取れた', '运动型|athletic|アスリート体型', '精瘦|wiry|引き締まった細身', '宽肩|broad-shouldered|肩幅の広い',
  '小巧|compact|小柄', '手长脚长|long-limbed|手足の長い', '魁梧|heavyset|大柄でたくましい', '挺拔|upright and lean|すらりと背筋の伸びた',
  '*巨人般魁伟|giant-like|巨人のような体格',
]

export const HEIGHT_POOL: readonly string[] = [
  '偏矮|short|低め', '中等身高|average height|平均的な身長', '偏高|tall|高め', '稍矮|a little short|やや低め', '稍高|a little tall|やや高め',
  '*非常高大|very tall|とても背が高い', '*非常矮小|very short|とても小柄', '*比门框还高|taller than a doorway|戸口より背が高い',
]

export const MARKS_POOL: readonly string[] = [
  '眉骨上的旧伤疤|old scar over the brow|眉の上の古傷', '脸颊上的创可贴|bandage on the cheek|頬のばんそうこう', '耳上的小金环|small gold ear ring|耳の小さな金の輪',
  '手背纹身|tattoo on the back of the hand|手の甲のタトゥー', '缺了一颗门牙|missing front tooth|前歯が一本欠けている', '额前一缕白发|white streak in the fringe|前髪の一房の白髪',
  '鼻梁上的横疤|scar across the nose|鼻筋を横切る傷', '下巴上的小疤|small chin scar|あごの小さな傷', '手臂上的烧伤痕|burn scar on the arm|腕のやけど跡',
  '泪痣|mole under the eye|泣きぼくろ', '满手老茧|calloused hands|たこだらけの手', '沾着墨迹的指尖|ink-stained fingers|インクで汚れた指先',
  '缠着绷带的手指|bandaged fingers|包帯を巻いた指', '有缺口的耳朵|notched ear|欠けた耳', '断过的鼻梁|once-broken nose|一度折れた鼻筋',
  '护目镜晒痕|goggle tan lines|ゴーグルの日焼け跡', '颈间旧伤疤|old scar on the neck|首の古傷', '前臂上的星形纹身|star tattoo on the forearm|前腕の星のタトゥー',
  '肩头的家徽刺青|family crest tattoo on the shoulder|肩の家紋の入れ墨', '小鼻钉|small nose stud|小さな鼻ピアス', '一排耳钉|row of ear studs|耳に並んだピアス',
  '脸上沾的颜料|smudge of paint on the face|顔についた絵の具', '脸颊上的煤灰|soot on the cheek|頬のすす', '木制义腿|wooden prosthetic leg|木の義足',
  '鬓角的白发|grey at the temples|こめかみの白髪', '断眉|split eyebrow|切れた眉', '手腕上的红绳|red string around the wrist|手首の赤い糸',
  '脸颊上的胎记|birthmark on the cheek|頬のあざ', '嘴角的小伤口|cut at the corner of the mouth|口元の切り傷', '耳后的小纹身|tiny tattoo behind the ear|耳の後ろの小さなタトゥー',
  '满是旧伤的指节|scarred knuckles|傷だらけの拳', '晒出雀斑的手臂|sun-freckled arms|そばかすの散った腕', '牙齿矫正器|braces on the teeth|歯の矯正器具',
  '额头缠着绷带|bandage around the forehead|額の包帯', '脸颊上的抓痕|scratch marks on one cheek|片頬のひっかき傷',
  '*发光的纹路|glowing markings|光る紋様', '*额头的符文|rune on the forehead|額のルーン', '*发光的掌心印记|glowing palm sigil|光る掌の印',
  '*龙鳞状胎记|dragon-scale birthmark|竜鱗のあざ', '*脸上发光的裂纹|glowing cracks on the face|顔に走る光るひび', '*头上的小角|small horns|小さな角',
  '*尖耳朵|pointed ears|とがった耳', '*淡淡的光环|faint halo|かすかな光輪', '*自己会动的影子|a shadow that moves on its own|勝手に動く影',
  '*机械义手|mechanical prosthetic arm|機械の義手',
]
