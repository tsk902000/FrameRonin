// UI strings for the Terrain Editor paint, region and export panels (zh / en / ja).
import type { Lang } from '../i18n/locales'
import type { PaintBrush } from '../lib/terrainPaint'
import type { PlantBrushKind } from '../lib/terrainPlants'
import type { WorldWeather } from '../lib/worldTypes'

export interface TerrainCopy {
  sculpt: string; paint: string; regionTool: string; brushes: Record<PaintBrush, string>
  slot: string; tintColor: string; erase: string; redo: string
  slotsTitle: string; slotsHint: string; startPaint: string; autoAssign: string; addSlot: string; removeSlot: string
  slotNames: readonly string[]; newSlot: (n: number) => string
  slotName: (n: number) => string; slotColor: (n: number) => string; slotTile: (n: number) => string; slotTexture: (n: number) => string
  tiling: string; slotGroup: (n: number) => string; slotFile: (n: number) => string; loadTexture: string; noiseTexture: string; generateTexture: string; removeTexture: string
  tileable: string; texturePrompt: (name: string) => string; textureError: string; agentFor: (name: string) => string
  /** Shown when more slots have textures than the Godot splat material can sample. */
  textureLimit: (budget: number) => string
  /** Slots 17-32: their list heading, what using them changes, and the slot count. */
  extendedSlots: string; wideSlotsHint: string; slotCount: (n: number, max: number) => string
  regionsTitle: string; regionsHint: string; noRegions: string; regionName: (n: number) => string; deleteRegion: (n: number) => string
  defaultRegion: (n: number) => string
  exportGodot: string; heightmapSize: string; editorGrid: string; largeHeightmap: (mb: number) => string
  exported: (s: { slots: number; textures: number; regions: number; holes: number }) => string
  paletteLocked: string
  vegetation: string; plantTool: string; plantKind: string; plantKinds: Record<PlantBrushKind, string>; plantDensity: string
  plantCount: (n: number) => string; plantsExported: (n: number) => string
  weather: string; weathers: Record<WorldWeather, string>; waterLevel: string; noWater: string
  applyToWorld: string; applyToWuxia: string; applyHint: string
  /** Apply refused: the target cannot keep this terrain width (metres it accepts). */
  spanOutOfRange: (min: number, max: number) => string
  /** Godot editor add-on: include it in the export, or download it alone. */
  includeAddon: string; addonHint: string; addonOnly: string
}

