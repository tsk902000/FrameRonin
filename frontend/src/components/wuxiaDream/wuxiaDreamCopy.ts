// UI strings for Wuxia Dream (zh / en / ja). Original wording for the local workbench.
import type { WuxiaDirection, WuxiaSlot } from '../../lib/wuxiaProject'

interface DirectionCopy { name: string; kicker: string; body: string; focus: string[]; boundary: string }
interface StepCopy { label: string; title: string; body: string }
interface RoleCopy { tag: string; title: string; body: string }
interface ToolRow { need: string; tool: string; output: string }

export type ParamName = 'hp' | 'speed' | 'startCoins' | 'attackDamage' | 'damage' | 'followDistance' | 'joinRadius' | 'aggroRadius' | 'dropCoins' | 'interactRadius'

export interface WuxiaCopy {
  back: string; title: string; tagline: string; intro: string
  directionsTitle: string; directionsIntro: string; directions: Record<WuxiaDirection, DirectionCopy>; useDirection: string; chosenDirection: string
  stepsTitle: string; steps: [StepCopy, StepCopy, StepCopy]; goToStep: string
  rolesTitle: string; rolesIntro: string; roles: Record<WuxiaSlot, RoleCopy>
  scopeTitle: string; scope: string; toolsTitle: string; toolHeaders: [string, string, string]; tools: ToolRow[]
  workbench: string; workbenchIntro: string; seed: string; randomSeed: string
  stepWorld: string; stepTown: string; stepRoster: string; previous: string; next: string
  saveProject: string; loadProject: string; exportGodot: string; exported: (site: string, placeholders: number) => string
  projectError: string; libraryMissing: (names: string) => string; exportError: string
  saveError: string; draftRepaired: string; draftUnreadable: string; downloadDraft: string; layoutSeed: string
  openWorld: string; openBuilding: string; openNpc: string; deeperEdits: string
  saveWorldRecipe: string; importWorldRecipe: string; saveLayout: string; importLayout: string; fileError: string
  generating: string; generateError: string; noSite: string
  map2d: string; preview3d: string; mapLabel: string; preview3dLabel: string; webgl: string; worldView: string; townView: string
  summary: (s: { site: string; buildings: number; streets: number; height: string }) => string
  site: string; siteOption: (index: number, name: string) => string; facing: string; facingRoad: string; facingPad: string
  entrance: string; entranceOption: (index: number, roads: string) => string; noEntrance: string; buildingClass: string
  fitPad: string; issueWater: string; issueEdge: string; townHint: string
  refineTerrain: string; refinedTerrain: string; discardTerrain: string; draftNotSaved: string
  /** Undo history of the town editor could not be stored in this browser. */
  historyNotKept: string
  /** Plant Asset Dock in the world step: what the assets do, and why one was refused or not kept. */
  assetsHint: string; assetsTooLarge: (size: string) => string; assetsNotKept: string; assetsNotRestored: string
  /** A refined terrain that would make the project pass 8 MB even with the project's own assets: the old one is kept. */
  terrainTooLarge: (size: string) => string
  /** Pinned town sites of a refined terrain that had to be chosen again (their pad is no longer buildable). */
  pinMoved: (sites: string) => string
  editTown: string; editTownHint: string; editCanvas: string; curvedEaves: string; curvedEavesHint: string
  /** The SpriteBook Terrain add-on option of the Godot export. */
  terrainAddon: string; terrainAddonHint: string
  source: string; placeholder: string; fromLibrary: string; pickNpc: string; createNpc: string; createTitle: string; libraryEmpty: string
  name: string; lines: string; linesHint: string; preview: (name: string) => string
  params: Record<ParamName, string>
  items: string; itemName: string; itemPrice: string; itemHeal: string; addItem: string; removeItem: string
  libraryError: string
}

