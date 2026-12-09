import type { Lang } from '../../i18n/locales'
import type { Collision, Layer } from './collision'
import type { StudioKind } from './types'

/**
 * Text of the Weapon, Object and Effect Studios. Wording they share with Character Studio (batch states, downloads,
 * recent results) comes from customActions/copy.
 */
interface KindCopy {
  title: string
  intro: string
  /** Home tile description. */
  card: string
  step: string
  browse: string
  catalogue: string
  search: string
  none: string
  selected: string
  run: string
  name: string
  theme: string
  unit: string
  batch: string
  view: string
  own: string
  ownName: string
  /** What each engine export holds. */
  engines: string
}

const en = {
  kinds: {
    weapon: {
      title: 'Weapon Studio',
      intro: 'Pick weapons from the catalogue or describe your own, generate them a few per sheet with your local image agent, and get every weapon cut out on a transparent background as a sheet or separate sprites.',
      card: 'Swords to cannons: pick from a large catalogue or describe your own, and get clean transparent sprites in one style.',
      step: '2 · Weapons', browse: 'Browse all weapons', catalogue: 'Weapon catalogue', search: 'Search weapons',
      none: 'No weapons yet. Browse the catalogue or add your own.', selected: '{n} weapons · {cells} sprites', run: 'Generate weapons ({n})',
      name: 'e.g. Starter weapons', theme: 'e.g. dark fantasy, worn steel and leather', unit: 'Cell size', batch: 'Sprites per sheet',
      view: 'Orientation', own: 'Add your own weapon', ownName: 'e.g. Moonlit rapier',
      engines: 'Godot: one animation per weapon in a SpriteFrames resource, a preview scene, and a scene per weapon held at its grip, with a Tip marker and a hitbox. Unity: import the package and every weapon is a named sprite that pivots on its grip. RPG Maker MZ: 32 px icons, 16 per row, to add to img/system/IconSet.png.',
    },
    object: {
      title: 'Object Studio',
      intro: 'Pick furniture, items, potions, plants and more from the catalogue or describe your own, and generate them a few per sheet with your local image agent. Every object is cut out on transparency: map objects are sized in tiles, items come as icons.',
      card: 'Furniture, potions, plants, loot and dungeon props: pick from a large catalogue or describe your own, sized to your tile grid.',
      step: '2 · Objects', browse: 'Browse all objects', catalogue: 'Object catalogue', search: 'Search objects',
      none: 'No objects yet. Browse the catalogue or add your own.', selected: '{n} objects · {cells} sprites', run: 'Generate objects ({n})',
      name: 'e.g. Tavern interior', theme: 'e.g. cosy medieval village, warm wood and brass', unit: 'Tile size', batch: 'Sprites per sheet',
      view: 'Viewpoint', own: 'Add your own object', ownName: 'e.g. Fortune-teller table',
      engines: 'Godot: every map object is a scene with its collision (a StaticBody2D, or an Area2D for triggers), and the preview stands them on a Y-sorted floor. Unity: every object is a named sprite, one unit per tile, and map objects carry their collision as the sprite’s physics shape. RPG Maker MZ: map objects go to 48 px tileset sheets for img/tilesets, with passage flags in tiles.json, and items to 32 px icons.',
    },
    effect: {
      title: 'Effect Studio',
      intro: 'Pick spells, hits and ambient effects from the catalogue or describe your own, and generate each as a short animation with your local image agent. Glowing effects are drawn on black and converted to real transparency, so soft light blends over any scene.',
      card: 'Slashes, spells, explosions and status effects: pick from a large catalogue or describe your own, as animations with soft transparent glow.',
      step: '2 · Effects', browse: 'Browse all effects', catalogue: 'Effect catalogue', search: 'Search effects',
      none: 'No effects yet. Browse the catalogue or add your own.', selected: '{n} effects · {cells} frames', run: 'Generate effects ({n})',
      name: 'e.g. Fire mage spells', theme: 'e.g. vivid arcane magic, blue and violet', unit: 'Frame size', batch: 'Effects per sheet',
      view: 'Direction', own: 'Add your own effect', ownName: 'e.g. Rainbow shockwave',
      engines: 'Godot: one animation per effect in a SpriteFrames resource, a preview scene, and a scene per effect whose hit area follows the frame. Unity: import the package and the clips and an Animator Controller build themselves; each frame’s sprite carries its hit area. RPG Maker MZ: one sheet of 192 px cells per effect for img/animations.',
    },
  } satisfies Record<StudioKind, KindCopy>,
  views: {
    icon: 'Inventory icon (diagonal)', upright: 'Upright, to hold', flat: 'Lying flat', topdown: 'Top-down RPG (three-quarter view)', side: 'Side view',
    left: 'Toward the left (matches Character Studio)', right: 'Toward the right',
  } as Record<string, string>,
  categories: {
    sword: 'Swords', greatsword: 'Greatswords', dagger: 'Daggers', axe: 'Axes', blunt: 'Maces & hammers', polearm: 'Polearms', bow: 'Bows', thrown: 'Thrown',
    magic: 'Magic', firearm: 'Firearms', exotic: 'Exotic', shield: 'Shields',
    furniture: 'Furniture', container: 'Containers', potion: 'Potions', food: 'Food', treasure: 'Treasure', tool: 'Tools', book: 'Books & scrolls', light: 'Lights',
    plant: 'Plants', tree: 'Trees', rock: 'Rocks & ores', decor: 'Decor', structure: 'Structures', dungeon: 'Dungeon', material: 'Materials', gear: 'Gear',
    slash: 'Slashes', impact: 'Impacts', fire: 'Fire', ice: 'Ice', lightning: 'Lightning', water: 'Water', wind: 'Wind', earth: 'Earth', holy: 'Holy', dark: 'Dark',
    arcane: 'Arcane', nature: 'Nature', support: 'Support', explosion: 'Explosions', projectile: 'Projectiles', ambient: 'Ambient', custom: 'Your own',
  } as Record<string, string>,
  stepStyle: '1 · Style', packName: 'Pack name', theme: 'Theme and palette', styleReference: 'Style reference',
  styleReferenceHint: 'Optional image whose art style and palette every sheet copies, such as your character reference.',
  needItems: 'Pick at least one entry.', limit: 'A run holds up to {n} entries.', inSheets: ' · {m} sheets', total: '{cells} cells in {jobs} sheets',
  designs: 'Designs', designsOf: 'Designs of {name}', framesOf: 'Frames of {name}', addShown: 'Add all shown ({n})', empty: 'Nothing matches.',
  catalogNote: 'Tick an entry to add it. Hover over a name to read what will be drawn.',
  ownPrompt: 'What it looks like (optional)', add: 'Add', ownSize: 'Size', sizes: ['Small', 'Medium', 'Large', 'Very large'],
  ownTiles: 'Size on the map', itemIcon: 'Item icon', tiles: '{w}×{h} tiles', ownFrames: 'Frames', ownLoop: 'Loops', ownDark: 'Dark or smoky',
  metaFrames: '{n} frames', metaStates: '{n} states',
  relative: 'Keep weapons to scale with each other',
  relativeHint: 'A dagger stays smaller than a greatsword. Off: every weapon fills its cell, as an inventory icon does.',
  guide: 'Send a layout guide', guideHint: 'A plain image that shows the model the grid and how large to draw. Turn it off if grey shapes appear in the results.',
  guideLink: 'Layout guide', blackScreen: 'Black screen', colourScreen: 'Colour screen',
  missing: 'Not drawn: {list}', screenWarning: 'The background is not black, so glow may look washed out. Generate this sheet again.',
  errors: {
    decode: 'The image could not be read.', small: 'The image is too small for this grid.',
    background: 'No flat background colour was found around the sheet, so the sprites could not be cut out. Generate it again or import a sheet with a plain background.',
  } as Record<string, string>,
  entry: 'Entry', resultName: 'Result name', backdrop: 'Preview background', checker: 'Checker', darkBackdrop: 'Dark', lightBackdrop: 'Light',
  entrySize: '{w}×{h} px', gallery: 'All entries', sheetInfo: 'Sheet {w}×{h} · {cell} px cells', downloadZip: 'Download sprites ZIP',
  zipHint: 'The ZIP holds the sheet, one cut-out PNG per entry and manifest.json with names, sizes and frame positions.', recentCount: '{n} entries',
  brokenResult: 'This saved result does not match its image, so it cannot be shown. Delete it and build the result again.',
  downloadGodot: 'Godot sprite frames', rpgIcons: 'RPG Maker MZ icons', rpgTileset: 'RPG Maker MZ tileset', rpgAnimations: 'RPG Maker MZ animations',
  collision: 'Collision', layer: 'Drawn', showCollision: 'Show collision',
  collisions: {
    solid: 'Solid: blocks with its whole shape', base: 'Solid base: walk behind the top', trigger: 'Trigger: reports overlaps, never blocks', none: 'None: walk through',
  } as Record<Collision, string>,
  layers: { behind: 'Under characters (rugs, wall decor)', sorted: 'Sorted with characters by its base', front: 'Over characters (hanging things)' } as Record<Layer, string>,
  collisionHint: 'The outline is the part that blocks (red) or triggers (teal), taken from the drawing. Godot scenes, Unity physics shapes, RPG Maker passage flags and manifest.json all use it.',
  hitArea: 'Hit area', showHit: 'Show hit area', hitFrames: 'Frames that hit: {list}',
  showGrip: 'Show grip and tip', gripFound: 'Grip found at {x}, {y}', gripPlaced: 'Grip placed at {x}, {y}', resetGrip: 'Use the detected grip',
  gripHint: 'The red ring is where a hand holds the weapon and the blue square is its tip, found along its length. Click the preview to move the grip. Godot scenes and Unity sprites turn about the grip.',
  hitHint: 'The orange outline is where this frame hits, taken from the bright core of the effect; faint frames at the start and end hit nothing. Godot scenes switch the shape with the frame, Unity sprites carry it per frame and manifest.json lists it.',
}

