import { BATTLE_TEMPLATE_ID, PRO_TEMPLATE_ID } from './battleContinuation'
import type { ApiTemplate, L10n, LayoutGuideSpec } from './templateCatalog'
import {
  GEM_8DIR_TOPDOWN_URL, GEM_CHAR_V23OT_URL, GEM_HORIZONTAL_CHAR_URL, GEM_HORSE_RIDING_URL, GEM_ILLUST_URL,
  GEM_MONSTER_ZOMBIE_B1, GEM_MONSTER_ZOMBIE_B2, GEM_ONE_IMAGE_ALL_ACTIONS_2_URL, GEM_ONE_IMAGE_ALL_ACTIONS_URL,
  GEM_PIXEL_BIRD_MONSTER_URL, GEM_PIXEL_DOG_URL, GEM_PIXEL_HORIZONTAL_SWORDSMAN_XIAOSU_URL, GEM_PIXEL_JIKUN_URL,
  GEM_PIXEL_RPG_HORSE_QIANMO_URL, GEM_PIXEL_RPGMAKER_VX_URL, GEM_PIXEL_RPGMAKER_XP_URL, GEM_PIXEL_TUNSHITIANDI_S_URL,
  GEM_RPGMAKER_URL_V1, GEM_RPGMAKER_URL_V1_1, GEM_RPGMAKER_URL_V3, GEM_SCENE_URL, GEM_SCENE_URL_2, GEM_SCENE_URL_3,
  GEM_SCENE_URL_4, GEM_V2_URL, GEM_V2_URL_2, GEM_V3_URL, GEM_V4TX3_URL,
} from './gemPixelUrls'

// Original SpriteBook layout briefs. Publisher sample sheets are never bundled; their file names
// refer to https://frameronin.com/base/ and are downloaded only when the user selects them.

const t = (en: string, zh: string, ja: string): L10n => ({ en, zh, ja })
const grid = (cols: number, rows: number, cellW: number, cellH = cellW, rowLabels?: string[]): LayoutGuideSpec =>
  ({ cols, rows, cellW, cellH, rowLabels })
const WALK3 = 'Columns are left step, standing, right step.'
const SYMMETRIC = 'Keep the outfit left-right symmetric so the profile row can be mirrored for the other side.'
const SCENE_RULES = 'Keep one consistent pixel scale, crisp edges and a limited palette. Leave out characters, UI, captions and text.'