const en: TerrainCopy = {
  sculpt: 'Sculpt', paint: 'Paint', regionTool: 'Region (drag a rectangle)',
  brushes: { material: 'Paint material', tint: 'Colour tint', wetness: 'Wetness', hole: 'Hole / cave' },
  slot: 'Material slot', tintColor: 'Tint colour', erase: 'Erase', redo: 'Redo',
  slotsTitle: 'Material slots',
  slotsHint: 'Painting starts the material layers: lowland, upland and summit by height, rock on steep slopes. Slots without a texture use their colour in Godot.',
  startPaint: 'Start material layers', autoAssign: 'Auto-assign by height and slope', addSlot: 'Add slot', removeSlot: 'Remove last slot',
  slotNames: ['Lowland', 'Upland', 'Summit', 'Rock', 'Sand', 'Soil', 'Snow', 'Path'], newSlot: n => `Material ${n}`,
  slotName: n => `Slot ${n} name`, slotColor: n => `Slot ${n} colour`, slotTile: n => `Slot ${n} tiling (m)`, slotTexture: n => `Slot ${n} texture`,
  tiling: 'Tiling (m)', slotGroup: n => `Slot ${n}`, slotFile: n => `Slot ${n} texture file`, loadTexture: 'Load texture', noiseTexture: 'Noise texture',
  generateTexture: 'Generate with local agent', removeTexture: 'Remove texture',
  tileable: 'Blend edges so imported textures tile',
  texturePrompt: name => `Seamless tileable ${name} ground texture for a game terrain, seen from directly above, soft even light, no shadows, no objects, no text, square.`,
  textureError: 'Use a PNG, JPEG or WebP image of at least 8 × 8 pixels and at most 20 MB.', agentFor: name => `Texture for ${name}`,
  textureLimit: n => `Godot's Compatibility renderer (web and mobile) has room for ${n} slot texture(s) as separate samplers beside the control, tint and wetness maps. With more, the export packs every slot texture into one texture array, so all slots keep their textures.`,
  extendedSlots: 'Slots 17–32',
  wideSlotsHint: 'With more than 16 slots the project saves as format 5, which earlier FrameRonin versions cannot open, and the Godot export packs the control maps into one texture array (control_array.png) so the material still fits the sampler limit.',
  slotCount: (n, max) => `${n} / ${max} slots`,
  regionsTitle: 'Regions', regionsHint: 'Choose the Region brush and drag a rectangle on the map. Regions export as named Area3D boxes.',
  noRegions: 'No regions yet.', regionName: n => `Region ${n} name`, deleteRegion: n => `Delete region ${n}`, defaultRegion: n => `Region ${n}`,
  exportGodot: 'Export Godot 4 terrain', heightmapSize: '16-bit heightmap size', editorGrid: 'Editor grid',
  largeHeightmap: mb => `4096 × 4096 adds about ${mb} MB of R16 and 16-bit PNG data. The browser needs several hundred MB of free memory while it writes the ZIP; close other heavy tabs first.`,
  exported: s => `Exported ${s.slots} material slots, ${s.textures} texture(s), ${s.regions} region(s) and ${s.holes} hole sample(s).`,
  paletteLocked: 'The palette only colours terrains without material layers.',
  vegetation: 'Vegetation', plantTool: 'Plants and props', plantKind: 'Plant kind',
  plantKinds: { mixed: 'Woodland mix', conifer: 'Conifer', broadleaf: 'Broadleaf tree', shrub: 'Shrub', rock: 'Rock', flower: 'Flowers' },
  plantDensity: 'Plants per 100 m²', plantCount: n => `${n} plant(s) painted`, plantsExported: n => ` ${n} painted plant(s) export as MultiMesh.`,
  weather: 'Starting weather', weathers: { clear: 'Clear', rain: 'Rain', snow: 'Snow' }, waterLevel: 'Water level (% of height)', noWater: '0 = no water',
  applyToWorld: 'Apply to World Generator', applyToWuxia: 'Apply to Wuxia Dream',
  applyHint: 'Applying regenerates rivers, lakes, hotspots and roads on these heights, keeps the town sites where they are (unless a pad is no longer buildable), the paint, the plants and this width.',
  spanOutOfRange: (min, max) => `This world cannot keep a width of this size. Set the width (m) to between ${min} and ${max}, then apply again.`,
  includeAddon: 'Include Godot editor add-on (sculpt and paint in Godot)',
  addonHint: 'The terrain becomes a FrameRoninTerrain node: select it in the Godot editor to raise, lower, smooth, flatten and paint materials in the 3D viewport. Saving writes back to terrain.project.json, which this editor can load again.',
  addonOnly: 'Download terrain add-on only',
}

