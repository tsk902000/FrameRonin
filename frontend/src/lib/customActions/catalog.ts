import type { Lang } from '../../i18n/locales'
import type { MotionKind } from './motions'
import type { Facing, GuideView } from './poses'

export const CATALOG_VERSION = 'local-1'
export const WEAPON_TYPES = ['sword', 'dagger', 'spear', 'axe', 'bow', 'staff'] as const
export type WeaponType = typeof WEAPON_TYPES[number]
export const CATEGORIES = ['basic', 'sword', 'dagger', 'spear', 'axe', 'bow', 'staff', 'other', 'magic', 'max2'] as const
export type ActionCategory = typeof CATEGORIES[number]
export const MIN_FRAMES = 1
export const MAX_FRAMES = 10

export interface CatalogAction {
  id: string
  category: ActionCategory
  motion: MotionKind
  facing: Facing
  frames: number
  loop: boolean
  names: Record<Lang, string>
  /** Animation name used in exports. Lowercase ASCII and unique. */
  slug: string
  prompt: string
  /** Prompt used when the character casts spells instead of using weapons. */
  spell?: string
  /** Prompt used when the action's weapon is drawn in the hand; `prompt` then serves empty hands and spell casting. */
  armed?: string
  /** The action asks for a small spell effect. */
  effects?: boolean
  /** Facing text when it differs from the three base facings (the three-quarter views). */
  facingText?: string
  /** The three-quarter view its pose guide is drawn in; `facing` then names the nearest straight view. */
  view?: GuideView
  /** Weapon drawn with the action when it is not implied by the category. */
  weapon?: WeaponType
  /** What the hand holds when that is not the weapon's own kind: the Max+2 hammer is laid over the axe's weapon layer. */
  held?: string
  /** Max+2 layout clip this action fills. */
  maxClip?: string
}

type Row = [id: string, category: ActionCategory, motion: MotionKind, facing: Facing, frames: number, loop: 0 | 1, en: string, zh: string, ja: string, prompt: string]

/** How much an idle moves. Without a measure the model draws six near-identical frames and the loop looks frozen. */
const BREATHING = 'the chest and shoulders rise one or two pixels by the middle frames and settle back, with hair and cloth following'