const RPGMAKER: ApiTemplate[] = [
  {
    id: 'rpgmaker-v1', group: 'rpgmaker', title: t('RPG Maker V1', 'RPGMaker V1', 'RPGツクール V1'), geminiUrl: GEM_RPGMAKER_URL_V1,
    subject: 'an original chibi travelling merchant',
    layout: `A square sheet of 3 columns × 3 rows of equal cells. Row 1 faces the viewer (down), row 2 faces left in profile, row 3 faces away (up). ${WALK3} ${SYMMETRIC}`,
    guide: grid(3, 3, 48, 48, ['DOWN', 'LEFT', 'UP']), publisherSamples: ['rpgmakerV1.png'],
    workflow: { presetId: 'rpgmakerv1.1x', autoRun: false },
  },
  {
    id: 'rpgmaker-v1-1', group: 'rpgmaker', title: t('RPG Maker V1.1', 'RPGMaker V1.1', 'RPGツクール V1.1'), geminiUrl: GEM_RPGMAKER_URL_V1_1,
    subject: 'an original chibi village cartographer',
    layout: `A square sheet of 3 columns × 3 rows of equal cells. Row 1 faces down, row 2 faces left in profile, row 3 faces up. ${WALK3} ${SYMMETRIC}`,
    guide: grid(3, 3, 48, 48, ['DOWN', 'LEFT', 'UP']),
    variants: {
      label: t('Body type', '体型', '体型'),
      options: [
        { id: 'family', label: t('All three samples', '三种样板', '3種類すべて'), publisherSamples: ['rpgmaker1.1_child.png', 'rpgmaker1.1_fm.png', 'rpgmaker1.1_man.png'] },
        { id: 'child', label: t('Child', '儿童', '子ども'), publisherSamples: ['rpgmaker1.1_child.png'], note: 'Use short child proportions.' },
        { id: 'female', label: t('Woman', '女性', '女性'), publisherSamples: ['rpgmaker1.1_fm.png'], note: 'Use adult female proportions.' },
        { id: 'male', label: t('Man', '男性', '男性'), publisherSamples: ['rpgmaker1.1_man.png'], note: 'Use adult male proportions.' },
      ],
    },
    workflow: { presetId: 'rpgmakerv1.1x', autoRun: false },
  },
  {
    id: 'rpgmaker-v3', group: 'rpgmaker', title: t('RPG Maker V3 battler', 'RPGMaker V3 战斗图', 'RPGツクール V3 バトラー'), geminiUrl: GEM_RPGMAKER_URL_V3,
    subject: 'an original travelling alchemist',
    layout: 'A square 4 × 4 grid of side-view battler poses facing left. Row 1 is a ready stance, row 2 an attack swing, row 3 a skill or spell cast, row 4 taking damage and a victory pose. Four frames per row.',
    guide: grid(4, 4, 64, 64, ['READY', 'ATTACK', 'SKILL', 'HURT/WIN']),
    variants: {
      label: t('Sample sheet', '样板', 'サンプル'),
      options: [
        { id: 'a', label: t('V3A', 'V3A', 'V3A'), publisherSamples: ['rpgmakerFIGHT1.png'] },
        { id: 'b', label: t('V3B', 'V3B', 'V3B'), publisherSamples: ['rpgmakerFIGHT2.png'] },
      ],
    },
    workflow: { presetId: 'rpgmakerV3X', autoRun: false },
  },
  {
    id: 'rpgmaker-xp', group: 'rpgmaker', title: t('RPG Maker XP', 'RPGMakerXP', 'RPGツクール XP'), geminiUrl: GEM_PIXEL_RPGMAKER_XP_URL,
    subject: 'an original court scribe',
    layout: `A sheet of 4 columns × 3 rows. Rows face down, left in profile and up, with four walking frames per row. ${SYMMETRIC} Leave padding at both sides of every cell.`,
    guide: grid(4, 3, 36, 48, ['DOWN', 'LEFT', 'UP']), publisherSamples: ['RPGMAKER_XP.png'],
    workflow: { presetId: 'rpgmakerXP', autoRun: false },
  },
  {
    id: 'rpgmaker-vx', group: 'rpgmaker', title: t('RPG Maker VX', 'RPGMakerVX', 'RPGツクール VX'), geminiUrl: GEM_PIXEL_RPGMAKER_VX_URL,
    subject: 'an original lighthouse keeper',
    layout: 'A square 4 × 4 grid. Rows face down, left, right and up. Columns 1–3 are left step, standing and right step; column 4 repeats the standing pose and is trimmed during processing.',
    guide: grid(4, 4, 32, 32, ['DOWN', 'LEFT', 'RIGHT', 'UP']), publisherSamples: ['RPGMAKER_VX.png'],
    workflow: { presetId: 'rpgmakerVX', autoRun: false },
  },
  {
    id: 'rpg-n', group: 'rpgmaker', title: t('RPG N', 'RPG N', 'RPG N'),
    subject: 'an original wandering knight with tall proportions',
    layout: `A square 3 × 3 grid of a tall-proportioned RPG walker. Row 1 faces down, row 2 faces left in profile, row 3 faces up. ${WALK3} Keep the feet on one baseline per row. ${SYMMETRIC}`,
    guide: grid(3, 3, 80, 80, ['DOWN', 'LEFT', 'UP']), publisherSamples: ['rpgN.png'], defaultAspectRatio: '1:1',
    workflow: { presetId: 'rpgN', autoRun: true, returnProcessed: true },
  },
]