export type AssetCopy = typeof en

const zh: AssetCopy = {
  kinds: {
    weapon: {
      title: '武器工作室',
      intro: '从目录中挑选武器或描述你自己的武器，用本地图像代理每张图生成几件，每件武器都会抠出透明背景，可下载为图集或单独的精灵图。',
      card: '从剑到火炮：从大型目录中挑选或自行描述，获得风格统一、背景透明的干净精灵图。',
      step: '2 · 武器', browse: '浏览全部武器', catalogue: '武器目录', search: '搜索武器',
      none: '还没有武器。浏览目录或添加你自己的武器。', selected: '已选 {n} 件武器 · {cells} 个精灵', run: '生成武器（{n}）',
      name: '例如：新手武器', theme: '例如：黑暗奇幻，磨损的钢与皮革', unit: '格子尺寸', batch: '每张图的精灵数',
      view: '摆放方向', own: '添加自定义武器', ownName: '例如：月光细剑',
      engines: 'Godot：SpriteFrames 资源中每件武器一个动画，附预览场景，并为每件武器生成以握点为原点、带尖端标记与命中区的场景。Unity：导入资源包后每件武器都是以握点为轴心的已命名精灵。RPG Maker MZ：32 像素图标，每行 16 个，可加入 img/system/IconSet.png。',
    },
    object: {
      title: '物件工作室',
      intro: '从目录中挑选家具、道具、药水、植物等，或描述你自己的物件，用本地图像代理每张图生成几件。每件物件都会抠出透明背景：地图物件按格数确定尺寸，道具则为图标。',
      card: '家具、药水、植物、战利品与地牢道具：从大型目录中挑选或自行描述，尺寸贴合你的地图格。',
      step: '2 · 物件', browse: '浏览全部物件', catalogue: '物件目录', search: '搜索物件',
      none: '还没有物件。浏览目录或添加你自己的物件。', selected: '已选 {n} 件物件 · {cells} 个精灵', run: '生成物件（{n}）',
      name: '例如：酒馆内景', theme: '例如：温馨的中世纪村庄，暖色木材与黄铜', unit: '地图格尺寸', batch: '每张图的精灵数',
      view: '视角', own: '添加自定义物件', ownName: '例如：占卜师的桌子',
      engines: 'Godot：每个地图物件都是带碰撞的场景（StaticBody2D，触发区为 Area2D），预览场景把它们放在按 Y 排序的地面上。Unity：每件物件都是已命名的精灵，每格一个单位，地图物件的碰撞写入精灵的物理形状。RPG Maker MZ：地图物件导出为 48 像素的图块集（放入 img/tilesets，通行设置在 tiles.json），道具导出为 32 像素图标。',
    },
    effect: {
      title: '特效工作室',
      intro: '从目录中挑选法术、打击与环境特效，或描述你自己的特效，用本地图像代理把每个特效生成为一段短动画。发光特效在黑底上绘制并转换为真正的透明度，柔光可叠加在任何场景上。',
      card: '斩击、法术、爆炸与状态特效：从大型目录中挑选或自行描述，生成带柔和透明光晕的动画。',
      step: '2 · 特效', browse: '浏览全部特效', catalogue: '特效目录', search: '搜索特效',
      none: '还没有特效。浏览目录或添加你自己的特效。', selected: '已选 {n} 个特效 · {cells} 帧', run: '生成特效（{n}）',
      name: '例如：火系法师法术', theme: '例如：鲜艳的奥术魔法，蓝与紫', unit: '帧尺寸', batch: '每张图的特效数',
      view: '方向', own: '添加自定义特效', ownName: '例如：彩虹冲击波',
      engines: 'Godot：SpriteFrames 资源中每个特效一个动画，附预览场景，并为每个特效生成命中范围随帧变化的场景。Unity：导入资源包后会自动生成动画片段与 Animator Controller，每帧精灵带有其命中范围。RPG Maker MZ：每个特效一张 192 像素格子的图，放入 img/animations。',
    },
  },
  views: {
    icon: '背包图标（斜放）', upright: '竖直（便于手持）', flat: '水平横放', topdown: '俯视 RPG（四分之三视角）', side: '侧视',
    left: '朝左（与角色工作室一致）', right: '朝右',
  },
  categories: {
    sword: '剑', greatsword: '大剑', dagger: '匕首', axe: '斧', blunt: '锤与钝器', polearm: '长柄武器', bow: '弓弩', thrown: '投掷',
    magic: '法器', firearm: '枪炮', exotic: '奇门兵器', shield: '盾',
    furniture: '家具', container: '容器', potion: '药水', food: '食物', treasure: '财宝', tool: '工具', book: '书卷', light: '灯火',
    plant: '植物', tree: '树木', rock: '岩石与矿物', decor: '装饰', structure: '建筑部件', dungeon: '地牢', material: '材料', gear: '装备',
    slash: '斩击', impact: '打击', fire: '火', ice: '冰', lightning: '雷电', water: '水', wind: '风', earth: '土', holy: '神圣', dark: '黑暗',
    arcane: '奥术', nature: '自然', support: '辅助', explosion: '爆炸', projectile: '飞行物', ambient: '环境', custom: '自定义',
  },
  stepStyle: '1 · 风格', packName: '素材包名称', theme: '主题与配色', styleReference: '风格参考图',
  styleReferenceHint: '可选：每张图都会沿用这张图的画风与配色，例如你的角色参考图。',
  needItems: '请至少选择一个条目。', limit: '一次最多 {n} 个条目。', inSheets: ' · {m} 张图', total: '{cells} 格，共 {jobs} 张图',
  designs: '款式数', designsOf: '{name} 的款式数', framesOf: '{name} 的帧数', addShown: '添加当前显示的全部（{n}）', empty: '没有匹配的条目。',
  catalogNote: '勾选条目即可添加。把鼠标悬停在名称上可查看将要绘制的内容。',
  ownPrompt: '外观描述（可选）', add: '添加', ownSize: '大小', sizes: ['小', '中', '大', '特大'],
  ownTiles: '地图上的尺寸', itemIcon: '道具图标', tiles: '{w}×{h} 格', ownFrames: '帧数', ownLoop: '循环', ownDark: '深色或烟雾',
  metaFrames: '{n} 帧', metaStates: '{n} 个状态',
  relative: '保持武器之间的相对大小',
  relativeHint: '匕首会比大剑小。关闭时：每件武器都像背包图标一样填满格子。',
  guide: '发送布局参考图', guideHint: '一张简单的图片，告诉模型网格位置与绘制大小。如果结果中出现灰色形状，请关闭。',
  guideLink: '布局参考图', blackScreen: '黑色背景', colourScreen: '纯色背景',
  missing: '未绘制：{list}', screenWarning: '背景不是黑色，光晕可能发灰。请重新生成这张图。',
  errors: {
    decode: '无法读取这张图片。', small: '图片太小，放不下这个网格。',
    background: '图片四周没有找到纯色背景，无法抠出精灵。请重新生成，或导入纯色背景的图片。',
  },
  entry: '条目', resultName: '结果名称', backdrop: '预览背景', checker: '棋盘格', darkBackdrop: '深色', lightBackdrop: '浅色',
  entrySize: '{w}×{h} 像素', gallery: '全部条目', sheetInfo: '图集 {w}×{h} · 每格 {cell} 像素', downloadZip: '下载精灵 ZIP',
  zipHint: 'ZIP 中包含图集、每个条目一张已裁切的 PNG，以及记录名称、尺寸与帧坐标的 manifest.json。', recentCount: '{n} 个条目',
  brokenResult: '这个已保存的结果与其图片不匹配，无法显示。请删除后重新生成结果。',
  downloadGodot: 'Godot 精灵帧资源', rpgIcons: 'RPG Maker MZ 图标', rpgTileset: 'RPG Maker MZ 图块集', rpgAnimations: 'RPG Maker MZ 动画',
  collision: '碰撞', layer: '绘制层级', showCollision: '显示碰撞',
  collisions: { solid: '实体：整个形状都会阻挡', base: '底座实体：可走到上半部分后面', trigger: '触发区：只报告重叠，不阻挡', none: '无：可直接穿过' },
  layers: { behind: '在角色下方（地毯、墙上装饰）', sorted: '按底部位置与角色排序', front: '在角色上方（悬挂物）' },
  collisionHint: '轮廓为阻挡（红色）或触发（青色）的部分，取自画出的图像。Godot 场景、Unity 物理形状、RPG Maker 通行设置与 manifest.json 都使用它。',
  hitArea: '命中范围', showHit: '显示命中范围', hitFrames: '会命中的帧：{list}',
  showGrip: '显示握点与尖端', gripFound: '检测到的握点：{x}, {y}', gripPlaced: '手动放置的握点：{x}, {y}', resetGrip: '使用检测到的握点',
  gripHint: '红圈是手握持武器的位置，蓝色方块是武器尖端，均沿武器长度方向检测得出。点击预览可移动握点。Godot 场景与 Unity 精灵都以握点为旋转中心。',
  hitHint: '橙色轮廓是这一帧的命中范围，取自特效明亮的核心部分；开头与结尾较淡的帧不会命中。Godot 场景会随帧切换形状，Unity 精灵逐帧带有该形状，manifest.json 也会列出。',
}