const ROWS: Row[] = [
  ['a001', 'basic', 'idle', 'down', 6, 1, 'Idle · down', '待机 · 朝下', '待機・下向き', `standing idle with gentle breathing: ${BREATHING}`],
  ['a002', 'basic', 'idle', 'left', 6, 1, 'Idle · left', '待机 · 朝左', '待機・左向き', `standing idle with gentle breathing: ${BREATHING}`],
  ['a003', 'basic', 'idle', 'up', 6, 1, 'Idle · up', '待机 · 朝上', '待機・上向き', `standing idle with gentle breathing, seen from behind: ${BREATHING}`],
  ['a004', 'basic', 'walk', 'down', 6, 1, 'Walk · down', '行走 · 朝下', '歩行・下向き', 'walking cycle with alternating steps'],
  ['a005', 'basic', 'walk', 'left', 6, 1, 'Walk · left', '行走 · 朝左', '歩行・左向き', 'walking cycle with alternating steps'],
  ['a006', 'basic', 'walk', 'up', 6, 1, 'Walk · up', '行走 · 朝上', '歩行・上向き', 'walking cycle seen from behind'],
  ['a007', 'basic', 'run', 'down', 6, 1, 'Run · down', '奔跑 · 朝下', '走り・下向き', 'running cycle with long strides'],
  ['a008', 'basic', 'run', 'left', 6, 1, 'Run · left', '奔跑 · 朝左', '走り・左向き', 'running cycle with long strides and a forward lean'],
  ['a009', 'basic', 'run', 'up', 6, 1, 'Run · up', '奔跑 · 朝上', '走り・上向き', 'running cycle seen from behind'],
  ['a010', 'basic', 'jump', 'down', 6, 0, 'Jump · down', '跳跃 · 朝下', 'ジャンプ・下向き', 'crouch, take off, airborne, land'],
  ['a011', 'basic', 'jump', 'left', 6, 0, 'Jump · left', '跳跃 · 朝左', 'ジャンプ・左向き', 'crouch, take off, airborne, land'],
  ['a012', 'basic', 'hurt', 'left', 3, 0, 'Hurt', '受伤', '被ダメージ', 'recoils backward from a hit'],
  ['a013', 'basic', 'stun', 'down', 4, 1, 'Stunned', '眩晕', '気絶', 'dazed and swaying on the spot: the head and body tip toward one side, then toward the other, with the knees bent and the arms hanging loose'],
  ['a014', 'basic', 'fall', 'left', 5, 0, 'Knocked down', '倒地', 'ダウン', 'knocked off balance and falls onto the back'],
  ['a015', 'basic', 'guard', 'left', 3, 1, 'Guard', '防御', '防御', 'braced defensive stance with raised forearms'],
  ['a016', 'basic', 'item', 'down', 4, 0, 'Use item', '使用道具', 'アイテム使用', 'raises a small potion to drink it'],
  ['a017', 'basic', 'crouch', 'down', 4, 0, 'Crouch and rise', '下蹲起身', 'しゃがんで立つ', 'squats down and stands back up'],
  ['a018', 'basic', 'roll', 'left', 6, 0, 'Dodge roll', '翻滚闪避', '回避ロール', 'tucks and rolls forward along the ground'],
  ['a019', 'basic', 'sit', 'down', 3, 0, 'Sit down', '坐下', '座る', 'lowers into a seated pose'],
  ['a020', 'basic', 'wave', 'down', 4, 1, 'Wave', '挥手', '手を振る', 'waves one raised hand'],
  ['a021', 'basic', 'cheer', 'down', 4, 1, 'Cheer', '欢呼', '歓声', 'both arms raised in celebration'],
  ['a022', 'basic', 'death', 'left', 6, 0, 'Defeated', '阵亡', '倒れる', 'sinks to the knees and collapses face down'],
  ['a023', 'basic', 'punch', 'left', 5, 0, 'Punch', '出拳', 'パンチ', 'steps in with a straight punch'],
  ['a024', 'basic', 'kick', 'left', 5, 0, 'Kick', '踢腿', 'キック', 'front kick with a raised knee'],
  ['a025', 'basic', 'push', 'left', 4, 1, 'Push', '推动', '押す', 'leans in and pushes a heavy block'],
  ['a026', 'basic', 'pick', 'left', 4, 0, 'Pick up', '拾取', '拾う', 'bends down to pick something up'],
  ['a027', 'basic', 'climb', 'up', 4, 1, 'Climb', '攀爬', 'よじ登る', 'climbs a ladder with alternating hands'],
  ['a028', 'basic', 'talk', 'down', 4, 1, 'Talk', '说话', '会話', 'talks with lively hand gestures: one open hand lifts out to the side, then the other'],
  ['a101', 'sword', 'weaponIdle', 'left', 4, 1, 'Sword ready', '持剑待机', '剣の構え', 'ready stance holding a sword forward'],
  ['a102', 'sword', 'slash', 'left', 6, 0, 'Sword slash', '剑 · 横斩', '剣・横斬り', 'wide horizontal slash with wind-up and follow-through'],
  ['a103', 'sword', 'chop', 'left', 5, 0, 'Overhead cut', '剑 · 竖劈', '剣・縦斬り', 'raises the sword overhead and cuts straight down'],
  ['a104', 'sword', 'thrust', 'left', 5, 0, 'Sword thrust', '剑 · 突刺', '剣・突き', 'lunges forward with a straight thrust'],
  ['a105', 'sword', 'combo', 'left', 8, 0, 'Three-hit combo', '剑 · 三连斩', '剣・三連撃', 'slash, overhead cut and finishing strike'],
  ['a106', 'sword', 'spin', 'down', 8, 0, 'Spin slash', '剑 · 回旋斩', '剣・回転斬り', 'spins in place with the blade extended'],
  ['a107', 'sword', 'block', 'left', 3, 1, 'Sword block', '剑 · 格挡', '剣・受け', 'holds the blade high and level to block'],
  ['a108', 'sword', 'dash', 'left', 5, 0, 'Dash strike', '剑 · 冲刺斩', '剣・突進斬り', 'dashes forward and slashes'],
  ['a109', 'sword', 'uppercut', 'left', 5, 0, 'Rising cut', '剑 · 上挑', '剣・斬り上げ', 'sweeps the blade upward from a low guard'],
  ['a110', 'sword', 'chop', 'down', 5, 0, 'Downward cut · down', '剑 · 下劈 · 朝下', '剣・斬り下ろし・下向き', 'facing the viewer, cuts downward'],
  ['a201', 'dagger', 'weaponIdle', 'left', 4, 1, 'Dagger ready', '持短剑待机', '短剣の構え', 'low crouched stance with a dagger'],
  ['a202', 'dagger', 'thrust', 'left', 4, 0, 'Dagger stab', '短剑 · 刺击', '短剣・刺突', 'quick forward stab'],
  ['a203', 'dagger', 'doubleStab', 'left', 6, 0, 'Double stab', '短剑 · 双刺', '短剣・二連突き', 'two quick stabs in a row'],
  ['a204', 'dagger', 'throw', 'left', 5, 0, 'Dagger throw', '短剑 · 投掷', '短剣・投てき', 'throws the dagger and ends with an empty hand'],
  ['a205', 'dagger', 'dash', 'left', 5, 0, 'Ambush lunge', '短剑 · 突袭', '短剣・奇襲', 'darts forward and slashes'],
  ['a206', 'dagger', 'slash', 'down', 5, 0, 'Dagger slash · down', '短剑 · 挥砍 · 朝下', '短剣・斬り・下向き', 'facing the viewer, slashes across'],
  ['a301', 'spear', 'weaponIdle', 'left', 4, 1, 'Spear ready', '持枪待机', '槍の構え', 'ready stance with the spear pointed forward'],
  ['a302', 'spear', 'thrust', 'left', 5, 0, 'Spear thrust', '长枪 · 突刺', '槍・突き', 'long forward thrust'],
  ['a303', 'spear', 'sweep', 'left', 5, 0, 'Spear sweep', '长枪 · 横扫', '槍・薙ぎ払い', 'wide sweeping arc with the spear'],
  ['a304', 'spear', 'charge', 'left', 4, 1, 'Spear charge', '长枪 · 冲锋', '槍・突撃', 'charges forward with the spear leveled'],
  ['a305', 'spear', 'throw', 'left', 5, 0, 'Javelin throw', '长枪 · 掷枪', '槍・投げ', 'throws the spear like a javelin'],
  ['a306', 'spear', 'spin', 'down', 8, 0, 'Spear twirl', '长枪 · 舞枪', '槍・回し', 'twirls the spear around the body'],
  ['a307', 'spear', 'uppercut', 'up', 5, 0, 'Upward thrust · up', '长枪 · 上刺 · 朝上', '槍・突き上げ・上向き', 'facing away, thrusts upward'],
  ['a401', 'axe', 'weaponIdle', 'left', 4, 1, 'Axe ready', '持斧待机', '斧の構え', 'ready stance holding an axe'],
  ['a402', 'axe', 'chop', 'left', 5, 0, 'Axe chop', '斧 · 劈砍', '斧・振り下ろし', 'raises the axe and chops down'],
  ['a403', 'axe', 'smash', 'left', 7, 0, 'Heavy smash', '斧 · 重砸', '斧・叩きつけ', 'heavy two-handed overhead smash into the ground'],
  ['a404', 'axe', 'slash', 'left', 6, 0, 'Axe swing', '斧 · 横劈', '斧・横振り', 'wide horizontal axe swing'],
  ['a405', 'axe', 'whirl', 'down', 8, 0, 'Whirlwind', '斧 · 旋风斩', '斧・旋風', 'spins low with the axe held out'],
  ['a406', 'axe', 'throw', 'left', 5, 0, 'Axe throw', '斧 · 投掷', '斧・投てき', 'hurls the axe forward'],
  ['a501', 'bow', 'bowIdle', 'left', 4, 1, 'Bow ready', '持弓待机', '弓の構え', 'holds the bow forward, ready to draw'],
  ['a502', 'bow', 'shoot', 'left', 6, 0, 'Draw and shoot', '弓 · 拉弓射击', '弓・引いて射る', 'draws the string to the chest and releases'],
  ['a503', 'bow', 'shoot', 'down', 6, 0, 'Shoot · down', '弓 · 射击 · 朝下', '弓・射撃・下向き', 'facing the viewer, draws and releases'],
  ['a504', 'bow', 'shoot', 'up', 6, 0, 'Shoot · up', '弓 · 射击 · 朝上', '弓・射撃・上向き', 'facing away, draws and releases'],
  ['a505', 'bow', 'rapid', 'left', 8, 0, 'Rapid shots', '弓 · 连射', '弓・連射', 'fires two arrows in quick succession'],
  ['a506', 'bow', 'aimUp', 'left', 6, 0, 'High arc shot', '弓 · 仰射', '弓・曲射', 'aims high into the sky and releases'],
  ['a507', 'bow', 'backstep', 'left', 5, 0, 'Backstep shot', '弓 · 后跃射', '弓・後退射', 'hops backward while drawing and shooting'],
  ['a601', 'staff', 'staffIdle', 'left', 4, 1, 'Staff ready', '持杖待机', '杖の構え', 'stands holding a tall staff upright'],
  ['a602', 'staff', 'castForward', 'left', 6, 0, 'Forward cast', '杖 · 前方施法', '杖・前方詠唱', 'points the staff forward to cast a spell'],
  ['a603', 'staff', 'castRaise', 'down', 6, 0, 'Raised cast', '杖 · 举杖施法', '杖・掲げ詠唱', 'lifts the whole staff off the ground with both hands and holds it high overhead at the peak, both arms stretched up and the lower end of the staff above the waist, then lowers it back to the ground'],
  ['a604', 'staff', 'chop', 'left', 5, 0, 'Staff strike', '杖 · 杖击', '杖・打撃', 'swings the staff down as a club'],
  ['a605', 'staff', 'channel', 'down', 4, 1, 'Channel', '杖 · 持续吟唱', '杖・集中詠唱', 'channels magic with the free hand open'],
  ['a606', 'staff', 'summon', 'down', 6, 0, 'Summon', '杖 · 召唤', '杖・召喚', 'raises the staff and strikes the ground to summon'],
  ['a607', 'staff', 'staffHeal', 'down', 6, 0, 'Heal', '杖 · 治疗', '杖・回復', 'leaves the staff planted on the ground at one side the whole time and raises only the open free hand, from the hip to as far above the head as the arm reaches, palm up in a gentle blessing, then lowers it'],
  ['a701', 'other', 'greet', 'down', 4, 0, 'Bow', '鞠躬', 'お辞儀', 'polite bow from the waist'],
  ['a702', 'other', 'dance', 'down', 8, 1, 'Dance', '跳舞', 'ダンス', 'cheerful dance with alternating arms'],
  ['a703', 'other', 'sleep', 'left', 4, 1, 'Sleep', '睡觉', '睡眠', 'lying on the back, slowly breathing'],
  ['a704', 'other', 'eat', 'down', 4, 1, 'Eat', '进食', '食事', 'eating a snack held in both hands'],
  ['a705', 'other', 'fish', 'left', 6, 0, 'Cast fishing line', '钓鱼抛竿', '釣り竿を振る', 'casts a fishing rod forward'],
  ['a706', 'other', 'mine', 'left', 4, 1, 'Mining', '挖矿', '採掘', 'swings a pickaxe into rock'],
  ['a707', 'other', 'chopWood', 'left', 4, 1, 'Chop wood', '砍柴', '薪割り', 'chops a log with a woodcutting axe'],
  ['a708', 'other', 'carry', 'down', 6, 1, 'Carry', '搬运行走', '運搬', 'walks while carrying a crate in both hands'],
  ['a709', 'other', 'meditate', 'down', 4, 1, 'Meditate', '打坐', '瞑想', 'seated cross-legged, calmly breathing'],
  ['a710', 'other', 'victory', 'down', 6, 0, 'Victory pose', '胜利姿势', '勝利ポーズ', 'hops and thrusts one fist into the air'],
  ['a711', 'other', 'point', 'left', 3, 0, 'Point', '指向', '指さし', 'points straight ahead'],
  ['a712', 'other', 'shrug', 'down', 4, 0, 'Shrug', '耸肩', '肩をすくめる', 'shrugs with open palms'],
  ['a713', 'other', 'laugh', 'down', 4, 1, 'Laugh', '大笑', '大笑い', 'laughs while holding the belly'],
  ['a714', 'other', 'cry', 'down', 4, 1, 'Cry', '哭泣', '泣く', 'cries with hands covering the face'],
  ['a715', 'other', 'swim', 'left', 4, 1, 'Swim', '游泳', '泳ぐ', 'swims with alternating strokes'],
  ['a716', 'other', 'hover', 'down', 4, 1, 'Hover', '悬浮', '浮遊', 'floats above the ground, bobbing gently'],
]

