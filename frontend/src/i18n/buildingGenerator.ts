import type { Lang } from './locales'

/** UI copy for the Building generator (component-local dictionary). */
type Copy = Record<string, string>

const en: Copy = {
  title: 'Building generator', home: 'Home', showcase: 'Official showcase ↗',
  intro: 'Build single buildings or whole towns from original local geometry: six styles, Chinese wuxia classes with upturned eaves, street layouts, landmarks and walls. The publisher’s Godot plugin and preset library are licensed separately.',
  preview: 'Building preview', iso: 'Isometric', front: 'Front', top: 'Top', timeOfDay: 'Time of day', day: 'Day', night: 'Night', curvedEaves: 'Curved eaves',
  ambient: 'Ambient brightness',
  style: 'Style', buildingClass: 'Building type', undo: 'Undo', redo: 'Redo',
  presets: 'Preset library', searchPresets: 'Search presets (name, roof, floors, balcony…)', allStyles: 'All styles', allCategories: 'All categories',
  favouritesOnly: 'Favourites only', favourite: 'Add to favourites', unfavourite: 'Remove from favourites', applyPreset: 'Use preset',
  noPresets: 'No presets match.', previous: 'Previous', next: 'Next', presetCount: '{n} presets',
  parameters: 'Parameters', searchParams: 'Search parameters', noParams: 'No parameters match.',
  body: 'Body', roof: 'Roof', openings: 'Openings', decor: 'Decoration', colors: 'Colours', town: 'Town', lighting: 'Lighting',
  placement: 'Placement', pickBuilding: 'Building', noSelection: 'Click a building in the top or isometric view, or choose it here.',
  posX: 'X (m)', posZ: 'Z (m)', rotation: 'Rotation (°)', elevation: 'Height offset (m)', buildingFloors: 'Floors', buildingType: 'Type',
  rotateLeft: 'Rotate −90°', rotateRight: 'Rotate +90°', faceStreet: 'Face nearest street', resetBuilding: 'Reset building',
  snap: 'Grid snap', snapOff: 'Off', placementHint: 'Drag to move. R rotates by 90° (Shift+R by 15°). Ctrl+Z / Ctrl+Y undo and redo.',
  overrides: '{n} edited buildings',
  uploadTexture: 'Upload wall texture', generateTexture: 'Generate wall texture', removeTexture: 'Remove texture',
  exportScene: 'Export Godot scene', saveLayout: 'Save layout JSON', loadLayout: 'Load layout JSON',
  badImage: 'Choose a readable image under 16 MB.', badLayout: 'Choose a valid building layout or recipe (.json).', packFail: 'Could not package this scene.',
  unzip: 'Unzip both files together in your Godot project.',
  editableBuildings: 'Editable buildings (Godot add-on)', addonOnly: 'Download building add-on only',
  editableHint: 'Each building becomes a FrameRoninBuilding node: change its class, size, floors, roof or colours in the Godot Inspector and it rebuilds. The ZIP holds settlement.tscn and addons/frameronin_building; unzip both into the project root and enable the plugin for the Inspector buttons.',
  godotHint: 'Place the .tscn in a Godot 4 project and drag it into a 3D level. Buildings are StaticBody3D nodes with editable meshes, materials and collision; streets, landmark and walls are included. The TownLights node switches lamps and window glow: they follow the day/night cycle of a FrameRonin world, and a town on its own starts at the time of day chosen above. Curved eaves are ArrayMesh surfaces (Godot 4.2 or later); switch them off for primitive eaves.',
  stats: '{b} buildings · {p} props · {s} streets',
  storageFail: 'This browser could not save favourites.', presetStyle: 'Preset style', presetLook: 'Preset look', allLooks: 'All looks',
  notInTown: 'This type is not placed in towns. Choose the Single building layout to build one; the Enclosure setting adds walls, gate towers and (with a moat) bridges to a town.',
  editScope: 'Parameters apply to', scopeTown: 'Whole town', scopeBuilding: 'Selected building ({id})',
  buildingParamsHint: 'Changes apply to {id} only and are saved in the layout JSON. Choose “Class default” as the roof to undo a roof change.',
  ownParams: '{n} own parameters', resetParams: 'Reset parameters',
}