const ja: AssetCopy = {
  kinds: {
    weapon: {
      title: '武器スタジオ',
      intro: 'カタログから武器を選ぶか自分で説明し、ローカルの画像エージェントで 1 枚に数点ずつ生成します。武器はすべて透明背景で切り抜かれ、シートまたは個別のスプライトとしてダウンロードできます。',
      card: '剣から大砲まで：大きなカタログから選ぶか自分で説明して、同じ画風の透明なスプライトを作れます。',
      step: '2 · 武器', browse: 'すべての武器を見る', catalogue: '武器カタログ', search: '武器を検索',
      none: 'まだ武器がありません。カタログを見るか、自分の武器を追加してください。', selected: '武器 {n} 点 · スプライト {cells} 個', run: '武器を生成（{n}）',
      name: '例：初期装備の武器', theme: '例：ダークファンタジー、使い込まれた鋼と革', unit: 'セルサイズ', batch: '1 枚あたりのスプライト数',
      view: '向き', own: '自分の武器を追加', ownName: '例：月光のレイピア',
      engines: 'Godot：SpriteFrames リソースに武器ごとのアニメーションが入り、プレビュー用シーンと、持ち手を原点に先端マーカーと当たり判定を持つ武器ごとのシーンも付きます。Unity：パッケージを読み込むと武器ごとに持ち手を軸にした名前付きスプライトになります。RPGツクールMZ：32 px のアイコンが 1 行 16 個で並び、img/system/IconSet.png に追加できます。',
    },
    object: {
      title: 'オブジェクトスタジオ',
      intro: 'カタログから家具、アイテム、ポーション、植物などを選ぶか自分で説明し、ローカルの画像エージェントで 1 枚に数点ずつ生成します。すべて透明背景で切り抜かれ、マップ用オブジェクトはタイル数で大きさが決まり、アイテムはアイコンになります。',
      card: '家具、ポーション、植物、戦利品、ダンジョンの小物：大きなカタログから選ぶか自分で説明して、タイルに合った大きさで作れます。',
      step: '2 · オブジェクト', browse: 'すべてのオブジェクトを見る', catalogue: 'オブジェクトカタログ', search: 'オブジェクトを検索',
      none: 'まだオブジェクトがありません。カタログを見るか、自分のオブジェクトを追加してください。', selected: 'オブジェクト {n} 点 · スプライト {cells} 個', run: 'オブジェクトを生成（{n}）',
      name: '例：酒場の内装', theme: '例：温かみのある中世の村、木と真鍮', unit: 'タイルサイズ', batch: '1 枚あたりのスプライト数',
      view: '視点', own: '自分のオブジェクトを追加', ownName: '例：占い師のテーブル',
      engines: 'Godot：マップ用オブジェクトはそれぞれ当たり判定付きのシーン（StaticBody2D、トリガーは Area2D）になり、プレビューでは Y ソートの床に並びます。Unity：オブジェクトごとに名前付きスプライト（1 タイル 1 ユニット）になり、マップ用オブジェクトは当たり判定をスプライトの物理形状として持ちます。RPGツクールMZ：マップ用オブジェクトは 48 px のタイルセット（img/tilesets 用、通行設定は tiles.json）、アイテムは 32 px のアイコンになります。',
    },
    effect: {
      title: 'エフェクトスタジオ',
      intro: 'カタログから魔法、ヒット、環境エフェクトを選ぶか自分で説明し、ローカルの画像エージェントでそれぞれ短いアニメーションとして生成します。光るエフェクトは黒背景で描かれて本物の透明度に変換されるので、柔らかな光がどんな場面にもなじみます。',
      card: '斬撃、魔法、爆発、状態エフェクト：大きなカタログから選ぶか自分で説明して、柔らかく透ける光のアニメーションを作れます。',
      step: '2 · エフェクト', browse: 'すべてのエフェクトを見る', catalogue: 'エフェクトカタログ', search: 'エフェクトを検索',
      none: 'まだエフェクトがありません。カタログを見るか、自分のエフェクトを追加してください。', selected: 'エフェクト {n} 個 · {cells} コマ', run: 'エフェクトを生成（{n}）',
      name: '例：炎の魔法使いの呪文', theme: '例：鮮やかな秘術の魔法、青と紫', unit: 'コマサイズ', batch: '1 枚あたりのエフェクト数',
      view: '方向', own: '自分のエフェクトを追加', ownName: '例：虹色の衝撃波',
      engines: 'Godot：SpriteFrames リソースにエフェクトごとのアニメーションが入り、プレビュー用シーンと、攻撃範囲がコマに合わせて変わるエフェクトごとのシーンも付きます。Unity：パッケージを読み込むとクリップと Animator Controller が自動で作られ、各コマのスプライトが攻撃範囲を持ちます。RPGツクールMZ：エフェクトごとに 192 px セルのシートができ、img/animations に置けます。',
    },
  },
  views: {
    icon: 'インベントリアイコン（斜め）', upright: '縦向き（手に持たせる用）', flat: '横向き', topdown: '見下ろし RPG（斜め上から）', side: '横から',
    left: '左向き（キャラクタースタジオと同じ）', right: '右向き',
  },
  categories: {
    sword: '剣', greatsword: '大剣', dagger: '短剣', axe: '斧', blunt: '槌・鈍器', polearm: '長柄武器', bow: '弓', thrown: '投てき',
    magic: '魔法具', firearm: '銃火器', exotic: '特殊武器', shield: '盾',
    furniture: '家具', container: '容器', potion: 'ポーション', food: '食べ物', treasure: '財宝', tool: '道具', book: '書物', light: '明かり',
    plant: '植物', tree: '樹木', rock: '岩・鉱石', decor: '装飾', structure: '建造物', dungeon: 'ダンジョン', material: '素材', gear: '装備',
    slash: '斬撃', impact: '打撃', fire: '炎', ice: '氷', lightning: '雷', water: '水', wind: '風', earth: '土', holy: '聖', dark: '闇',
    arcane: '秘術', nature: '自然', support: '補助', explosion: '爆発', projectile: '飛び道具', ambient: '環境', custom: 'オリジナル',
  },
  stepStyle: '1 · スタイル', packName: 'パック名', theme: 'テーマと配色', styleReference: 'スタイル参照画像',
  styleReferenceHint: '任意：すべてのシートがこの画像の画風と配色に合わせます。キャラクターの参照画像などが使えます。',
  needItems: '項目を 1 つ以上選んでください。', limit: '1 回に選べるのは {n} 項目までです。', inSheets: ' · {m} 枚', total: '{cells} セル、{jobs} 枚',
  designs: 'デザイン数', designsOf: '{name} のデザイン数', framesOf: '{name} のコマ数', addShown: '表示中をすべて追加（{n}）', empty: '一致する項目はありません。',
  catalogNote: '項目を選ぶと追加されます。名前にカーソルを合わせると描かれる内容を確認できます。',
  ownPrompt: '見た目の説明（任意）', add: '追加', ownSize: '大きさ', sizes: ['小', '中', '大', '特大'],
  ownTiles: 'マップ上の大きさ', itemIcon: 'アイテムアイコン', tiles: '{w}×{h} タイル', ownFrames: 'コマ数', ownLoop: 'ループ', ownDark: '暗い・煙状',
  metaFrames: '{n} コマ', metaStates: '{n} 状態',
  relative: '武器同士の大きさの比率を保つ',
  relativeHint: '短剣は大剣より小さく描かれます。オフ：どの武器もインベントリアイコンのようにセルいっぱいに描かれます。',
  guide: 'レイアウトガイドを送る', guideHint: 'グリッドと描く大きさをモデルに伝える簡単な画像です。結果に灰色の図形が出る場合はオフにしてください。',
  guideLink: 'レイアウトガイド', blackScreen: '黒背景', colourScreen: '単色背景',
  missing: '描かれていません：{list}', screenWarning: '背景が黒ではないため、光が白っぽく見えることがあります。このシートを再生成してください。',
  errors: {
    decode: '画像を読み込めませんでした。', small: 'このグリッドには画像が小さすぎます。',
    background: 'シートの周囲に単色の背景が見つからず、スプライトを切り抜けませんでした。再生成するか、単色背景のシートを読み込んでください。',
  },
  entry: '項目', resultName: '結果の名前', backdrop: 'プレビュー背景', checker: '市松模様', darkBackdrop: '暗い', lightBackdrop: '明るい',
  entrySize: '{w}×{h} px', gallery: 'すべての項目', sheetInfo: 'シート {w}×{h} · {cell} px セル', downloadZip: 'スプライト ZIP をダウンロード',
  zipHint: 'ZIP にはシート、項目ごとに切り出した PNG、名前・サイズ・コマ位置を記した manifest.json が入っています。', recentCount: '{n} 項目',
  brokenResult: '保存された結果が画像と一致しないため表示できません。削除して結果を作り直してください。',
  downloadGodot: 'Godot スプライトフレーム', rpgIcons: 'RPGツクールMZ アイコン', rpgTileset: 'RPGツクールMZ タイルセット', rpgAnimations: 'RPGツクールMZ アニメーション',
  collision: '当たり判定', layer: '描画の重なり', showCollision: '当たり判定を表示',
  collisions: { solid: '固体：形全体でふさぐ', base: '足元だけ固体：上部の後ろを通れる', trigger: 'トリガー：重なりを知らせるだけでふさがない', none: 'なし：通り抜けられる' },
  layers: { behind: 'キャラクターの下（じゅうたん、壁飾り）', sorted: '足元の位置でキャラクターと前後を決める', front: 'キャラクターの上（吊り下げ物）' },
  collisionHint: '輪郭はふさぐ部分（赤）またはトリガーの部分（青緑）で、描かれた絵から取っています。Godot のシーン、Unity の物理形状、RPGツクールの通行設定、manifest.json はすべてこれを使います。',
  hitArea: '攻撃範囲', showHit: '攻撃範囲を表示', hitFrames: '当たるコマ：{list}',
  showGrip: '持ち手と先端を表示', gripFound: '検出した持ち手：{x}, {y}', gripPlaced: '手で置いた持ち手：{x}, {y}', resetGrip: '検出した持ち手に戻す',
  gripHint: '赤い輪が手で持つ位置、青い四角が武器の先端で、武器の長さ方向に沿って検出しています。プレビューをクリックすると持ち手を動かせます。Godot のシーンと Unity のスプライトは持ち手を中心に回転します。',
  hitHint: 'オレンジの輪郭はこのコマの攻撃範囲で、エフェクトの明るい芯から取っています。最初と最後の薄いコマは当たりません。Godot のシーンはコマに合わせて形を切り替え、Unity のスプライトはコマごとに形を持ち、manifest.json にも記載されます。',
}

export const ASSET_COPY: Record<Lang, AssetCopy> = { en, zh, ja }