type Extra = Omit<CatalogAction, 'names' | 'slug' | 'loop'> & { loop?: boolean; en: string; zh: string; ja: string }

/**
 * Bare-handed caster actions: every one asks for a small spell effect. Like a weapon action's caster variant (`spell`),
 * it names a solid shape (sparks, runes, lines, a bolt): asked for a glow, an aura or a beam, the model draws it
 * see-through and it takes on the background's colour.
 */
const MAGIC_ACTIONS: Extra[] = [
  { id: 'a801', category: 'magic', motion: 'castForward', facing: 'left', frames: 6, en: 'Cast forward', zh: '施法 · 前方', ja: '詠唱・前方', prompt: 'thrusts an open palm forward and releases a spell' },
  { id: 'a802', category: 'magic', motion: 'castForward', facing: 'down', frames: 6, en: 'Cast forward · down', zh: '施法 · 前方 · 朝下', ja: '詠唱・前方・下向き', prompt: 'facing the viewer, thrusts an open palm forward and releases a spell' },
  { id: 'a803', category: 'magic', motion: 'castForward', facing: 'up', frames: 6, en: 'Cast forward · up', zh: '施法 · 前方 · 朝上', ja: '詠唱・前方・上向き', prompt: 'facing away, thrusts an open palm forward and releases a spell' },
  { id: 'a804', category: 'magic', motion: 'castRaise', facing: 'down', frames: 6, en: 'Raised cast', zh: '举手施法', ja: '掲げ詠唱', prompt: 'raises both hands overhead and calls down a spell' },
  { id: 'a805', category: 'magic', motion: 'channel', facing: 'left', frames: 4, loop: true, en: 'Channel spell', zh: '持续施法', ja: '持続詠唱', prompt: 'holds both hands forward, channelling a steady spell at the palms' },
  { id: 'a806', category: 'magic', motion: 'channel', facing: 'down', frames: 6, en: 'Charge spell', zh: '蓄力施法', ja: '溜め詠唱', prompt: 'gathers a growing solid orb of magic between both hands' },
  { id: 'a807', category: 'magic', motion: 'heal', facing: 'down', frames: 6, en: 'Self buff', zh: '自身增益', ja: '自己強化', prompt: 'raises both hands as rings of bright sparks rise around the body to empower it' },
  { id: 'a808', category: 'magic', motion: 'castRaise', facing: 'down', frames: 6, en: 'Enchant', zh: '附魔', ja: 'エンチャント', prompt: 'circles both hands as bright runes gather and wrap around them' },
  { id: 'a809', category: 'magic', motion: 'summon', facing: 'down', frames: 6, en: 'Area spell', zh: '范围法术', ja: '範囲魔法', prompt: 'strikes a hand toward the ground and a spell circle of bright lines bursts outward around the feet' },
  { id: 'a810', category: 'magic', motion: 'summon', facing: 'left', frames: 6, en: 'Summon spirit', zh: '召唤灵体', ja: '精霊召喚', prompt: 'raises one hand and calls a small spirit that appears beside it' },
  { id: 'a811', category: 'magic', motion: 'heal', facing: 'left', frames: 6, en: 'Heal ally', zh: '治疗队友', ja: '味方回復', prompt: 'reaches forward with both hands, sending out a gentle stream of healing sparks' },
  { id: 'a812', category: 'magic', motion: 'crouch', facing: 'down', frames: 6, en: 'Blink', zh: '闪现', ja: '瞬間移動', prompt: 'vanishes in a burst of bright sparks and reappears in the same spot' },
]
const MAGIC: Extra[] = MAGIC_ACTIONS.map(action => ({ ...action, effects: true }))