const zh: Copy = {
  title: '建筑生成器', home: '首页', showcase: '官方展示 ↗',
  intro: '使用本地原创几何生成单栋建筑或整座小镇：六大风格、带翘角飞檐的武侠中式建筑、街道布局、中心地标与城墙。官方 Godot 插件及预设库另行授权。',
  preview: '建筑预览', iso: '等距', front: '正面', top: '俯视', timeOfDay: '时段', day: '白天', night: '夜晚', curvedEaves: '曲面飞檐',
  ambient: '环境亮度',
  style: '风格', buildingClass: '建筑类型', undo: '撤销', redo: '重做',
  presets: '预设库', searchPresets: '搜索预设（名称、屋顶、层数、阳台…）', allStyles: '全部风格', allCategories: '全部分类',
  favouritesOnly: '只看收藏', favourite: '加入收藏', unfavourite: '取消收藏', applyPreset: '使用预设',
  noPresets: '没有匹配的预设。', previous: '上一页', next: '下一页', presetCount: '{n} 套预设',
  parameters: '参数', searchParams: '搜索参数', noParams: '没有匹配的参数。',
  body: '主体', roof: '屋顶', openings: '门窗', decor: '装饰', colors: '配色', town: '小镇', lighting: '灯光',
  placement: '放置', pickBuilding: '建筑', noSelection: '在俯视或等距视图中点击建筑，或在此选择。',
  posX: 'X（米）', posZ: 'Z（米）', rotation: '旋转（°）', elevation: '高度偏移（米）', buildingFloors: '层数', buildingType: '类型',
  rotateLeft: '旋转 −90°', rotateRight: '旋转 +90°', faceStreet: '朝向最近街道', resetBuilding: '重置建筑',
  snap: '网格吸附', snapOff: '关闭', placementHint: '拖动移动。R 旋转 90°（Shift+R 旋转 15°）。Ctrl+Z / Ctrl+Y 撤销与重做。',
  overrides: '已编辑 {n} 栋建筑',
  uploadTexture: '上传墙面贴图', generateTexture: '生成墙面贴图', removeTexture: '移除贴图',
  exportScene: '导出 Godot 场景', saveLayout: '保存布局 JSON', loadLayout: '读取布局 JSON',
  badImage: '请选择 16 MB 以内的有效图片。', badLayout: '请选择有效的建筑布局或参数 JSON。', packFail: '场景打包失败。',
  unzip: '请将压缩包中的两个文件一同解压至 Godot 项目。',
  editableBuildings: '可编辑建筑（Godot 插件）', addonOnly: '仅下载建筑插件',
  editableHint: '每栋建筑会成为 FrameRoninBuilding 节点：在 Godot 检查器中修改类型、尺寸、层数、屋顶或颜色后会自动重建。压缩包内含 settlement.tscn 与 addons/frameronin_building，请一同解压到工程根目录，并启用插件以使用检查器按钮。',
  godotHint: '将 .tscn 放入 Godot 4 工程并拖入 3D 关卡。每栋建筑为 StaticBody3D，含可编辑网格、材质与碰撞；街道、地标与城墙一并导出。TownLights 节点负责开关灯笼与窗光：放进 FrameRonin 世界时随昼夜循环切换，单独使用时按上方所选时段开始。曲面飞檐为 ArrayMesh 曲面（需 Godot 4.2 及以上），关闭后改用基础形体。',
  stats: '{b} 栋建筑 · {p} 个设施 · {s} 条街道',
  storageFail: '浏览器无法保存收藏。', presetStyle: '预设风格', presetLook: '预设氛围', allLooks: '全部氛围',
  notInTown: '此类型不会沿街放入小镇。请选择“单栋建筑”布局单独生成；“围挡”设置可为小镇加上城墙、城门楼，选择护城河时还会在城门前架桥。',
  editScope: '参数作用于', scopeTown: '整座小镇', scopeBuilding: '选中建筑（{id}）',
  buildingParamsHint: '修改只作用于 {id}，并保存在布局 JSON 中。屋顶选择“自动”即可撤销屋顶修改。',
  ownParams: '{n} 项单独参数', resetParams: '重置参数',
}

