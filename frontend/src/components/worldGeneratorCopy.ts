// UI strings for the World Generator (zh / en / ja).
import type { BiomeName, HotspotType, WorldClimate, WorldShape, WorldWeather } from '../lib/worldTypes'

export interface WorldSummary { sites: number; wanted: number; rivers: number; lakes: number; roadKm: string; plants: number; hotspots: number }
export interface RegionPlanCopy { count: number; cells: number; side: number; detail: boolean; megabytes: number }

interface WorldCopy {
  back: string; title: string; intro: string; overview: string; preview3d: string
  world: string; landform: string; waterRoads: string; towns: string; environment: string
  seed: string; surprise: string; shape: string; climate: string; samples: string; span: string; sea: string
  sites: string; density: string; ridges: string; terraces: string; erosion: string; rivers: string
  padRadius: string; padShape: string; circle: string; rect: string; padAspect: string
  weather: string; exportScale: string; heightmapSize: string; nativeGrid: string; largeHeightmap: (mb: number) => string
  /** Region-tiled terrain export: the select, its auto and off choices, the detail-grid switch and the plan summary. */
  regionTiles: string; regionAuto: string; regionOff: string; regionDetail: string; regionSingle: string
  regionPlan: (p: RegionPlanCopy) => string
  /** Shown (and the export refused) when a tiled export would need more memory than this device should give it. */
  regionMemory: (mb: number, limit: number) => string
  baseMap: string; relief: string; height: string; biomeMap: string; temperature: string; moisture: string
  water: string; roads: string; ecology: string; hotspots: string; pads: string; legend: string
  mapLabel: string; preview3dLabel: string; webgl: string
  summary: (s: WorldSummary) => string
  padHint: string; export: string; saveTerrain: string; editTerrain: string; saveRecipe: string; loadRecipe: string
  recipeError: string; generateError: string; publisher: string; hotspotList: string; score: string
  /** Shown while the world is generated on a terrain refined in the Terrain Editor. */
  refined: string; discardRefined: string
  /** A refined width outside the span range was kept through the export scale. */
  refinedScaled: (span: string, scale: string, exported: string) => string
  /** Pinned town sites that had to be chosen again on the refined terrain. */
  pinMoved: (sites: string) => string
  /** The FrameRonin Terrain add-on option of the Godot export. */
  includeAddon: string; addonHint: string
  /** Shown while the add-on is included: the editable terrain is one mesh, so the export is never region-tiled. */
  addonOneTerrain: string
  shapes: Record<WorldShape, string>; climates: Record<WorldClimate, string>; weathers: Record<WorldWeather, string>
  biomes: Record<BiomeName, string>; hotspotTypes: Record<HotspotType, string>
}