const CHARACTERS: ApiTemplate[] = [
  {
    id: 'character-v2', group: 'character', title: t('Standard character V2', '常规角色 V2', '標準キャラクター V2'), geminiUrl: GEM_V2_URL,
    subject: 'an original travelling knight',
    layout: 'A square 5 × 5 grid of small top-down sprites. Rows: walking down, walking right in profile, walking up, attacking and falling down. Five frames per row.',
    guide: grid(5, 5, 32, 32, ['DOWN', 'RIGHT', 'UP', 'ATTACK', 'FALL']), publisherSamples: ['characterspritesheetcreaterv2.png'],
    workflow: { presetId: 'putongV2_2_2', autoRun: false },
  },
  {
    id: 'character-v2-2', group: 'character', title: t('Standard character V2.2', '常规角色 V2.2', '標準キャラクター V2.2'), geminiUrl: GEM_V2_URL_2,
    subject: 'an original travelling ranger with a compact palette',
    layout: 'A square 5 × 5 grid of small top-down sprites with rich shading. Rows: walking down, walking right in profile, walking up, a quick attack and a fall. Five frames per row with a fixed foot anchor.',
    guide: grid(5, 5, 32, 32, ['DOWN', 'RIGHT', 'UP', 'ATTACK', 'FALL']), publisherSamples: ['characterspritesheetcreaterv2.2Super.png'],
    workflow: { presetId: 'putongV2_2_2', autoRun: false },
  },
  {
    id: 'character-v3', group: 'character', title: t('Standard character V3', '常规角色 V3', '標準キャラクター V3'), geminiUrl: GEM_V3_URL,
    subject: 'an original explorer',
    layout: 'A square 8 × 8 grid of small top-down sprites, one action per row with eight frames: walk down, walk right, walk up, attack, fall, hurt, cast and a back-facing ladder climb.',
    guide: grid(8, 8, 32, 32, ['DOWN', 'RIGHT', 'UP', 'ATTACK', 'FALL', 'HURT', 'CAST', 'CLIMB']), publisherSamples: ['characterspritesheetcreaterv3.png'],
  },
  {
    id: 'character-v2-3ot', group: 'character', title: t('V2.3OT', 'V2.3OT', 'V2.3OT'), geminiUrl: GEM_CHAR_V23OT_URL,
    subject: 'an original adventurer drawn with large chunky pixels',
    layout: 'A square sheet of 8 columns × 4 rows; every cell is twice as tall as it is wide (32 × 64 logical pixels). Rows face down, right and up, then an action row. Eight frames per row.',
    guide: grid(8, 4, 32, 64, ['DOWN', 'RIGHT', 'UP', 'ACTION']), publisherSamples: ['characterspritecreater2.3ot2_(1).png'],
    workflow: { presetId: 'v23ot-256-connected-matte', autoRun: false },
  },
]