const ja: Copy = {
  title: '建物ジェネレーター', home: 'ホーム', showcase: '公式紹介 ↗',
  intro: '独自のローカル形状で建物単体や町全体を生成します。6 つのスタイル、反り屋根の武侠中華建築、街路レイアウト、中心のランドマークと城壁に対応します。公式 Godot プラグインとプリセット集には別途ライセンスが必要です。',
  preview: '建物プレビュー', iso: '等角', front: '正面', top: '上面', timeOfDay: '時間帯', day: '昼', night: '夜', curvedEaves: '曲線の反り軒',
  ambient: '環境の明るさ',
  style: 'スタイル', buildingClass: '建物の種類', undo: '元に戻す', redo: 'やり直す',
  presets: 'プリセット集', searchPresets: 'プリセットを検索（名前・屋根・階数・バルコニー…）', allStyles: 'すべてのスタイル', allCategories: 'すべての分類',
  favouritesOnly: 'お気に入りのみ', favourite: 'お気に入りに追加', unfavourite: 'お気に入りから外す', applyPreset: 'プリセットを使う',
  noPresets: '一致するプリセットはありません。', previous: '前へ', next: '次へ', presetCount: '{n} 件のプリセット',
  parameters: 'パラメーター', searchParams: 'パラメーターを検索', noParams: '一致するパラメーターはありません。',
  body: '本体', roof: '屋根', openings: '開口部', decor: '装飾', colors: '配色', town: '町', lighting: '照明',
  placement: '配置', pickBuilding: '建物', noSelection: '上面または等角ビューで建物をクリックするか、ここで選びます。',
  posX: 'X（m）', posZ: 'Z（m）', rotation: '回転（°）', elevation: '高さオフセット（m）', buildingFloors: '階数', buildingType: '種類',
  rotateLeft: '−90° 回転', rotateRight: '+90° 回転', faceStreet: '最寄りの通りに向ける', resetBuilding: '建物をリセット',
  snap: 'グリッド吸着', snapOff: 'オフ', placementHint: 'ドラッグで移動。R で 90° 回転（Shift+R で 15°）。Ctrl+Z / Ctrl+Y で元に戻す・やり直す。',
  overrides: '{n} 棟を編集済み',
  uploadTexture: '壁の画像を開く', generateTexture: '壁の画像を生成', removeTexture: '画像を外す',
  exportScene: 'Godot シーンを書き出す', saveLayout: 'レイアウト JSON を保存', loadLayout: 'レイアウト JSON を開く',
  badImage: '16 MB 以下の画像を選択してください。', badLayout: '有効な建物レイアウトまたは設定 JSON を選択してください。', packFail: 'シーンを書き出せませんでした。',
  unzip: 'ZIP の両ファイルを Godot プロジェクトの同じフォルダーに展開します。',
  editableBuildings: '編集できる建物（Godot アドオン）', addonOnly: '建物アドオンだけをダウンロード',
  editableHint: '各建物は FrameRoninBuilding ノードになり、Godot のインスペクターで種類・サイズ・階数・屋根・色を変えると再生成されます。ZIP の settlement.tscn と addons/frameronin_building をプロジェクトのルートに展開し、インスペクターのボタンを使うにはプラグインを有効にしてください。',
  godotHint: '.tscn を Godot 4 プロジェクトに入れ、3D レベルに配置します。各建物は編集可能なメッシュ・マテリアル・衝突形状を持つ StaticBody3D で、通り・ランドマーク・城壁も含まれます。TownLights ノードが灯りと窓明かりを切り替えます。FrameRonin のワールドでは昼夜サイクルに従い、単体では上で選んだ時間帯から始まります。曲線の反り軒は ArrayMesh（Godot 4.2 以降）で、オフにすると基本形状になります。',
  stats: '建物 {b} 棟 · 施設 {p} · 通り {s} 本',
  storageFail: 'お気に入りを保存できませんでした。', presetStyle: 'プリセットのスタイル', presetLook: 'プリセットの雰囲気', allLooks: 'すべての雰囲気',
  notInTown: 'この種類は町の通り沿いには配置されません。「建物単体」レイアウトで個別に作成してください。「囲い」設定で町に城壁と城門楼、堀を選ぶと門前の橋も追加できます。',
  editScope: 'パラメーターの対象', scopeTown: '町全体', scopeBuilding: '選択中の建物（{id}）',
  buildingParamsHint: '変更は {id} だけに適用され、レイアウト JSON に保存されます。屋根を「自動」に戻すと屋根の変更を取り消せます。',
  ownParams: '個別パラメーター {n} 件', resetParams: 'パラメーターをリセット',
}

export const buildingCopy: Record<Lang, Copy> = { en, zh, ja }

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