const en: WorldCopy = {
  back: 'Back', title: 'World Generator',
  intro: 'One seed builds landforms, rivers and lakes, climate regions, towns, roads, points of interest and vegetation, then exports a Godot 4 world.',
  overview: '2D overview', preview3d: '3D preview',
  world: 'World', landform: 'Landform', waterRoads: 'Water and roads', towns: 'Towns', environment: 'Environment and export',
  seed: 'Seed', surprise: 'Surprise me', shape: 'World shape', climate: 'Climate', samples: 'Height samples', span: 'World width (m)',
  sea: 'Sea level (%)', sites: 'Town sites', density: 'Density (%)', ridges: 'Ridged mountains (%)', terraces: 'Terraces and plateaus (%)',
  erosion: 'Erosion (%)', rivers: 'Rivers (%)', padRadius: 'Town pad half-size (m)', padShape: 'Town pad shape', circle: 'Circle',
  rect: 'Rectangle along the slope', padAspect: 'Rectangle depth ratio', weather: 'Weather', exportScale: 'Export scale',
  heightmapSize: '16-bit heightmap size', nativeGrid: 'Generator grid',
  largeHeightmap: mb => `4096 × 4096 adds about ${mb} MB of R16 and 16-bit PNG data. The browser needs several hundred MB of free memory while it writes the ZIP; close other heavy tabs first.`,
  regionTiles: 'Terrain regions', regionAuto: 'Auto (large worlds)', regionOff: 'Off (one terrain mesh)',
  regionDetail: 'Region meshes and collision use the 513/1025 detail grid of 2048/4096 heightmaps',
  regionSingle: 'The terrain exports as one mesh. Auto tiles worlds from 2048 m wide (width × export scale) and worlds with a 2048 or 4096 heightmap on the detail grid.',
  regionPlan: p => `The terrain exports as ${p.count} × ${p.count} regions of ${p.cells} × ${p.cells} cells on the ${p.side} × ${p.side} ${p.detail ? 'detail' : 'generator'} grid: LOD0 and LOD1 meshes with a collision chunk per region, an always-loaded far LOD2 mesh, and a loader scene that streams regions around the camera (about ${p.megabytes} MB of memory while exporting).`,
  regionMemory: (mb, limit) => `This tiled export needs about ${mb} MB, more than the ${limit} MB this device should give it. Switch off the detail grid or choose a smaller heightmap size.`,
  baseMap: 'Base map', relief: 'Relief', height: 'Heightmap', biomeMap: 'Biome regions', temperature: 'Temperature', moisture: 'Moisture',
  water: 'Water', roads: 'Roads', ecology: 'Vegetation', hotspots: 'Hotspots', pads: 'Town pads', legend: 'Legend',
  mapLabel: 'World overview', preview3dLabel: 'World 3D preview', webgl: 'WebGL is unavailable in this browser.',
  summary: s => `${s.sites} of ${s.wanted} town sites · ${s.rivers} rivers · ${s.lakes} lakes · ${s.roadKm} km of roads · ${s.hotspots} hotspots · ${s.plants} plants`,
  padHint: 'Each town pad is flat ground for a whole settlement. Its footprint, entrances and road bearings are exported with the site marker.',
  export: 'Export Godot 4 world', saveTerrain: 'Save Terrain Editor project', editTerrain: 'Edit this terrain',
  refined: 'This world uses the terrain refined in the Terrain Editor: the town sites stay where they were, rivers, hotspots and roads follow the new ground, its paint and plants are kept, and the landform settings are not used.',
  discardRefined: 'Discard refined terrain',
  refinedScaled: (span, scale, exported) => `The refined width is outside 64–1,024 m, so it is kept through the export scale: the world is generated ${span} m wide at export scale ×${scale}, and the Godot export is ${exported} m wide.`,
  pinMoved: sites => `${sites}: the pad is no longer buildable where it was pinned (water, cliff or map edge), so the site was chosen again.`,
  includeAddon: 'Include Godot editor add-on (sculpt and paint in Godot)',
  addonHint: 'The world terrain becomes a FrameRoninTerrain node: open world/world.tscn, select Terrain and sculpt or paint it in the Godot editor. Water, roads, sites, vegetation and navigation stay in the scene.',
  addonOneTerrain: 'With the Godot editor add-on the terrain is one editable mesh, so Terrain regions is off for this export (the world is not split into regions).',
  saveRecipe: 'Save world recipe', loadRecipe: 'Load world recipe', recipeError: 'This file is not a valid world recipe.',
  generateError: 'These settings cannot produce a world. Showing the last valid world.',
  publisher: 'Publisher’s terrain plugin and DLC', hotspotList: 'Hotspot list', score: 'score',
  shapes: { island: 'Island', mainland: 'Mainland', archipelago: 'Archipelago', peninsula: 'Peninsula' },
  climates: { temperate: 'Temperate', arid: 'Arid', cold: 'Cold', volcanic: 'Volcanic' },
  weathers: { clear: 'Clear', rain: 'Rain', snow: 'Snow' },
  biomes: { sea: 'Sea', coast: 'Coast', grassland: 'Grassland', forest: 'Forest', plateau: 'Plateau', desert: 'Desert', snowfield: 'Snowfield', volcano: 'Volcano' },
  hotspotTypes: { town: 'Town', pass: 'Mountain pass', ruins: 'Ruins', lake: 'Lake', lookout: 'Lookout', landmark: 'Landmark' },
}