/**
 * The two three-quarter views: what a row is told and how its guide is drawn, kept together so they cannot disagree.
 * Told only the name of the view, an idle came back from the front or in profile. Told where the face, chest and toes
 * point, it came back as the appearance reference's front view with little more than the head turned. Told that the
 * back shows and the face is turned away, the view from behind came back once turned and once as a straight back view.
 */
const THREE_QUARTER_FRONT = {
  facingText: 'facing down-left in a three-quarter front view, as the south-west sprite of an eight-direction RPG character looks: '
    + 'the whole body, not the head alone, is turned halfway between facing the viewer and facing left, so the nose, chest and toes all point toward the lower-left corner, '
    + 'the far shoulder and arm sit partly behind the body, and it is never the straight front view',
  view: 'downLeft',
} as const
const THREE_QUARTER_BACK = {
  facingText: 'facing up-left in a three-quarter back view, as the north-west sprite of an eight-direction RPG character looks: '
    + 'the whole body is turned halfway between facing away and facing left, so the back and the near side of the body show, the feet point away toward the upper-left corner with the heels nearest the viewer, '
    + 'and of the face only a cheek and an ear show at the left edge of the head, with no eye, which makes it neither the straight back view nor a side profile',
  view: 'upLeft',
} as const

/**
 * Idle and walk in three-quarter view. With the Max+2 diagonals (run both ways, walk up-left) they give a character
 * that stands, walks and runs in eight directions once the left-facing rows are mirrored.
 */