const en: WuxiaCopy = {
  back: 'Back', title: 'Wuxia Dream', tagline: 'Mountains, a market town and a few wanderers: a street you can walk into.',
  intro: 'Three steps on one seed: shape a landscape, raise a town on it, then put a hero, a companion, a rival and a shopkeeper in the streets. Everything runs locally and exports as one Godot 4 project.',
  directionsTitle: 'Pick a direction', directionsIntro: 'Each direction is a starting point for the tools below. The tools build the setting; the story is yours.',
  directions: {
    wanderer: { name: 'Wandering Sword', kicker: 'A long road and an inn at the foot of the hills.', body: 'A lively market street on a river valley, a road leading out to the peaks, and a handful of people with their own business. Build that small world first, then write the first encounter.',
      focus: ['World: valley, river and the road out', 'Town: one long street around an inn', 'Roster: hero, companion and innkeeper'], boundary: 'Quests, story, martial arts and stats are yours to build.' },
    sect: { name: 'Mountain Sect', kicker: 'A gate in the clouds and a hall above the pines.', body: 'Cold ridges become the backdrop of a sect. Temples and walls cluster around a pagoda; the people inside are masters, disciples and the occasional visitor.',
      focus: ['World: high ridges and terraces in a cold climate', 'Town: a walled temple cluster', 'Roster: disciple, senior, challenger and keeper'], boundary: 'Cultivation, realms, flying swords and alchemy need their own systems.' },
    retreat: { name: 'Quiet Old Town', kicker: 'Lanterns on a winding street by the water.', body: 'A winding lane of teahouses beside a river, lit at night. If you already have a landscape, start here with the town and its people.',
      focus: ['World: gentle hills, rivers and lakes', 'Town: a curving lane with a fence and night lights', 'Roster: shopkeeper first, then the guests'], boundary: 'Farming, inn management and life simulation are left for you to add.' },
  },
  useDirection: 'Use this direction', chosenDirection: 'Current direction',
  stepsTitle: 'Three steps to a walkable street',
  steps: [
    { label: '01 Shape the world', title: 'Find a valley and a mountain', body: 'Generate terrain, rivers, roads and points of interest from one seed. Leave a flat pad big enough for a town.' },
    { label: '02 Build the town', title: 'Raise a market town', body: 'Lay a wuxia street on the chosen site: the ground is levelled under it and the main street turns towards the road.' },
    { label: '03 Add the people', title: 'Meet the wanderers', body: 'Cast a hero, a companion, a rival and a shopkeeper from your NPC library, the image agent or the built-in figures.' },
  ],
  goToStep: 'Open this step',
  rolesTitle: 'Four roles in the street', rolesIntro: 'Each role uses the NPC runtime that ships with the export.',
  roles: {
    hero: { tag: 'Hero · player', title: 'The one you play', body: 'Walks and runs with WASD, followed by a camera; talks, trades and fights, with HP and coins on the HUD. Their past is yours to write.' },
    rival: { tag: 'Rival · combat', title: 'Someone to cross swords with', body: 'Hunts the hero within a radius, attacks in range and drops coins when beaten. In this scene the rival waits until the companion has joined.' },
    companion: { tag: 'Companion · party', title: 'Someone at your side', body: 'Joins when the hero comes close or talks, follows at a set distance and helps in fights.' },
    merchant: { tag: 'Shopkeeper · shop', title: 'A counter in the town', body: 'Talks first, then opens a shop window with the items, prices and healing you set.' },
  },
  scopeTitle: 'What you get, and what is left to you',
  scope: 'The export gives you a terrain with collision, water, roads and vegetation, a town on levelled ground, four characters with movement, dialogue, a shop and a duel, a follow camera and a HUD. Quests, story, martial-arts moves, cultivation, economy and saving are not included: build them on top of this scene.',
  toolsTitle: 'Which tool does what', toolHeaders: ['You want', 'Tool', 'You get'],
  tools: [
    { need: 'Mountains, rivers and roads', tool: 'World Generator', output: 'Terrain with collision, water, roads, vegetation and day/night' },
    { need: 'Characters and their roles', tool: 'NPC library', output: 'Sprite sheets, clips and reusable Godot scenes' },
    { need: 'Streets and buildings', tool: 'Building Generator', output: 'Parametric wuxia buildings and town layouts' },
  ],
  workbench: 'Wuxia Dream workbench', workbenchIntro: 'All three steps share this seed and this project. Changes update the preview right away.',
  seed: 'Shared seed', randomSeed: 'New seed',
  stepWorld: 'World', stepTown: 'Town', stepRoster: 'Roster', previous: 'Previous step', next: 'Next step',
  saveProject: 'Save project JSON', loadProject: 'Load project JSON', exportGodot: 'Export Godot 4 project',
  exported: (site, placeholders) => `Exported the town on ${site}${placeholders ? `; ${placeholders} role(s) use the built-in figure` : ''}.`,
  projectError: 'This file is not a valid Wuxia Dream project.', libraryMissing: names => `Not in your NPC library, using the built-in figure: ${names}`,
  saveError: 'Fix these fields before saving the project',
  draftRepaired: 'Some fields in this browser’s draft were empty or invalid and were reset to their defaults.',
  draftUnreadable: 'The draft saved in this browser could not be read, so a new project was started. The old draft is kept in this browser; download it to keep a copy.',
  downloadDraft: 'Download old draft',
  layoutSeed: 'This layout was made with another seed. The town keeps the shared seed, so its buildings are laid out anew and the file’s per-building edits are not used.',
  exportError: 'The project could not be exported', openWorld: 'Open World Generator', openBuilding: 'Open Building Generator', openNpc: 'Open NPC library',
  deeperEdits: 'Deeper edits', saveWorldRecipe: 'Save world recipe', importWorldRecipe: 'Import world recipe', saveLayout: 'Save building layout', importLayout: 'Import building layout',
  fileError: 'That file could not be read.', generating: 'Generating the world…', generateError: 'These settings cannot produce a world.', noSite: 'This world has no town site. Lower the sea level or the town pad size.',
  map2d: '2D map', preview3d: '3D preview', mapLabel: 'Wuxia Dream map', preview3dLabel: 'Wuxia Dream 3D preview', webgl: 'WebGL is unavailable in this browser.',
  worldView: 'Whole world', townView: 'Town close-up',
  summary: s => `Town on ${s.site} at ${s.height} m · ${s.buildings} buildings · ${s.streets} streets`,
  site: 'Town site', siteOption: (i, name) => `Site ${i} · ${name}`, facing: 'Main street faces', facingRoad: 'the road entrance', facingPad: 'the long side of the pad',
  entrance: 'Road entrance', entranceOption: (i, roads) => `Entrance ${i} (${roads})`, noEntrance: 'No road reaches this site.', buildingClass: 'Main building',
  refineTerrain: 'Refine terrain in the Terrain Editor',
  refinedTerrain: 'The world uses the terrain refined in the Terrain Editor; the town sites stay where they were, rivers and roads follow the new ground, and its paint and plants are kept. A new seed, or a world recipe with another number of height samples, drops it.',
  discardTerrain: 'Discard refined terrain',
  draftNotSaved: 'This browser’s storage is full, so the project draft could not be saved. The refined terrain will be lost when you leave this page or open another tool; save the project JSON to keep it.',
  historyNotKept: 'This browser refused to store the undo history, so undo works only until you leave this page.',
  assetsHint: 'Your own plant meshes and sprites replace the built-in plants in the Godot export. They are saved in the project JSON (8 MB at most) and kept in this browser’s draft.',
  assetsTooLarge: size => `This asset would make the project ${size} MB, more than the 8 MB a Wuxia Dream project can hold. Use a smaller file.`,
  assetsNotKept: 'This browser refused to keep the plant assets in its draft. They stay until you leave this page; save the project JSON to keep them.',
  assetsNotRestored: 'The plant assets of this browser’s draft could not be restored. Add them again or load a saved project.',
  terrainTooLarge: size => `The refined terrain would make the project ${size} MB, more than the 8 MB a Wuxia Dream project can hold, so the previous terrain is kept. Remove plant assets, or paint fewer plants, and apply again.`,
  pinMoved: sites => `${sites}: the pad is no longer buildable where it was pinned (water, cliff or map edge), so the site was chosen again.`,
  fitPad: 'Fit the town pad to this town', issueWater: 'The town overlaps water; water cells are kept, so check the shore.', issueEdge: 'The town reaches past the edge of the world.',
  townHint: 'The ground is flattened under the town and blended into the slope around it; buildings, streets and actors stand on it.',
  editTown: 'Arrange buildings',
  editTownHint: 'Drag a building to move it, press R to turn it and use the placement fields for height, floors and type. The ground is flattened again around the new layout, so moved buildings stay on the terrain in the map, the 3D preview and the Godot export; raised buildings get a stone footing.',
  editCanvas: 'Town layout editor',
  curvedEaves: 'Curved eaves', curvedEavesHint: 'Curved eaves are written as ArrayMesh surfaces (Godot 4.2 or later).',
  terrainAddon: 'Include Godot editor add-on',
  terrainAddonHint: 'The world terrain becomes a SpriteBookTerrain node you can sculpt and paint in the Godot editor (open world/world.tscn and select Terrain). The town, water, roads, vegetation and navigation stay in place.',
  source: 'Character', placeholder: 'Built-in figure', fromLibrary: 'From my NPC library', pickNpc: 'Library NPC', createNpc: 'Create with image agent', createTitle: 'Create an NPC',
  libraryEmpty: 'Your NPC library is empty. Create one with the image agent or import a library in the NPC tool.',
  name: 'Name', lines: 'Dialogue lines', linesHint: 'One line per row, up to 8.', preview: name => `${name} preview`,
  params: { hp: 'HP', speed: 'Speed (m/s)', startCoins: 'Starting coins', attackDamage: 'Attack damage', damage: 'Damage', followDistance: 'Follow distance (m)',
    joinRadius: 'Join radius (m)', aggroRadius: 'Aggro radius (m)', dropCoins: 'Coins dropped', interactRadius: 'Talk radius (m)' },
  items: 'Shop items', itemName: 'Item', itemPrice: 'Price', itemHeal: 'Heals', addItem: 'Add item', removeItem: 'Remove',
  libraryError: 'The NPC library could not be read',
}