const zh: WorldCopy = {
  back: '返回', title: '世界生成器',
  intro: '一颗种子生成地貌、河流与湖泊、气候区域、城镇、道路、探索热点和植被，并导出 Godot 4 世界。',
  overview: '2D 总览', preview3d: '3D 预览',
  world: '世界', landform: '地貌', waterRoads: '水系与道路', towns: '城镇', environment: '环境与导出',
  seed: '种子', surprise: '随机一个', shape: '整体形态', climate: '气候', samples: '高度采样', span: '世界宽度（米）',
  sea: '海平面（%）', sites: '城镇地点', density: '密度（%）', ridges: '山脊强度（%）', terraces: '台地与高原（%）',
  erosion: '侵蚀（%）', rivers: '河流（%）', padRadius: '城镇平台半宽（米）', padShape: '城镇平台形状', circle: '圆形',
  rect: '沿等高线的矩形', padAspect: '矩形进深比例', weather: '天气', exportScale: '导出比例',
  heightmapSize: '16 位高度图尺寸', nativeGrid: '生成网格',
  largeHeightmap: mb => `4096 × 4096 会增加约 ${mb} MB 的 R16 和 16 位 PNG 数据。写入 ZIP 时浏览器需要数百 MB 空闲内存，请先关闭其他占用内存的标签页。`,
  regionTiles: '地形分区', regionAuto: '自动（大型世界）', regionOff: '关闭（单个地形网格）',
  regionDetail: '分区网格与碰撞使用 2048/4096 高度图的 513/1025 细节网格',
  regionSingle: '地形导出为单个网格。自动模式会对宽度达 2048 米（宽度 × 导出比例）的世界，以及使用 2048 或 4096 高度图且开启细节网格的世界分区。',
  regionPlan: p => `地形导出为 ${p.count} × ${p.count} 个分区，每区 ${p.cells} × ${p.cells} 格，基于 ${p.side} × ${p.side} ${p.detail ? '细节' : '生成'}网格：每区含 LOD0、LOD1 网格与一块碰撞，另有常驻的远景 LOD2 网格和按相机位置流式加载分区的加载场景（导出时约需 ${p.megabytes} MB 内存）。`,
  regionMemory: (mb, limit) => `此分区导出约需 ${mb} MB 内存，超过此设备可用的 ${limit} MB。请关闭细节网格或选择更小的高度图尺寸。`,
  baseMap: '底图', relief: '地形晕渲', height: '高度图', biomeMap: '生态区域', temperature: '温度', moisture: '湿度',
  water: '水系', roads: '道路', ecology: '植被', hotspots: '热点', pads: '城镇平台', legend: '图例',
  mapLabel: '世界总览', preview3dLabel: '世界 3D 预览', webgl: '此浏览器无法使用 WebGL。',
  summary: s => `城镇 ${s.sites}/${s.wanted} · 河流 ${s.rivers} 条 · 湖泊 ${s.lakes} 个 · 道路 ${s.roadKm} 公里 · 热点 ${s.hotspots} 个 · 植被 ${s.plants} 株`,
  padHint: '每个城镇平台都是可容纳整座聚落的平地；其范围、入口与道路朝向会随地点标记一起导出。',
  export: '导出 Godot 4 世界', saveTerrain: '保存地形编辑器工程', editTerrain: '编辑此地形',
  refined: '此世界使用在地形编辑器中精修的地形：城镇选址保持原位，河流、热点和道路随新地面重新生成，绘制的材质与植物会保留，地貌参数不再使用。',
  discardRefined: '放弃精修地形',
  refinedScaled: (span, scale, exported) => `精修后的宽度超出 64–1024 米，因此通过导出缩放保留：世界按 ${span} 米宽生成，导出缩放为 ×${scale}，Godot 导出宽 ${exported} 米。`,
  pinMoved: sites => `${sites}：原选址已无法建造（水面、陡坡或地图边缘），已重新选择。`,
  includeAddon: '附带 Godot 编辑器插件（在 Godot 中雕刻与绘制）',
  addonHint: '世界地形会变成 FrameRoninTerrain 节点：打开 world/world.tscn，选中 Terrain，即可在 Godot 编辑器里雕刻坡面、绘制地表。水体、道路、站点、植被与导航仍保留在场景中。',
  addonOneTerrain: '附带 Godot 编辑器插件时，地形是一个可编辑的整体网格，因此本次导出关闭“地形分区”（世界不会切分为分区）。',
  saveRecipe: '保存世界参数', loadRecipe: '载入世界参数', recipeError: '此文件不是有效的世界参数。',
  generateError: '当前参数无法生成世界，正在显示上一个有效结果。',
  publisher: '原版地形插件与 DLC', hotspotList: '热点列表', score: '评分',
  shapes: { island: '岛屿', mainland: '大陆', archipelago: '群岛', peninsula: '半岛' },
  climates: { temperate: '温带', arid: '干旱', cold: '寒冷', volcanic: '火山' },
  weathers: { clear: '晴', rain: '雨', snow: '雪' },
  biomes: { sea: '海洋', coast: '海岸', grassland: '草原', forest: '森林', plateau: '高原', desert: '沙漠', snowfield: '雪原', volcano: '火山' },
  hotspotTypes: { town: '城镇', pass: '山口', ruins: '遗迹', lake: '湖泊', lookout: '瞭望点', landmark: '地标' },
}