const DIAGONALS: Extra[] = [
  { id: 'a029', category: 'basic', motion: 'idle', facing: 'left', frames: 6, loop: true, en: 'Idle · down-left', zh: '待机 · 左下', ja: '待機・左下',
    prompt: `standing idle with gentle breathing: ${BREATHING}`, ...THREE_QUARTER_FRONT },
  { id: 'a030', category: 'basic', motion: 'idle', facing: 'up', frames: 6, loop: true, en: 'Idle · up-left', zh: '待机 · 左上', ja: '待機・左上',
    prompt: `standing idle with gentle breathing: ${BREATHING}`, ...THREE_QUARTER_BACK },
  { id: 'a031', category: 'basic', motion: 'walk', facing: 'left', frames: 6, loop: true, en: 'Walk · down-left', zh: '行走 · 左下', ja: '歩行・左下',
    prompt: 'walking cycle with alternating steps', ...THREE_QUARTER_FRONT },
]

/** The fourteen Max+2 slots in layout order; `spell` is the caster version of each weapon row. */
const MAX2: Extra[] = [
  { id: 'm201', category: 'max2', motion: 'shoot', facing: 'left', frames: 9, weapon: 'bow', maxClip: '弓箭攻击', en: 'Max+2 · Bow attack', zh: 'Max+2 · 弓箭攻击', ja: 'Max+2・弓攻撃',
    prompt: 'draws a bow, aims and releases an arrow', spell: 'aims an open hand as if drawing a bow and releases a spell bolt' },
  { id: 'm202', category: 'max2', motion: 'doubleStab', facing: 'left', frames: 8, weapon: 'dagger', maxClip: '匕首攻击', en: 'Max+2 · Dagger attack', zh: 'Max+2 · 匕首攻击', ja: 'Max+2・短剣攻撃',
    prompt: 'two fast dagger stabs', spell: 'two fast palm strikes, each releasing a small burst of magic' },
  { id: 'm203', category: 'max2', motion: 'chop', facing: 'left', frames: 10, weapon: 'axe', held: 'hammer', maxClip: '重锤攻击', en: 'Max+2 · Hammer attack', zh: 'Max+2 · 重锤攻击', ja: 'Max+2・ハンマー攻撃',
    prompt: 'raises a heavy hammer overhead and slams it down', spell: 'raises both hands overhead and slams down a heavy burst of magic' },
  { id: 'm204', category: 'max2', motion: 'thrust', facing: 'left', frames: 8, weapon: 'spear', maxClip: '长枪攻击', en: 'Max+2 · Spear attack', zh: 'Max+2 · 长枪攻击', ja: 'Max+2・槍攻撃',
    prompt: 'long forward spear thrust', spell: 'lunges forward and fires a straight solid bolt of magic' },
  { id: 'm205', category: 'max2', motion: 'slash', facing: 'left', frames: 8, weapon: 'sword', maxClip: '长剑攻击', en: 'Max+2 · Longsword attack', zh: 'Max+2 · 长剑攻击', ja: 'Max+2・長剣攻撃',
    prompt: 'wide horizontal longsword slash', spell: 'sweeps one arm wide, trailing an arc of bright sparks' },
  { id: 'm206', category: 'max2', motion: 'roll', facing: 'left', frames: 6, maxClip: '闪避', en: 'Max+2 · Dodge', zh: 'Max+2 · 闪避', ja: 'Max+2・回避', prompt: 'forward dodge roll' },
  { id: 'm207', category: 'max2', motion: 'weaponIdle', facing: 'left', frames: 3, loop: true, weapon: 'axe', maxClip: '斧头准备', en: 'Max+2 · Axe ready', zh: 'Max+2 · 斧头准备', ja: 'Max+2・斧の構え',
    prompt: 'heavy axe combat-ready breathing stance', spell: 'power-charge combat stance with sparks gathering at the fists' },
  { id: 'm208', category: 'max2', motion: 'weaponIdle', facing: 'left', frames: 6, loop: true, weapon: 'bow', maxClip: '弓箭准备', en: 'Max+2 · Bow ready', zh: 'Max+2 · 弓箭准备', ja: 'Max+2・弓の構え',
    prompt: 'bow combat-ready stance', spell: 'ranged-aim ready stance with one hand raised' },
  { id: 'm209', category: 'max2', motion: 'weaponIdle', facing: 'left', frames: 6, loop: true, weapon: 'dagger', maxClip: '匕首准备', en: 'Max+2 · Dagger ready', zh: 'Max+2 · 匕首准备', ja: 'Max+2・短剣の構え',
    prompt: 'low agile dagger-ready stance', spell: 'low agile ready stance' },
  { id: 'm210', category: 'max2', motion: 'weaponIdle', facing: 'left', frames: 6, loop: true, weapon: 'spear', maxClip: '长枪准备', en: 'Max+2 · Spear ready', zh: 'Max+2 · 长枪准备', ja: 'Max+2・槍の構え',
    prompt: 'spear combat-ready stance', spell: 'channelling ready stance' },
  { id: 'm211', category: 'max2', motion: 'weaponIdle', facing: 'left', frames: 6, loop: true, weapon: 'sword', maxClip: '长剑准备', en: 'Max+2 · Sword ready', zh: 'Max+2 · 长剑准备', ja: 'Max+2・剣の構え',
    prompt: 'sword combat-ready stance', spell: 'balanced ready stance' },
  { id: 'm212', category: 'max2', motion: 'run', facing: 'left', frames: 6, loop: true, maxClip: '奔跑 · 左下', en: 'Max+2 · Run down-left', zh: 'Max+2 · 奔跑 · 左下', ja: 'Max+2・走り・左下',
    prompt: 'running cycle with long strides', ...THREE_QUARTER_FRONT },
  { id: 'm213', category: 'max2', motion: 'run', facing: 'up', frames: 6, loop: true, maxClip: '奔跑 · 左上', en: 'Max+2 · Run up-left', zh: 'Max+2 · 奔跑 · 左上', ja: 'Max+2・走り・左上',
    prompt: 'running cycle with long strides', ...THREE_QUARTER_BACK },
  { id: 'm214', category: 'max2', motion: 'walk', facing: 'up', frames: 6, loop: true, maxClip: '行走 · 左上', en: 'Max+2 · Walk up-left', zh: 'Max+2 · 行走 · 左上', ja: 'Max+2・歩行・左上',
    prompt: 'walking cycle with alternating steps', ...THREE_QUARTER_BACK },
]

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