const zh: WuxiaCopy = {
  back: '返回', title: '圆梦武侠', tagline: '远山、集镇与几位江湖人，在一条你能亲自走过的街上相遇。',
  intro: '一颗种子，三步完成：先塑出山水，再在上面立一座小镇，最后把少侠、同伴、劲敌和掌柜放进街巷。全部在本地运行，并导出为一个 Godot 4 项目。',
  directionsTitle: '选一个方向', directionsIntro: '每个方向都是下方工具的起点。工具负责搭场景，故事由你来写。',
  directions: {
    wanderer: { name: '仗剑江湖', kicker: '一条远行的路，一间山脚的客栈。', body: '河谷里一条热闹的集市街，一条通往群山的官道，几个各怀心事的人。先把这方小天地搭好，再写下第一场相遇。',
      focus: ['世界：河谷、溪流与出镇的路', '小镇：围着客栈展开的一条长街', '角色：少侠、同伴与掌柜'], boundary: '支线、剧情、招式和数值，留给你慢慢打磨。' },
    sect: { name: '山门问道', kicker: '云中有门，松上有殿。', body: '让寒峰做宗门的远景。殿宇与院墙围着一座宝塔聚在一起，里面是师长、弟子，偶尔也有来访的人。',
      focus: ['世界：寒冷气候下的高山与台地', '小镇：带院墙的殿宇群', '角色：弟子、师兄、挑战者与执事'], boundary: '修炼体系、法宝与御剑飞行，这些玩法要你亲手实现。' },
    retreat: { name: '古镇归隐', kicker: '水边弯弯的老街，夜里亮着灯。', body: '临河一条弯曲的茶楼小巷，入夜灯火通明。已有地形场景的话，可以直接从小镇和人物开始。',
      focus: ['世界：缓丘、河流与湖泊', '小镇：带篱笆和夜灯的弯街', '角色：先有掌柜，再来客人'], boundary: '耕作、经营与日常起居的玩法，还得你自己补上。' },
  },
  useDirection: '用这个方向', chosenDirection: '当前方向',
  stepsTitle: '三步，从一片山水走到一条街',
  steps: [
    { label: '01 塑造世界', title: '寻一片河谷与远山', body: '用一颗种子生成地形、河流、道路和探索点，并留出一块足够放下小镇的平地。' },
    { label: '02 搭建聚落', title: '立起一座集镇', body: '在选定的地点铺一条武侠街：小镇下方的地面会被整平，主街朝向来路。' },
    { label: '03 放入角色', title: '请江湖人入场', body: '从你的 NPC 库、图像代理或内置人物中，选出少侠、同伴、劲敌与掌柜。' },
  ],
  goToStep: '打开这一步',
  rolesTitle: '街上的四种身份', rolesIntro: '每种身份都由导出项目自带的 NPC 运行时驱动。',
  roles: {
    hero: { tag: '少侠 · 玩家', title: '由你操控的人', body: 'WASD 行走、奔跑，镜头跟随，可以对话、买卖和战斗，血量与铜钱显示在界面上。身世由你来写。' },
    rival: { tag: '劲敌 · 战斗', title: '值得一战的对手', body: '在一定范围内追击少侠，近身出招，被击败后掉落铜钱。本场景里，劲敌会等同伴入队后才出手。' },
    companion: { tag: '同伴 · 队伍', title: '并肩同行的人', body: '少侠靠近或交谈时入队，按设定距离跟随，并在战斗中出手相助。' },
    merchant: { tag: '掌柜 · 商店', title: '镇上的一方柜台', body: '先寒暄几句，再打开商店，出售你设定的物品、价格和回复量。' },
  },
  scopeTitle: '包含什么，留给你什么',
  scope: '导出项目包含：带碰撞的地形、水面、道路与植被，整平地面上的小镇，四个能移动、对话、买卖和比斗的角色，跟随镜头和界面。任务、剧情、武学招式、修仙体系、经济与存档不在其中，需要你在这个场景上继续制作。',
  toolsTitle: '哪个工具解决什么', toolHeaders: ['你想要', '工具', '得到'],
  tools: [
    { need: '山川、河流与道路', tool: '世界生成器', output: '带碰撞的地形、水面、道路、植被与昼夜' },
    { need: '角色与玩法身份', tool: 'NPC 资源库', output: '精灵图、动作片段与可复用的 Godot 场景' },
    { need: '街巷与建筑', tool: '建筑生成器', output: '参数化武侠建筑与小镇布局' },
  ],
  workbench: '圆梦武侠工作台', workbenchIntro: '三步共用这颗种子和这个项目，改动会立即反映到预览中。',
  seed: '共用种子', randomSeed: '换一颗种子',
  stepWorld: '世界', stepTown: '小镇', stepRoster: '角色', previous: '上一步', next: '下一步',
  saveProject: '保存项目 JSON', loadProject: '载入项目 JSON', exportGodot: '导出 Godot 4 项目',
  exported: (site, placeholders) => `已导出位于 ${site} 的小镇${placeholders ? `；${placeholders} 个角色使用内置人物` : ''}。`,
  projectError: '该文件不是有效的圆梦武侠项目。', libraryMissing: names => `NPC 库中没有，已改用内置人物：${names}`,
  saveError: '保存项目前请先修正以下内容',
  draftRepaired: '本浏览器草稿中有字段为空或无效，已恢复为默认值。',
  draftUnreadable: '无法读取本浏览器中保存的草稿，已新建项目。旧草稿仍保留在本浏览器中，可下载留存。',
  downloadDraft: '下载旧草稿',
  layoutSeed: '该布局使用的是其他种子。小镇仍沿用共享种子，因此建筑会重新排布，文件中针对单栋建筑的修改不会采用。',
  exportError: '项目导出失败', openWorld: '打开世界生成器', openBuilding: '打开建筑生成器', openNpc: '打开 NPC 资源库',
  deeperEdits: '深入编辑', saveWorldRecipe: '保存世界配方', importWorldRecipe: '导入世界配方', saveLayout: '保存建筑布局', importLayout: '导入建筑布局',
  fileError: '无法读取该文件。', generating: '正在生成世界…', generateError: '这组参数无法生成世界。', noSite: '这个世界没有城镇地点。请降低海平面或缩小城镇平台。',
  map2d: '2D 地图', preview3d: '3D 预览', mapLabel: '圆梦武侠地图', preview3dLabel: '圆梦武侠 3D 预览', webgl: '当前浏览器无法使用 WebGL。',
  worldView: '整个世界', townView: '小镇近景',
  summary: s => `小镇位于 ${s.site}，海拔 ${s.height} 米 · ${s.buildings} 栋建筑 · ${s.streets} 条街`,
  site: '城镇地点', siteOption: (i, name) => `地点 ${i} · ${name}`, facing: '主街朝向', facingRoad: '道路入口', facingPad: '平台长边',
  entrance: '道路入口', entranceOption: (i, roads) => `入口 ${i}（${roads}）`, noEntrance: '没有道路通到这个地点。', buildingClass: '主建筑',
  refineTerrain: '在地形编辑器中精修地形',
  refinedTerrain: '世界正在使用地形编辑器中精修的地形；城镇选址保持原位，河流和道路随新地面生成，绘制的材质与植物会保留。更换种子，或导入高度采样数不同的世界配方，会放弃它。',
  discardTerrain: '放弃精修地形',
  draftNotSaved: '本浏览器的存储空间已满，无法保存项目草稿。离开本页或打开其他工具时，精修地形会丢失；请保存项目 JSON 以保留它。',
  historyNotKept: '本浏览器拒绝保存撤销记录，离开本页后将无法撤销。',
  assetsHint: '自己的植物模型和贴图会在 Godot 导出中替换内置植物。它们保存在项目 JSON 中（最多 8 MB），并保留在本浏览器的草稿里。',
  assetsTooLarge: size => `加入此素材后项目将达到 ${size} MB，超过圆梦武侠项目 8 MB 的上限。请换用更小的文件。`,
  assetsNotKept: '本浏览器拒绝在草稿中保存植物素材。离开本页前它们仍然有效；请保存项目 JSON 以保留它们。',
  assetsNotRestored: '无法恢复本浏览器草稿中的植物素材。请重新添加，或载入已保存的项目。',
  terrainTooLarge: size => `应用此精修地形后项目将达到 ${size} MB，超过圆梦武侠项目 8 MB 的上限，因此保留了原来的地形。请移除植物素材或减少绘制的植物后再应用。`,
  pinMoved: sites => `${sites}：原选址已无法建造（水面、陡坡或地图边缘），已重新选择。`,
  fitPad: '按小镇大小调整城镇平台', issueWater: '小镇与水面重叠；水面格子保持不变，请检查岸边。', issueEdge: '小镇超出了世界边缘。',
  townHint: '小镇下方的地面会被整平，并与周围坡地平滑衔接；建筑、街道与角色都立在上面。',
  editTown: '摆放建筑',
  editTownHint: '拖动建筑即可移动，按 R 旋转，在摆放栏里调整高度、层数与类型。地面会按新布局重新整平，移动后的建筑在地图、3D 预览与 Godot 导出中都立在地形上；抬高的建筑会补上石基。',
  editCanvas: '小镇布局编辑器',
  curvedEaves: '曲面飞檐', curvedEavesHint: '曲面飞檐以 ArrayMesh 曲面导出（需 Godot 4.2 及以上）。',
  terrainAddon: '附带 Godot 编辑器插件',
  terrainAddonHint: '世界地形会变成 SpriteBookTerrain 节点，可在 Godot 编辑器中雕刻坡面、绘制地表（打开 world/world.tscn 并选中 Terrain）。小镇、水体、道路、植被与导航保持不变。',
  source: '人物', placeholder: '内置人物', fromLibrary: '来自我的 NPC 库', pickNpc: '库中 NPC', createNpc: '用图像代理创建', createTitle: '创建 NPC',
  libraryEmpty: 'NPC 库是空的。可以用图像代理创建，或在 NPC 工具中导入资源库。',
  name: '名字', lines: '台词', linesHint: '每行一句，最多 8 句。', preview: name => `${name} 预览`,
  params: { hp: '血量', speed: '速度（米/秒）', startCoins: '初始铜钱', attackDamage: '攻击伤害', damage: '伤害', followDistance: '跟随距离（米）',
    joinRadius: '入队范围（米）', aggroRadius: '索敌范围（米）', dropCoins: '掉落铜钱', interactRadius: '交谈范围（米）' },
  items: '商品', itemName: '物品', itemPrice: '价格', itemHeal: '回复', addItem: '添加商品', removeItem: '删除',
  libraryError: '无法读取 NPC 库',
}