const ja: WorldCopy = {
  back: '戻る', title: 'ワールド生成',
  intro: 'ひとつのシードから地形、川と湖、気候区分、町、道、探索スポット、植生を作り、Godot 4 のワールドとして書き出します。',
  overview: '2D 全体図', preview3d: '3D プレビュー',
  world: 'ワールド', landform: '地形', waterRoads: '水系と道', towns: '町', environment: '環境と書き出し',
  seed: 'シード', surprise: 'おまかせ', shape: '全体の形', climate: '気候', samples: '高さサンプル', span: 'ワールド幅 (m)',
  sea: '海面 (%)', sites: '町の地点', density: '密度 (%)', ridges: '山稜の強さ (%)', terraces: '段丘と台地 (%)',
  erosion: '侵食 (%)', rivers: '川 (%)', padRadius: '町の造成地の半幅 (m)', padShape: '造成地の形', circle: '円形',
  rect: '等高線に沿った長方形', padAspect: '長方形の奥行き比', weather: '天気', exportScale: '書き出し倍率',
  heightmapSize: '16 ビット高さマップのサイズ', nativeGrid: '生成グリッド',
  largeHeightmap: mb => `4096 × 4096 では R16 と 16 ビット PNG が約 ${mb} MB 増えます。ZIP の書き出し中はブラウザに数百 MB の空きメモリが必要です。重いタブは先に閉じてください。`,
  regionTiles: '地形リージョン', regionAuto: '自動（大きなワールド）', regionOff: 'オフ（地形メッシュ 1 つ）',
  regionDetail: 'リージョンのメッシュとコリジョンに 2048/4096 高さマップの 513/1025 詳細グリッドを使う',
  regionSingle: '地形は 1 つのメッシュとして書き出されます。自動では幅 2048 m 以上（幅 × 書き出し倍率）のワールドと、詳細グリッド付きの 2048・4096 高さマップのワールドをリージョンに分けます。',
  regionPlan: p => `地形を ${p.count} × ${p.count} のリージョン（各 ${p.cells} × ${p.cells} セル、${p.side} × ${p.side} の${p.detail ? '詳細' : '生成'}グリッド）として書き出します。リージョンごとに LOD0・LOD1 メッシュとコリジョン、常に読み込まれる遠景用 LOD2 メッシュ、カメラ周辺のリージョンをストリーミングするローダーシーンが付きます（書き出し中に約 ${p.megabytes} MB のメモリを使います）。`,
  regionMemory: (mb, limit) => `このリージョン書き出しには約 ${mb} MB が必要で、この端末で使える ${limit} MB を超えます。詳細グリッドをオフにするか、高さマップのサイズを小さくしてください。`,
  baseMap: 'ベースマップ', relief: '陰影起伏', height: '高さマップ', biomeMap: 'バイオーム区分', temperature: '気温', moisture: '湿度',
  water: '水系', roads: '道', ecology: '植生', hotspots: 'スポット', pads: '町の造成地', legend: '凡例',
  mapLabel: 'ワールド全体図', preview3dLabel: 'ワールド 3D プレビュー', webgl: 'このブラウザーでは WebGL を利用できません。',
  summary: s => `町 ${s.sites}/${s.wanted} · 川 ${s.rivers} · 湖 ${s.lakes} · 道 ${s.roadKm} km · スポット ${s.hotspots} · 植生 ${s.plants}`,
  padHint: '町の造成地は集落全体を置ける平地です。範囲、入口、道の向きが地点マーカーと一緒に書き出されます。',
  export: 'Godot 4 ワールドを書き出す', saveTerrain: '地形編集用に保存', editTerrain: 'この地形を編集',
  refined: 'このワールドは地形エディターで仕上げた地形を使っています。町の候補地は元の場所のまま、川・ホットスポット・道は新しい地面に合わせて作り直され、塗ったマテリアルと植物は残り、地形の設定は使われません。',
  discardRefined: '仕上げた地形を破棄',
  refinedScaled: (span, scale, exported) => `仕上げた幅が 64〜1,024 m の範囲外なので、書き出し倍率で保ちます。ワールドは幅 ${span} m、書き出し倍率 ×${scale} で生成し、Godot 書き出しの幅は ${exported} m です。`,
  pinMoved: sites => `${sites}：固定していた場所に町の平地を作れなくなったため（水面・崖・マップ端）、候補地を選び直しました。`,
  includeAddon: 'Godot エディター用アドオンを同梱（Godot で彫刻・ペイント）',
  addonHint: 'ワールドの地形が FrameRoninTerrain ノードになります。world/world.tscn を開いて Terrain を選ぶと、Godot エディターで斜面の彫刻や地表のペイントができます。水、道路、サイト、植生、ナビゲーションはシーンに残ります。',
  addonOneTerrain: 'Godot エディター用アドオンを同梱すると地形は編集できる 1 つのメッシュになるため、この書き出しでは「地形リージョン」はオフになります（ワールドはリージョンに分かれません）。',
  saveRecipe: 'ワールド設定を保存', loadRecipe: 'ワールド設定を読み込む', recipeError: '有効なワールド設定ファイルではありません。',
  generateError: 'この設定ではワールドを作れません。最後に有効だったワールドを表示しています。',
  publisher: '公式地形プラグインと DLC', hotspotList: 'スポット一覧', score: '評価',
  shapes: { island: '島', mainland: '大陸', archipelago: '群島', peninsula: '半島' },
  climates: { temperate: '温帯', arid: '乾燥', cold: '寒冷', volcanic: '火山' },
  weathers: { clear: '晴れ', rain: '雨', snow: '雪' },
  biomes: { sea: '海', coast: '海岸', grassland: '草原', forest: '森林', plateau: '高原', desert: '砂漠', snowfield: '雪原', volcano: '火山' },
  hotspotTypes: { town: '町', pass: '峠', ruins: '遺跡', lake: '湖', lookout: '展望地', landmark: 'ランドマーク' },
}

export const worldCopy: Readonly<Record<'en' | 'zh' | 'ja', WorldCopy>> = { en, zh, ja }

const SEED_WORDS = ['Jade', 'Misty', 'Iron', 'Crimson', 'Silver', 'Hidden', 'Windy', 'Golden', 'Quiet', 'Storm']
const SEED_PLACES = ['Ridge', 'Coast', 'Valley', 'Basin', 'Peaks', 'Marsh', 'Steppe', 'Gorge', 'Isles', 'Highlands']

/** Readable random seed for the "surprise me" button. */
export function randomSeed(random: () => number = Math.random): string {
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]
  return `${pick(SEED_WORDS)} ${pick(SEED_PLACES)} ${Math.floor(random() * 900) + 100}`
}