/**
 * What a spin's pose guide leaves out: the guide swings the weapon round a mannequin that faces the viewer in every
 * frame, and drawn from it the swordsman stood still and moved an arm. Weapon mode lays the weapon over the guide's
 * hand afterwards, so there the body has to stay as the guide shows it; hence an armed text and not the plain one.
 */
const fullTurn = (weapon: string): string =>
  `the body itself turns a little further in every frame and, unlike its mannequins, shows its left side, then its back, then its right side before it faces the viewer again, while the ${weapon} sweeps a full circle around the body`

/**
 * How an action looks on screen with its weapon in the hand, where the plain text is not enough: an action aimed at
 * or away from the viewer has a pose guide that shows next to no reach. Told only where the arrow points, the model
 * left the bow hanging at the archer's side; told to raise it level, it drew it upright and shot sideways. A spin's
 * guide turns the weapon and never the body (see `fullTurn`). A caster and weapon mode are told to draw no weapon,
 * so they keep the plain text.
 */
const ARMED: Readonly<Record<string, string>> = {
  a106: `spins one full turn on the spot with the blade held out level at arm’s length: ${fullTurn('blade')}`,
  // From “slashes across” the blade slid from the shoulder to the hip on one side and never crossed the body.
  a206: 'facing the viewer, slashes diagonally across the body: the dagger starts raised beside the head on one side of the picture, cuts down across the chest and ends low on the other side of the picture with the arm straight',
  a405: `spins one full turn on the spot, knees bent low, with the axe held out level at arm’s length: ${fullTurn('axe')}`,
  a503: 'aims straight at the viewer: the bow is held horizontally across the front of the waist, its two tips pointing left and right, and the arrow lies vertically on it with its head pointing straight down to the bottom of the frame, never to the side, then pulls the string up to the chest and releases',
  a504: 'aims straight away from the viewer: the bow is held horizontally in front of the body, so its two tips show to the left and right of the shoulders, and the arrow stands vertically with its head pointing straight up above the head, never to the side, then pulls the string back and releases',
}