const MONSTERS: ApiTemplate[] = [
  {
    id: 'zombie-b1', group: 'monster', title: t('Zombie B1', '僵尸B1', 'ゾンビ B1'), geminiUrl: GEM_MONSTER_ZOMBIE_B1,
    subject: 'an original zombie with a hunched posture and a torn work outfit, stylised and non-graphic',
    layout: 'A square sheet of 8 columns × 4 rows of tall cells in side view. Rows 1–2 hold a sixteen-frame shamble cycle, row 3 holds four reaching poses spread across the row, and row 4 holds a three-frame claw swipe.',
    guide: grid(8, 4, 32, 64, ['SHAMBLE', 'SHAMBLE', 'REACH', 'SWIPE']), publisherSamples: ['僵尸B1.png'],
  },
  {
    id: 'zombie-b2', group: 'monster', title: t('Zombie B2', '僵尸B2', 'ゾンビ B2'), geminiUrl: GEM_MONSTER_ZOMBIE_B2,
    subject: 'an original bulky zombie in a ragged coat, stylised and non-graphic',
    layout: 'A square 4 × 4 grid in side view. Rows: idle sway, shamble, heavy attack and collapse. Four frames per row on one ground line.',
    guide: grid(4, 4, 64, 64, ['IDLE', 'SHAMBLE', 'ATTACK', 'COLLAPSE']), publisherSamples: ['僵尸B2.png'],
  },
  {
    id: 'dog', group: 'monster', title: t('Dog', '狗', '犬'), geminiUrl: GEM_PIXEL_DOG_URL,
    subject: 'an original dog companion with a distinctive spotted coat',
    layout: 'A square sheet of 6 columns × 4 rows in side view facing right. Rows: walk, run, sit down and idle. Six frames per row.',
    guide: grid(6, 4, 42, 64, ['WALK', 'RUN', 'SIT', 'IDLE']), publisherSamples: ['dog.png'],
    workflow: { presetId: 'gou', autoRun: false },
  },
  {
    id: 'bird-monster', group: 'monster', title: t('Bird monster', '鸟怪', '鳥モンスター'), geminiUrl: GEM_PIXEL_BIRD_MONSTER_URL,
    subject: 'an original small bird monster with oversized wings and a readable beak',
    layout: 'A square 4 × 4 grid in side view facing right. Rows: perch, take-off, flight and dive. Four frames per row.',
    guide: grid(4, 4, 64, 64, ['PERCH', 'TAKEOFF', 'FLY', 'DIVE']), publisherSamples: ['birdMonsterCreate.png'],
    workflow: { presetId: 'niaoguai', autoRun: false },
  },
  {
    id: 'chicken', group: 'monster', title: t('Rooster', '只因', 'ニワトリ'), geminiUrl: GEM_PIXEL_JIKUN_URL,
    subject: 'an original comic rooster with a bold red comb and an exaggerated strut',
    layout: 'A square 4 × 4 grid in side view. Rows: idle, strut, peck and hop. Four frames per row with consistent feather patterns.',
    guide: grid(4, 4, 64, 64, ['IDLE', 'STRUT', 'PECK', 'HOP']), publisherSamples: ['chicken.png'],
  },
]