const ja: WuxiaCopy = {
  back: '戻る', title: '武侠の夢', tagline: '遠い山、宿場町、旅の人々――歩いて入れる一本の通り。',
  intro: 'ひとつのシードで三段階：山河を形づくり、そこに町を建て、主人公・仲間・宿敵・店主を通りに置きます。すべてローカルで動き、ひとつの Godot 4 プロジェクトとして書き出せます。',
  directionsTitle: '方向を選ぶ', directionsIntro: 'どの方向も下のツールの出発点です。ツールは舞台を作り、物語はあなたが書きます。',
  directions: {
    wanderer: { name: '剣を携えて', kicker: '長い道と、山のふもとの宿。', body: '川沿いのにぎやかな市場通り、峰へ続く街道、それぞれの事情を抱えた数人。まずこの小さな世界を作り、最初の出会いを書きましょう。',
      focus: ['世界：谷と川、町を出る道', '町：宿を中心にした長い通り', '人物：主人公、仲間、宿の主'], boundary: 'クエスト、物語、武術、数値はあなたが作ります。' },
    sect: { name: '山門で道を問う', kicker: '雲の中の門、松の上の堂。', body: '寒い尾根を宗門の背景にします。寺と塀が宝塔を囲み、師と弟子、ときおり訪れる客がいます。',
      focus: ['世界：寒冷な高山と段丘', '町：塀に囲まれた寺院群', '人物：弟子、兄弟子、挑戦者、執事'], boundary: '修行の境地、功法、飛剣、錬丹は別途開発が必要です。' },
    retreat: { name: '古い町に隠れ住む', kicker: '水辺の曲がった路地に、夜の灯り。', body: '川沿いに茶屋が並ぶ曲がりくねった路地。夜は灯りがともります。地形がすでにあるなら、町と人物から始めましょう。',
      focus: ['世界：なだらかな丘、川と湖', '町：柵と夜の灯りがある曲がった通り', '人物：まず店主、それから客'], boundary: '農業、宿の経営、生活シミュレーションはあなたが加えます。' },
  },
  useDirection: 'この方向にする', chosenDirection: '現在の方向',
  stepsTitle: '歩ける通りまで三段階',
  steps: [
    { label: '01 世界を形づくる', title: '山と谷を選ぶ', body: 'ひとつのシードから地形、川、道、見どころを生成し、町が収まる平らな土地を残します。' },
    { label: '02 町を建てる', title: '宿場町を建てる', body: '選んだ場所に武侠の通りを敷きます。町の下の地面は平らにならされ、本通りは道の入口を向きます。' },
    { label: '03 人物を置く', title: '旅の人々に出会う', body: 'NPC ライブラリ、画像エージェント、内蔵の人物から、主人公・仲間・宿敵・店主を選びます。' },
  ],
  goToStep: 'この段階を開く',
  rolesTitle: '通りの四つの役', rolesIntro: 'どの役も、書き出したプロジェクトに含まれる NPC ランタイムで動きます。',
  roles: {
    hero: { tag: '主人公 · プレイヤー', title: 'あなたが操る人', body: 'WASD で歩き走り、カメラが追い、話す・買う・戦うことができ、HP と銭が画面に出ます。生い立ちはあなたが書きます。' },
    rival: { tag: '宿敵 · 戦闘', title: '剣を交える相手', body: '一定の範囲で主人公を追い、近づくと攻撃し、倒すと銭を落とします。この場面では仲間が加わるまで手を出しません。' },
    companion: { tag: '仲間 · パーティ', title: '隣を歩く人', body: '主人公が近づくか話しかけると仲間になり、決めた距離でついて来て、戦いを手伝います。' },
    merchant: { tag: '店主 · 店', title: '町の小さな店先', body: 'まず話し、それから設定した品物・値段・回復量の店を開きます。' },
  },
  scopeTitle: '含まれるもの、あなたに任されるもの',
  scope: '書き出しには、当たり判定のある地形、水、道、植生、平らにならした土地の町、移動・会話・売買・決闘ができる四人、追従カメラと HUD が入っています。クエスト、物語、武術の技、修行体系、経済、セーブは含まれません。この場面の上に作ってください。',
  toolsTitle: 'どのツールが何をするか', toolHeaders: ['作りたいもの', 'ツール', '得られるもの'],
  tools: [
    { need: '山、川、道', tool: 'ワールドジェネレーター', output: '当たり判定のある地形、水、道、植生、昼夜' },
    { need: '人物と役割', tool: 'NPC ライブラリ', output: 'スプライトシート、クリップ、再利用できる Godot シーン' },
    { need: '通りと建物', tool: '建物ジェネレーター', output: 'パラメトリックな武侠建築と町の配置' },
  ],
  workbench: '武侠の夢ワークベンチ', workbenchIntro: '三つの段階はこのシードとプロジェクトを共有します。変更はすぐにプレビューに反映されます。',
  seed: '共通シード', randomSeed: '新しいシード',
  stepWorld: '世界', stepTown: '町', stepRoster: '人物', previous: '前の段階', next: '次の段階',
  saveProject: 'プロジェクト JSON を保存', loadProject: 'プロジェクト JSON を読み込む', exportGodot: 'Godot 4 プロジェクトを書き出す',
  exported: (site, placeholders) => `${site} の町を書き出しました${placeholders ? `（${placeholders} 人は内蔵の人物）` : ''}。`,
  projectError: 'このファイルは有効な武侠の夢プロジェクトではありません。', libraryMissing: names => `NPC ライブラリにないため内蔵の人物を使います：${names}`,
  saveError: 'プロジェクトを保存する前に次の項目を直してください',
  draftRepaired: 'このブラウザの下書きに空または無効な項目があったため、既定値に戻しました。',
  draftUnreadable: 'このブラウザに保存された下書きを読み込めなかったため、新しいプロジェクトを始めました。古い下書きはこのブラウザに残してあり、ダウンロードして保存できます。',
  downloadDraft: '古い下書きをダウンロード',
  layoutSeed: 'このレイアウトは別のシードで作られています。町は共有シードのままなので建物は配置し直され、ファイル内の建物ごとの編集は使われません。',
  exportError: 'プロジェクトを書き出せませんでした', openWorld: 'ワールドジェネレーターを開く', openBuilding: '建物ジェネレーターを開く', openNpc: 'NPC ライブラリを開く',
  deeperEdits: '詳しい編集', saveWorldRecipe: 'ワールドのレシピを保存', importWorldRecipe: 'ワールドのレシピを読み込む', saveLayout: '建物の配置を保存', importLayout: '建物の配置を読み込む',
  fileError: 'ファイルを読めませんでした。', generating: 'ワールドを生成中…', generateError: 'この設定ではワールドを作れません。', noSite: 'このワールドには町の場所がありません。海面か町の平地を小さくしてください。',
  map2d: '2D マップ', preview3d: '3D プレビュー', mapLabel: '武侠の夢マップ', preview3dLabel: '武侠の夢 3D プレビュー', webgl: 'このブラウザでは WebGL を使えません。',
  worldView: 'ワールド全体', townView: '町の拡大',
  summary: s => `${s.site} の町、標高 ${s.height} m · 建物 ${s.buildings} 棟 · 通り ${s.streets} 本`,
  site: '町の場所', siteOption: (i, name) => `場所 ${i} · ${name}`, facing: '本通りの向き', facingRoad: '道の入口', facingPad: '平地の長辺',
  entrance: '道の入口', entranceOption: (i, roads) => `入口 ${i}（${roads}）`, noEntrance: 'この場所に通じる道はありません。', buildingClass: '主な建物',
  refineTerrain: '地形エディターで地形を仕上げる',
  refinedTerrain: 'ワールドは地形エディターで仕上げた地形を使っています。町の候補地は元の場所のまま、川と道は新しい地面に合わせて作られ、塗ったマテリアルと植物は残ります。シードを変えるか、高さサンプル数の異なるワールドレシピを読み込むと破棄されます。',
  discardTerrain: '仕上げた地形を破棄',
  draftNotSaved: 'このブラウザの保存領域がいっぱいのため、プロジェクトの下書きを保存できませんでした。このページを離れるか他のツールを開くと、仕上げた地形は失われます。残すにはプロジェクト JSON を保存してください。',
  historyNotKept: 'このブラウザが元に戻す履歴の保存を拒否したため、このページを離れると元に戻せなくなります。',
  assetsHint: '自分の植物メッシュやスプライトは、Godot 書き出しで内蔵の植物と置き換わります。プロジェクト JSON（最大 8 MB）に保存され、このブラウザの下書きにも残ります。',
  assetsTooLarge: size => `この素材を加えるとプロジェクトが ${size} MB になり、武侠の夢プロジェクトの上限 8 MB を超えます。小さいファイルを使ってください。`,
  assetsNotKept: 'このブラウザが下書きへの植物素材の保存を拒否しました。このページを離れるまでは使えます。残すにはプロジェクト JSON を保存してください。',
  assetsNotRestored: 'このブラウザの下書きにあった植物素材を復元できませんでした。もう一度追加するか、保存したプロジェクトを読み込んでください。',
  terrainTooLarge: size => `この仕上げた地形を適用するとプロジェクトが ${size} MB になり、武侠の夢プロジェクトの上限 8 MB を超えるため、元の地形のままにしました。植物素材を外すか、塗る植物を減らしてから、もう一度適用してください。`,
  pinMoved: sites => `${sites}：固定していた場所に町の平地を作れなくなったため（水面・崖・マップ端）、候補地を選び直しました。`,
  fitPad: '町の平地をこの町に合わせる', issueWater: '町が水と重なっています。水のマスはそのままなので岸を確認してください。', issueEdge: '町がワールドの端を越えています。',
  townHint: '町の下の地面は平らにならされ、周りの斜面へなめらかにつながります。建物、通り、人物はその上に立ちます。',
  editTown: '建物を配置',
  editTownHint: '建物はドラッグで移動、R で回転し、配置欄で高さ・階数・種類を変えられます。地面は新しい配置に合わせてならし直されるので、動かした建物はマップ、3D プレビュー、Godot 書き出しのどれでも地形の上に立ちます。持ち上げた建物には石の基礎が付きます。',
  editCanvas: '町の配置エディター',
  curvedEaves: '曲線の反り軒', curvedEavesHint: '曲線の反り軒は ArrayMesh として書き出されます（Godot 4.2 以降）。',
  terrainAddon: 'Godot エディター用アドオンを同梱',
  terrainAddonHint: 'ワールドの地形が SpriteBookTerrain ノードになり、Godot エディターで彫刻やペイントができます（world/world.tscn を開いて Terrain を選択）。町、水、道路、植生、ナビゲーションはそのまま残ります。',
  source: '人物', placeholder: '内蔵の人物', fromLibrary: '自分の NPC ライブラリから', pickNpc: 'ライブラリの NPC', createNpc: '画像エージェントで作る', createTitle: 'NPC を作る',
  libraryEmpty: 'NPC ライブラリは空です。画像エージェントで作るか、NPC ツールでライブラリを読み込んでください。',
  name: '名前', lines: 'セリフ', linesHint: '1 行に 1 つ、最大 8 行。', preview: name => `${name} のプレビュー`,
  params: { hp: 'HP', speed: '速さ（m/秒）', startCoins: '最初の銭', attackDamage: '攻撃力', damage: 'ダメージ', followDistance: '追従距離（m）',
    joinRadius: '加入範囲（m）', aggroRadius: '索敵範囲（m）', dropCoins: '落とす銭', interactRadius: '会話範囲（m）' },
  items: '商品', itemName: '品物', itemPrice: '値段', itemHeal: '回復', addItem: '商品を追加', removeItem: '削除',
  libraryError: 'NPC ライブラリを読めませんでした',
}

export const wuxiaCopy: Readonly<Record<'zh' | 'en' | 'ja', WuxiaCopy>> = { en, zh, ja }