const LISTED = ROWS.map(([id, category, motion, facing, frames, loop, en, zh, ja, prompt]): Extra => (
  { id, category, motion, facing, frames, loop: loop === 1, en, zh, ja, prompt, ...(ARMED[id] ? { armed: ARMED[id] } : {}) }))

// The three-quarter idle and walk follow the basic actions in catalogue order.
const DEFINITIONS = [
  ...LISTED.filter(action => action.category === 'basic'),
  ...DIAGONALS,
  ...LISTED.filter(action => action.category !== 'basic'),
  ...MAGIC,
  ...MAX2,
]

export const CATALOG: readonly CatalogAction[] = DEFINITIONS.map(({ en, zh, ja, loop, ...action }, index) => {
  const base = slugify(en)
  const clash = DEFINITIONS.some((other, i) => i !== index && slugify(other.en) === base)
  return { ...action, loop: !!loop, names: { en, zh, ja }, slug: clash ? `${base}_${action.id}` : base }
})

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogAction> = new Map(CATALOG.map(action => [action.id, action]))

/** Catalogue actions the One Image Max+1 layout already contains. */
export const MAX_PLUS_ONE_COVERED: ReadonlySet<string> = new Set(['a001', 'a004', 'a005', 'a006', 'a007', 'a008', 'a009', 'a012', 'a013', 'a014', 'a015', 'a016', 'a019', 'a028'])