const zh: TerrainCopy = {
  sculpt: '雕刻', paint: '绘制', regionTool: '区域（拖出矩形）',
  brushes: { material: '绘制材质', tint: '颜色调色', wetness: '湿度', hole: '洞穴 / 挖洞' },
  slot: '材质槽', tintColor: '调色颜色', erase: '擦除', redo: '重做',
  slotsTitle: '材质槽',
  slotsHint: '开始绘制时会建立材质层：按高度分为低地、高地和山顶，陡坡为岩石。没有贴图的槽在 Godot 中使用其颜色。',
  startPaint: '建立材质层', autoAssign: '按高度和坡度自动分配', addSlot: '添加材质槽', removeSlot: '删除最后一个槽',
  slotNames: ['低地', '高地', '山顶', '岩石', '沙地', '泥土', '雪地', '道路'], newSlot: n => `材质 ${n}`,
  slotName: n => `材质槽 ${n} 名称`, slotColor: n => `材质槽 ${n} 颜色`, slotTile: n => `材质槽 ${n} 平铺（米）`, slotTexture: n => `材质槽 ${n} 贴图`,
  tiling: '平铺（米）', slotGroup: n => `材质槽 ${n}`, slotFile: n => `材质槽 ${n} 贴图文件`, loadTexture: '载入贴图', noiseTexture: '噪声贴图',
  generateTexture: '用本机代理生成', removeTexture: '移除贴图',
  tileable: '融合边缘，使导入的贴图可无缝平铺',
  texturePrompt: name => `游戏地形用的无缝平铺${name}地面贴图，正上方俯视，柔和均匀光照，无阴影，无物体，无文字，正方形。`,
  textureError: '请使用至少 8 × 8 像素、不超过 20 MB 的 PNG、JPEG 或 WebP 图像。', agentFor: name => `${name} 的贴图`,
  textureLimit: n => `Godot 兼容渲染器（网页和移动端）在控制图、调色图和湿度图之外只能为 ${n} 张材质槽贴图各分配一个采样器。超出时，导出会把所有材质槽贴图打包进一个纹理数组，每个槽都保留贴图。`,
  extendedSlots: '材质槽 17–32',
  wideSlotsHint: '超过 16 个材质槽时，工程以格式 5 保存（旧版 FrameRonin 无法打开），Godot 导出会把控制图打包进一个纹理数组（control_array.png），使材质仍在采样器限制之内。',
  slotCount: (n, max) => `${n} / ${max} 个材质槽`,
  regionsTitle: '区域', regionsHint: '选择“区域”笔刷，在地图上拖出矩形。区域会导出为带名称的 Area3D 盒子。',
  noRegions: '还没有区域。', regionName: n => `区域 ${n} 名称`, deleteRegion: n => `删除区域 ${n}`, defaultRegion: n => `区域 ${n}`,
  exportGodot: '导出 Godot 4 地形', heightmapSize: '16 位高度图尺寸', editorGrid: '编辑器网格',
  largeHeightmap: mb => `4096 × 4096 会增加约 ${mb} MB 的 R16 和 16 位 PNG 数据。写入 ZIP 时浏览器需要数百 MB 空闲内存，请先关闭其他占用内存的标签页。`,
  exported: s => `已导出 ${s.slots} 个材质槽、${s.textures} 张贴图、${s.regions} 个区域和 ${s.holes} 个洞穴采样点。`,
  paletteLocked: '配色只用于没有材质层的地形。',
  vegetation: '植被', plantTool: '植物与道具', plantKind: '植物种类',
  plantKinds: { mixed: '林地混合', conifer: '针叶树', broadleaf: '阔叶树', shrub: '灌木', rock: '岩石', flower: '花丛' },
  plantDensity: '每 100 平方米株数', plantCount: n => `已绘制 ${n} 株植物`, plantsExported: n => `${n} 株绘制的植物以 MultiMesh 导出。`,
  weather: '初始天气', weathers: { clear: '晴', rain: '雨', snow: '雪' }, waterLevel: '水位（高度百分比）', noWater: '0 = 无水面',
  applyToWorld: '应用到世界生成器', applyToWuxia: '应用到圆梦武侠',
  applyHint: '应用后会在这些高度上重新生成河流、湖泊、热点和道路，城镇选址保持原位（平台无法建造时除外），并保留绘制的材质、植物和当前宽度。',
  spanOutOfRange: (min, max) => `该世界无法保留这个宽度。请把宽度（米）设为 ${min} 到 ${max} 之间，再应用。`,
  includeAddon: '包含 Godot 编辑器插件（在 Godot 中雕刻与绘制）',
  addonHint: '地形会成为 FrameRoninTerrain 节点：在 Godot 编辑器中选中后，可在 3D 视口抬高、降低、平滑、整平并绘制材质。保存时写回 terrain.project.json，本编辑器可再次载入。',
  addonOnly: '仅下载地形插件',
}