const FULL_CHARACTER: ApiTemplate[] = [
  {
    id: 'ronin-v4x3', group: 'fullChar', title: t('Linked actions V4Tx3', '连生动作 V4Tx3', '連続アクション V4Tx3'), geminiUrl: GEM_V4TX3_URL,
    subject: 'an original pixel-art adventurer',
    layout: 'A square sheet of 6 columns × 5 rows. Each row is one continuous action of six chronological frames: idle, walk, run, jump and a melee attack, all facing the same way.',
    guide: grid(6, 5, 32, 38, ['IDLE', 'WALK', 'RUN', 'JUMP', 'ATTACK']), publisherSamples: ['RoninspriteV4X3.png'],
  },
  {
    id: 'horizontal-character', group: 'fullChar', title: t('Side-view character', '横版人物生成', '横スクロールキャラクター'), geminiUrl: GEM_HORIZONTAL_CHAR_URL,
    subject: 'an original platformer courier',
    layout: 'A square sheet of 8 columns × 6 rows in side view facing right: run, walk, jump, crouch and land, then two rows of attacks with short slash trails. Eight frames per row on a shared floor line.',
    guide: grid(8, 6, 32, 42, ['RUN', 'WALK', 'JUMP', 'LAND', 'SLASH', 'SLASH']), publisherSamples: ['RscH1_256_h.png'],
  },
  {
    id: 'topdown-8dir', group: 'fullChar', title: t('Eight-direction top-down', '八方向 TopDown 角色生成', '8方向トップダウン'), geminiUrl: GEM_8DIR_TOPDOWN_URL,
    subject: 'an original top-down adventurer',
    layout: 'A square sheet of 6 columns × 5 rows of walk cycles. Rows face south, south-east, east, north-east and north; the west-facing directions are mirrored later. Six frames per row with the same camera angle.',
    guide: grid(6, 5, 32, 38, ['S', 'SE', 'E', 'NE', 'N']), publisherSamples: ['RscV5_192_OT_D8.png'],
    workflow: { presetId: 'bafangxiang', autoRun: false },
  },
  {
    id: 'topdown-8dir-idle', group: 'fullChar', title: t('Eight directions + idle', '八方向加待机', '8方向＋待機'),
    subject: 'an original top-down adventurer',
    layout: 'A square 8 × 8 grid. Each row is one facing direction in this order: south, south-west, west, north-west, north, north-east, east, south-east. Columns 1–4 are a gentle idle breathing loop and columns 5–8 are a walk cycle. Keep the camera angle, scale and foot anchor identical in every cell.',
    guide: grid(8, 8, 32, 32, ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']), defaultAspectRatio: '1:1',
  },
  {
    id: 'horse-riding', group: 'fullChar', title: t('Horse riding', '骑马动作生成', '騎乗アクション'), geminiUrl: GEM_HORSE_RIDING_URL,
    subject: 'an original mounted rider',
    layout: 'A square sheet of 3 columns × 4 rows of wide cells showing a twelve-frame side-view gallop read left to right, top to bottom. Rider and horse stay one coherent silhouette with synchronised hooves and reins.',
    guide: grid(3, 4, 85, 64, ['GALLOP', 'GALLOP', 'GALLOP', 'GALLOP']), publisherSamples: ['Rsc256_4_3_ride.png'],
  },
  {
    id: 'one-image-all-actions', group: 'fullChar', title: t('One image, all actions', '一图全动作', '1枚で全アクション'), geminiUrl: GEM_ONE_IMAGE_ALL_ACTIONS_URL,
    subject: 'an original side-view adventurer',
    layout: 'A square action atlas of 8 columns × 6 rows: idle front, idle back, walk, run, jump and fall, attack combo, hit and knock-down. Read frames left to right, top to bottom, with the same clothes and scale throughout.',
    guide: grid(8, 6, 32, 42, ['IDLE', 'BACK', 'WALK', 'RUN', 'ATTACK', 'HIT']), publisherSamples: ['一图全动作.png'],
    workflow: { presetId: 'direct-yijianquandongzuo', autoRun: false },
  },
  {
    id: 'one-image-all-actions-2', group: 'fullChar', title: t('One image, all actions 2', '一图全动作2 / 全人物类', '1枚で全アクション 2'), geminiUrl: GEM_ONE_IMAGE_ALL_ACTIONS_2_URL,
    subject: 'an original side-view martial artist',
    layout: 'A square action atlas of 6 columns × 8 rows of equal cells with six frames per row, read left to right: row 1 front-facing idle, row 2 back-facing idle, row 3 walk, row 4 run, row 5 dodge, row 6 punches and kicks, row 7 guard, row 8 hit and knock-down. Keep facing, palette and anchor point consistent, and keep every pose inside its own cell.',
    guide: grid(6, 8, 42, 32, ['IDLE F', 'IDLE B', 'WALK', 'RUN', 'DODGE', 'STRIKE', 'GUARD', 'HIT/KO']), publisherSamples: ['一图全人物2.png'],
    // One generated 6 × 8 atlas; the two-sheet Dfinal blueprint expects a 4 × 4 and a 6 × 4 sheet instead.
    workflow: { presetId: 'direct-yituquandongzuo2', autoRun: false },
  },
  {
    // Original Pro brief; column 1 of rows 1–2 holds the standing front and back views that 续战八 crops for Battle Eight.
    id: PRO_TEMPLATE_ID, group: 'fullChar', title: t('One Image Pro', '一图全动作 Pro', '全アクション Pro'), kind: 'sheet',
    subject: 'an original adventurer in practical travel clothes',
    layout: 'A square character action atlas of 4 columns × 4 rows of equal cells. Row 1 is a front-facing walk, row 2 the same character walking away, fully back-facing, row 3 side-facing movement and row 4 a side-facing dodge. Column 1 of rows 1 and 2 holds the standing front pose and the standing back pose.',
    guide: grid(4, 4, 48, 48, ['FRONT', 'BACK', 'SIDE', 'DODGE']), defaultAspectRatio: '1:1',
  },
  {
    id: BATTLE_TEMPLATE_ID, group: 'fullChar', title: t('Battle Eight', '一图八方向战斗', '8方向バトル'), kind: 'sheet',
    subject: 'an original top-down fighter',
    layout: 'A top-down battle sprite atlas of 4 columns × 8 rows. Rows face south, south-west, west, north-west, north, north-east, east and south-east. Each row holds four consecutive poses: ready, wind-up, action and recovery. When the character image shows a front view beside a back view, follow the front view for the south-facing rows and the back view for the north-facing rows.',
    guide: grid(4, 8, 48, 48, ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']),
  },
  {
    id: 'xianxia-dazuo', group: 'fullChar', title: t('Xianxia meditation', 'AI生成一图修仙 · 打坐', '修仙・瞑想'),
    subject: 'an original cultivator in flowing robes',
    layout: 'A square sheet of 8 columns × 4 rows of tall cells: 32 frames, read left to right and top to bottom, of one seated cross-legged meditation loop. Start with calm breathing, then let a spiritual aura gather, flare around the body and fade so the last frame loops into the first. Keep the seat, hands and floor anchor fixed.',
    guide: grid(8, 4, 32, 64, ['CALM', 'GATHER', 'FLARE', 'FADE']), publisherSamples: ['xdazuo.png'], defaultAspectRatio: '1:1',
    publisherPreview: 'base/xdazuo-preview.gif',
  },
  {
    id: 'one-image-shooting', group: 'fullChar', title: t('One image shooter', '一图射击', '1枚シューティング'),
    subject: 'an original side-scrolling soldier',
    layout: 'A square 4 × 4 grid in side view facing right. Row 1 stands, aims and fires with a muzzle flash; row 2 runs while holding the weapon; row 3 crouches and fires; row 4 reloads and recovers. Four frames per row on one foot line.',
    guide: grid(4, 4, 48, 48, ['FIRE', 'RUN', 'CROUCH', 'RELOAD']), publisherSamples: ['一图射击.png'], defaultAspectRatio: '1:1',
    handheld: 'The character holds the same firearm with both hands in every frame. Never draw empty hands and never drop or swap the weapon.',
    workflow: { presetId: 'direct-yitusheji', autoRun: true, hideGenerated: true },
    publisherPreview: 'gempic/shooting-preview.gif',
  },
]

const PORTRAITS: ApiTemplate[] = [
  {
    id: 'fe-avatar', group: 'portrait', title: t('Tactics RPG portrait', 'FE角色头像', 'タクティクスRPG顔グラ'), kind: 'portrait',
    subject: 'an original tactics-RPG hero',
    layout: 'A square sheet divided into 4 × 4 cells. The top-left 3 × 3 cells hold one large bust portrait facing left, cut at the chest. The right column holds three small mouth and blink variants of the same face, and the bottom row holds four small expression close-ups: smile, frown, surprise and resolve.',
    guide: {
      cols: 4, rows: 4, cellW: 32, cellH: 32,
      regions: [
        { col: 0, row: 0, cols: 3, rows: 3, label: 'PORTRAIT' },
        { col: 3, row: 0, cols: 1, rows: 1, label: 'M1' }, { col: 3, row: 1, cols: 1, rows: 1, label: 'M2' },
        { col: 3, row: 2, cols: 1, rows: 1, label: 'M3' }, { col: 0, row: 3, cols: 1, rows: 1, label: 'E1' },
        { col: 1, row: 3, cols: 1, rows: 1, label: 'E2' }, { col: 2, row: 3, cols: 1, rows: 1, label: 'E3' },
        { col: 3, row: 3, cols: 1, rows: 1, label: 'E4' },
      ],
    },
    variants: {
      label: t('Gender', '性别', '性別'),
      options: [
        { id: 'female', label: t('Female', '女', '女性'), publisherSamples: ['FEF.png'], note: 'The character is a woman.' },
        { id: 'male', label: t('Male', '男', '男性'), publisherSamples: ['FEM.png'], note: 'The character is a man.' },
      ],
    },
    noRoleImage: true, defaultAspectRatio: '1:1',
    workflow: { presetId: 'direct-feavata', autoRun: true, hideGenerated: true },
  },
  {
    id: 'illustration', group: 'portrait', title: t('Standing illustration', '立绘', '立ち絵'), geminiUrl: GEM_ILLUST_URL, kind: 'illustration',
    subject: 'an original travelling herbalist',
    layout: 'One full-body standing illustration for a dialogue screen, head to feet, with a clear silhouette, readable costume details, a relaxed expression, even lighting and a margin around the figure.',
  },
]

const THREE_KINGDOMS_FOOT = (role: string, weapon: string, action: string): Pick<ApiTemplate, 'subject' | 'layout' | 'handheld' | 'guide'> => ({
  subject: `an original Three Kingdoms era ${role} in lamellar armour`,
  layout: `A square 4 × 4 grid in side view facing right. Row 1 is an idle stance, row 2 a march cycle, row 3 ${action}, row 4 a hit reaction and fall. Four frames per row on one ground line.`,
  handheld: `Keep the ${weapon} in the soldier's hands in every frame.`,
  guide: grid(4, 4, 64, 64, ['IDLE', 'MARCH', 'ATTACK', 'HIT/FALL']),
})

const THREE_KINGDOMS: ApiTemplate[] = [
  {
    id: 'three-kingdoms-cavalry', group: 'threeKingdoms', title: t('Three Kingdoms cavalry', '三国风骑兵', '三国志風 騎兵'), defaultAspectRatio: '1:1',
    subject: 'an original Three Kingdoms era cavalry officer in lamellar armour on a war horse',
    layout: 'A square 4 × 4 grid in side view facing right. Row 1 is the horse standing with idle breathing, row 2 a gallop, row 3 a charging glaive thrust and row 4 a hit reaction and fall from the saddle. Rider and horse form one silhouette in every cell.',
    handheld: 'Keep the long glaive in the rider’s hands in every frame.',
    guide: grid(4, 4, 64, 64, ['IDLE', 'GALLOP', 'CHARGE', 'HIT/FALL']), publisherPreview: '三国骑兵.gif',
  },
  { id: 'three-kingdoms-archer', group: 'threeKingdoms', title: t('Three Kingdoms archer', '三国风弓兵', '三国志風 弓兵'), defaultAspectRatio: '1:1', ...THREE_KINGDOMS_FOOT('foot archer', 'recurve bow', 'drawing and releasing an arrow') },
  { id: 'three-kingdoms-spearman', group: 'threeKingdoms', title: t('Three Kingdoms spearman', '三国风枪兵', '三国志風 槍兵'), defaultAspectRatio: '1:1', ...THREE_KINGDOMS_FOOT('spearman', 'long spear', 'a lunging spear thrust') },
  { id: 'three-kingdoms-swordsman', group: 'threeKingdoms', title: t('Three Kingdoms swordsman', '三国风剑兵', '三国志風 剣兵'), defaultAspectRatio: '1:1', ...THREE_KINGDOMS_FOOT('swordsman', 'single-edged sabre and small shield', 'a two-hit sabre slash') },
]

const COMMUNITY: ApiTemplate[] = [
  {
    id: 'horizontal-swordsman', group: 'community', title: t('Side-view swordsman set', '横版剑士一套（小苏早睡）', '横スクロール剣士セット'), geminiUrl: GEM_PIXEL_HORIZONTAL_SWORDSMAN_XIAOSU_URL,
    subject: 'an original side-view swordsman with a readable sword silhouette',
    layout: 'A square sheet of 8 columns × 7 rows in side view facing right: idle, run, jump, a three-part slash combo with arc effects, hurt and a knock-down. Keep the sword and effects inside their cells.',
    guide: grid(8, 7, 32, 36), publisherSamples: ['横版剑士.png'],
    handheld: 'Keep the sword in the character’s hand in every frame.',
    workflow: { presetId: 'xiaosuJianshi', autoRun: false },
  },
  {
    id: 'tunshi-tiandi-s', group: 'community', title: t('Retro warlord (S)', '吞食天地（S）', 'レトロ武将（S）'), geminiUrl: GEM_PIXEL_TUNSHITIANDI_S_URL,
    subject: 'an original warrior for a retro historical-fantasy game, with lamellar armour and a banner motif',
    layout: 'A small square 8-bit style sheet of 4 × 4 cells: top-down walking frames facing down, up and sideways, plus a portrait-sized head in the remaining cells. Use chunky arcade-era pixels and a tiny palette.',
    guide: grid(4, 4, 32, 32), publisherSamples: ['吞食天地8bit.png'],
    workflow: { presetId: 'tunshitiandi', autoRun: false },
  },
  {
    id: 'rpg-horse-qianmo', group: 'community', title: t('RPG mounted scout', 'RPG骑马（潜墨千羽）', 'RPG騎乗スカウト'), geminiUrl: GEM_PIXEL_RPG_HORSE_QIANMO_URL,
    subject: 'an original mounted scout and their horse',
    layout: 'A square sheet of 3 columns × 4 rows of wide cells. Rows face down, left, right and up with three riding poses each. Fit the whole mount and rider inside every cell.',
    guide: grid(3, 4, 85, 64, ['DOWN', 'LEFT', 'RIGHT', 'UP']), publisherSamples: ['Rsc256_4_3_ride.png'],
  },
]

const SCENE_EXPERT = 'You are a senior pixel-art environment artist.'
const SCENES: ApiTemplate[] = [
  {
    id: 'scene-front-view', group: 'scene', title: t('Front-view scene', '正视角场景', '正面視点シーン'), geminiUrl: GEM_SCENE_URL,
    subject: 'a small market town', layout: '', defaultAspectRatio: '16:9',
    promptOnly: {
      prefix: `${SCENE_EXPERT} Paint a top-down orthographic panorama for a 2D game map: the ground is seen from above while every building, wall and prop turns its front face to the viewer, with no vanishing points. ${SCENE_RULES} Scene:`,
      placeholder: t('e.g. a harbour market with fish stalls and a lighthouse', '例如：港口集市，有鱼摊和灯塔', '例：魚屋台と灯台のある港の市場'),
    },
  },
  {
    id: 'scene-45-view', group: 'scene', title: t('45° scene', '45度场景', '45度シーン'), geminiUrl: GEM_SCENE_URL_2,
    subject: 'a village plaza', layout: '', defaultAspectRatio: '16:9',
    promptOnly: {
      prefix: `${SCENE_EXPERT} Paint a 45-degree elevated top-down panorama for a 2D game: ground, buildings, cliffs and props share one diagonal projection with coherent shadows and open paths. Leave out the sky. ${SCENE_RULES} Scene:`,
      placeholder: t('e.g. a mountain shrine with stone steps and cherry trees', '例如：山间神社，有石阶和樱花树', '例：石段と桜のある山の神社'),
    },
  },
  {
    id: 'scene-terraria', group: 'scene', title: t('Sandbox cross-section scene', '泰拉场景', 'サンドボックス断面シーン'), geminiUrl: GEM_SCENE_URL_3,
    subject: 'a grassy hill with caves', layout: '', defaultAspectRatio: '16:9',
    promptOnly: {
      prefix: `${SCENE_EXPERT} Paint a side-view sandbox cross-section on a strict block grid: a surface strip with plants and structures above layered soil, stone, tunnels and caves. ${SCENE_RULES} Scene:`,
      placeholder: t('e.g. a moonlit forest with a wooden bridge over caves of glowing mushrooms', '例如：月光森林，地表有木桥，地下洞穴长着发光蘑菇', '例：月夜の森、木の橋の下に光るキノコの洞窟'),
    },
  },
  {
    id: 'scene-arcade', group: 'scene', title: t('Arcade stage scene', '街机场景', 'アーケードステージ'), geminiUrl: GEM_SCENE_URL_4,
    subject: 'a city street at dusk', layout: '', defaultAspectRatio: '16:9',
    promptOnly: {
      prefix: `${SCENE_EXPERT} Paint a side-scrolling arcade stage backdrop with separable parallax layers: a quiet far background, a readable midground and a wide, unobstructed foreground floor for fighters. ${SCENE_RULES} Scene:`,
      placeholder: t('e.g. a rainy night market under neon signs', '例如：霓虹灯下的雨夜集市', '例：ネオンの下の雨の夜市'),
    },
  },
]

export const TEMPLATE_DATA: readonly ApiTemplate[] = [
  ...RPGMAKER, ...CHARACTERS, ...FULL_CHARACTER, ...MONSTERS, ...PORTRAITS, ...THREE_KINGDOMS, ...COMMUNITY, ...SCENES,
]