/** The fourteen Max+2 slot actions, in layout order. */
export const MAX_PLUS_TWO_SET: readonly string[] = MAX2.map(action => action.id)
/** Idle, walk and run, each facing down, left and up. */
export const MOVEMENT_SET: readonly string[] = ['a001', 'a002', 'a003', 'a004', 'a005', 'a006', 'a007', 'a008', 'a009']
/** Idle, walk and run in three-quarter view, each toward the viewer (down-left) and away (up-left). */
export const DIAGONAL_SET: readonly string[] = ['a029', 'a030', 'a031', 'm214', 'm212', 'm213']
/** Every bare-handed spell action. */
export const MAGIC_SET: readonly string[] = MAGIC.map(action => action.id)

/** The view an action's pose guide and preview are drawn in. */
export function viewOf(action: CatalogAction): GuideView {
  return action.view ?? action.facing
}

export function weaponTypeOf(action: CatalogAction): WeaponType | undefined {
  if (action.weapon) return action.weapon
  return (WEAPON_TYPES as readonly string[]).includes(action.category) ? action.category as WeaponType : undefined
}

/**
 * Motions a fighter goes through weapon in hand. Every other bare action keeps the hands busy or fights without one:
 * a potion, a wave, a punch, a ladder, a crate.
 */
const CARRYING: ReadonlySet<MotionKind> = new Set<MotionKind>(['idle', 'walk', 'run', 'jump', 'hurt', 'stun', 'fall', 'guard', 'crouch', 'roll', 'death'])

/** What an armed action's hand holds, as the prompt names it: its weapon, or the thing drawn in that weapon's place. */
export function heldNameOf(action: CatalogAction): string | undefined {
  const weapon = weaponTypeOf(action)
  return weapon && (action.held ?? weapon)
}

/**
 * True for an action that names no weapon yet is drawn holding the run's: an armed guard still holds the spear.
 * A spell action (`effects`) is cast bare-handed, whatever its motion.
 */
export function carriesWeapon(action: CatalogAction): boolean {
  return !weaponTypeOf(action) && !action.effects && CARRYING.has(action.motion)
}

/**
 * What a run's bare actions are drawn holding: the one thing its armed actions hold, none when they hold two kinds
 * or nothing. A hammer and an axe are two kinds, though one weapon layer serves both.
 */
export function carriedWeapon(ids: readonly string[]): string | undefined {
  const kinds = new Set(ids.flatMap(id => {
    const action = CATALOG_BY_ID.get(id)
    const held = action && heldNameOf(action)
    return held ? [held] : []
  }))
  return kinds.size === 1 ? [...kinds][0] : undefined
}

export function searchCatalog(query: string, category: ActionCategory | 'all'): CatalogAction[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return CATALOG.filter(action => (category === 'all' || action.category === category) && words.every(word =>
    action.id.includes(word) || action.slug.includes(word) || Object.values(action.names).some(name => name.toLowerCase().includes(word))))
}

export function clampFrames(value: number): number {
  return Math.max(MIN_FRAMES, Math.min(MAX_FRAMES, Math.round(Number.isFinite(value) ? value : MIN_FRAMES)))
}