const ja: TerrainCopy = {
  sculpt: 'スカルプト', paint: 'ペイント', regionTool: 'リージョン（矩形をドラッグ）',
  brushes: { material: 'マテリアルを塗る', tint: 'カラー調整', wetness: '湿り気', hole: '穴 / 洞窟' },
  slot: 'マテリアルスロット', tintColor: '調整色', erase: '消去', redo: 'やり直す',
  slotsTitle: 'マテリアルスロット',
  slotsHint: '塗り始めるとマテリアルレイヤーを作成します。高さで低地・高地・山頂、急斜面は岩になります。テクスチャのないスロットは Godot でその色を使います。',
  startPaint: 'マテリアルレイヤーを作成', autoAssign: '高さと傾斜で自動割り当て', addSlot: 'スロットを追加', removeSlot: '最後のスロットを削除',
  slotNames: ['低地', '高地', '山頂', '岩', '砂', '土', '雪', '道'], newSlot: n => `マテリアル ${n}`,
  slotName: n => `スロット ${n} の名前`, slotColor: n => `スロット ${n} の色`, slotTile: n => `スロット ${n} のタイル幅（m）`, slotTexture: n => `スロット ${n} のテクスチャ`,
  tiling: 'タイル幅（m）', slotGroup: n => `スロット ${n}`, slotFile: n => `スロット ${n} のテクスチャファイル`, loadTexture: 'テクスチャを読み込む', noiseTexture: 'ノイズテクスチャ',
  generateTexture: 'ローカルエージェントで生成', removeTexture: 'テクスチャを外す',
  tileable: '読み込んだテクスチャの端をなじませてタイル化',
  texturePrompt: name => `ゲーム地形用のシームレスにタイルできる${name}の地面テクスチャ。真上から見下ろし、柔らかく均一な光、影なし、物体なし、文字なし、正方形。`,
  textureError: '8 × 8 ピクセル以上、20 MB 以下の PNG・JPEG・WebP 画像を使ってください。', agentFor: name => `${name} のテクスチャ`,
  textureLimit: n => `Godot の Compatibility レンダラー（Web・モバイル）では、コントロール・調整色・湿り気マップのほかに個別のスロットテクスチャを ${n} 枚まで使えます。それを超えると、すべてのスロットテクスチャを 1 つのテクスチャ配列にまとめて出力し、どのスロットもテクスチャを保ちます。`,
  extendedSlots: 'スロット 17–32',
  wideSlotsHint: '16 を超えるスロットがあるとプロジェクトはフォーマット 5 で保存され、以前の FrameRonin では開けません。Godot 出力ではコントロールマップを 1 つのテクスチャ配列（control_array.png）にまとめ、サンプラー数の上限に収めます。',
  slotCount: (n, max) => `${n} / ${max} スロット`,
  regionsTitle: 'リージョン', regionsHint: 'リージョンブラシを選び、マップ上で矩形をドラッグします。リージョンは名前付きの Area3D ボックスとして出力されます。',
  noRegions: 'リージョンはまだありません。', regionName: n => `リージョン ${n} の名前`, deleteRegion: n => `リージョン ${n} を削除`, defaultRegion: n => `リージョン ${n}`,
  exportGodot: 'Godot 4 地形を出力', heightmapSize: '16 ビット高さマップのサイズ', editorGrid: 'エディターのグリッド',
  largeHeightmap: mb => `4096 × 4096 では R16 と 16 ビット PNG が約 ${mb} MB 増えます。ZIP の書き出し中はブラウザに数百 MB の空きメモリが必要です。重いタブは先に閉じてください。`,
  exported: s => `${s.slots} 個のマテリアルスロット、${s.textures} 枚のテクスチャ、${s.regions} 個のリージョン、${s.holes} 個の穴サンプルを出力しました。`,
  paletteLocked: 'カラーはマテリアルレイヤーのない地形にだけ使われます。',
  vegetation: '植生', plantTool: '植物と小物', plantKind: '植物の種類',
  plantKinds: { mixed: '森林ミックス', conifer: '針葉樹', broadleaf: '広葉樹', shrub: '低木', rock: '岩', flower: '花' },
  plantDensity: '100 m² あたりの本数', plantCount: n => `${n} 本の植物を配置済み`, plantsExported: n => ` 配置した植物 ${n} 本を MultiMesh で出力します。`,
  weather: '開始時の天気', weathers: { clear: '晴れ', rain: '雨', snow: '雪' }, waterLevel: '水位（高さの %）', noWater: '0 = 水面なし',
  applyToWorld: 'ワールド生成に適用', applyToWuxia: '武侠の夢に適用',
  applyHint: '適用すると、この高さで川・湖・ホットスポット・道を作り直します。町の候補地は元の場所のまま（平地を作れない場合を除く）、塗ったマテリアル・植物・この幅も残します。',
  spanOutOfRange: (min, max) => `このワールドではこの幅を保てません。幅（m）を ${min}〜${max} にしてから、もう一度適用してください。`,
  includeAddon: 'Godot エディター用アドオンを含める（Godot で編集・ペイント）',
  addonHint: '地形は FrameRoninTerrain ノードになります。Godot エディターで選択すると、3D ビューポートで隆起・掘削・平滑化・平坦化とマテリアルのペイントができます。保存すると terrain.project.json に書き戻され、このエディターで再び読み込めます。',
  addonOnly: '地形アドオンだけをダウンロード',
}

export const terrainCopy: Readonly<Record<Lang, TerrainCopy>> = { en, zh, ja }