type Labels = Record<string, [string, string, string]>

/** Parameter labels [en, zh, ja]; search also matches the key. */
export const paramLabels: Labels = {
  width: ['Width (m)', '面宽（米）', '間口（m）'], depth: ['Depth (m)', '进深（米）', '奥行（m）'], floors: ['Floors / tiers', '层数 / 塔层', '階数・層'],
  floorHeight: ['Storey height (m)', '层高（米）', '階高（m）'], plinth: ['Plinth height (m)', '台基高度（米）', '基壇の高さ（m）'],
  roof: ['Roof type', '屋顶形式', '屋根形式'], roofPitch: ['Roof pitch', '屋面坡度', '屋根勾配'], overhang: ['Eave overhang (m)', '出檐（米）', '軒の出（m）'],
  eaveCurve: ['Eave upturn', '翘角起翘', '軒反り'], doubleEave: ['Double eaves', '重檐', '重檐'],
  windows: ['Windows per facade', '每面窗数', '面ごとの窓数'], windowSize: ['Window size', '窗户大小', '窓の大きさ'], door: ['Door style', '门样式', '扉の形'],
  balcony: ['Balcony', '阳台 / 平座', 'バルコニー'], columns: ['Columns and brackets', '檐柱与斗拱', '柱と斗栱'], sign: ['Signboard', '招牌 / 匾额', '看板・扁額'],
  chimney: ['Chimney', '烟囱', '煙突'], lanterns: ['Lanterns / lamps', '灯笼 / 灯', '提灯・灯り'],
  wall: ['Wall colour', '墙体颜色', '壁の色'], tile: ['Roof colour', '屋瓦颜色', '屋根の色'], trim: ['Column / trim colour', '柱与木构颜色', '柱・木部の色'], accent: ['Accent colour', '彩画 / 点缀颜色', 'アクセント色'],
  layout: ['Town layout', '小镇布局', '町の配置'], count: ['Buildings', '建筑数量', '建物数'], seed: ['Seed', '种子', 'シード'],
  mixClasses: ['Mix building types', '混合建筑类型', '建物の種類を混ぜる'], streetWidth: ['Street width (m)', '街道宽度（米）', '通りの幅（m）'],
  center: ['Town centre', '中心地标', '町の中心'], enclosure: ['Enclosure', '围挡', '囲い'], night: ['Night (emissive windows, lamps)', '夜景（窗灯发光）', '夜景（窓と灯りが発光）'],
}

export const optionLabels: Labels = {
  single: ['Single building', '单栋建筑', '建物単体'], lane: ['Main street', '沿路长镇', '街道沿い'], grid: ['Street grid', '横纵街网', '格子状の街路'],
  cluster: ['Staggered village', '错落聚落', '散村'], curve: ['Winding lane', '自然曲径', '曲がり道'],
  plain: ['Plain', '单扇门', '片開き'], double: ['Double doors', '双扇门', '両開き'], arched: ['Arched', '拱门', 'アーチ'], open: ['Open shopfront', '敞开铺面', '開放店先'], garage: ['Garage', '车库门', 'ガレージ'],
  none: ['None', '无', 'なし'], well: ['Well', '水井', '井戸'], fountain: ['Fountain', '喷泉', '噴水'], plaza: ['Plaza with lamps', '灯柱广场', '灯りの広場'],
  stage: ['Opera stage', '戏台', '芝居舞台'], market: ['Market stalls', '集市摊位', '露店'], tree: ['Old tree', '古树', '古木'], pagoda: ['Pagoda', '宝塔', '宝塔'],
  shrine: ['Shrine', '土地庙', '祠'], noticeBoard: ['Notice board', '告示牌', '高札'], statue: ['Statue', '雕像', '像'], bellTower: ['Bell pavilion', '钟亭', '鐘楼'], pond: ['Lotus pond', '荷花池', '蓮池'],
  fence: ['Fence', '篱笆', '柵'], palisade: ['Palisade', '木栅寨墙', '木柵'], wall: ['City wall with gates', '城墙与城门', '城壁と城門'],
  moat: ['City wall, moat and gate bridges', '城墙、护城河与城门桥', '城壁・堀・門前の橋'],
}

export function label(table: Labels, key: string, lang: Lang): string {
  const entry = table[key]
  if (!entry) return key
  return lang === 'en' ? entry[0] : lang === 'zh' ? entry[1] : entry[2]
}
