import type { Lang } from '../../i18n/locales'

const en = {
  ornaments: 'Ornament extraction', ornamentHint: 'Drag a box on the image to add an ornament, or type one per line: name, x, y, w, h.',
  ornamentLines: 'Ornament rectangles', margins: 'Content margins', left: 'Left', top: 'Top', right: 'Right', bottom: 'Bottom',
  resDir: 'Godot res:// directory', ornamentZip: 'Download ornament package (ZIP)', ornamentCanvas: 'Ornament selection',
  godot: 'Godot / NPC export', sheets: 'Sheets', addSheet: 'Add another sheet', columns: 'Columns', rows: 'Rows', sheet: 'Sheet',
  actions: 'Actions', action: 'Action', frames: 'Frames (e.g. 1-4, 6)', fps: 'FPS', loop: 'Loop', addAction: 'Add action', removeAction: 'Remove',
  pickHint: 'Click cells in the preview to add or remove frames of the selected action.', skipEmpty: 'Skip empty cells',
  height: 'NPC height (metres)', playerZip: 'Download AnimationPlayer scene (ZIP)', framesZip: 'Download SpriteFrames resource (ZIP)',
  npcZip: 'Download NPC.json (ZIP)', mergeInto: 'Write into a copy of my .tscn / .tres', sheetPreview: 'Frame picker',
  mapLayers: 'Map layers', mode: 'Segmentation', alpha: 'Alpha components', label: 'Label mask', outline: 'Closed outlines',
  alphaThreshold: 'Alpha threshold', minRegion: 'Minimum region (px)', tileSize: 'Tile size', boundary: 'Boundary colour', tolerance: 'Tolerance',
  fill: 'Background fill', inpaint: 'Extend surrounding pixels', marker: 'Fill-marker colour', markerColor: 'Marker colour',
  brush: 'Brush', erase: 'Erase', pick: 'Pick', brushSize: 'Brush size', brushColor: 'Label colour', clearMask: 'Clear mask', maskCanvas: 'Label mask painter',
  analyze: 'Find regions', regions: (n: number) => `${n} regions`, layersZip: 'Download map layers (ZIP)',
  errors: {
    'res-dir': 'The directory must start with res:// and stay inside the project.', 'no-ornaments': 'Add at least one ornament.',
    'too-many': 'Use at most 64 ornaments.', 'action-name': 'Action names must be unique letters, digits, - or _.',
    'action-frames': 'Every action needs frames inside its sheet.', 'action-fps': 'FPS must be 1–60.', 'no-actions': 'Add at least one action.',
    'scene-format': 'Choose a Godot 4 text scene (.tscn) or SpriteFrames resource (.tres).', 'scene-root': 'The scene has no root node.',
    'scene-size': 'The scene file is larger than 2 MiB.', frames: 'Frames: use numbers and ranges such as 1-4, 6.', height: 'Height: 0.05–100 metres.',
    'label-size': 'Paint a label mask first.', 'too-many-regions': 'More than 512 regions; raise the minimum region.', 'no-regions': 'No regions found.',
    'tile-size': 'Tile size: 1–1024.', color: 'Use a #RRGGBB colour.', sheet: 'Use a PNG, JPEG or WebP sheet up to 30 MB.',
  } as Record<string, string>,
  line: 'Check line', emptyAction: 'Every frame of this action is empty:',
}
type Copy = typeof en

const zh: Copy = {
  ...en,
  ornaments: '九宫格拆层 · 纹章提取', ornamentHint: '在原图上拖框添加纹章，或每行输入一个：名称, x, y, 宽, 高。',
  ornamentLines: '纹章矩形', margins: '内容边距', left: '左', top: '上', right: '右', bottom: '下',
  resDir: 'Godot res:// 目录', ornamentZip: '下载纹章包（ZIP）', ornamentCanvas: '纹章框选',
  godot: 'Godot / NPC 导出', sheets: '图集', addSheet: '添加其他图集', columns: '列数', rows: '行数', sheet: '图集',
  actions: '动作', action: '动作', frames: '帧（如 1-4, 6）', fps: 'FPS', loop: '循环', addAction: '添加动作', removeAction: '移除',
  pickHint: '点击预览中的格子，为选中的动作添加或移除帧。', skipEmpty: '跳过空格子',
  height: 'NPC 身高（米）', playerZip: '下载 AnimationPlayer 场景（ZIP）', framesZip: '下载 SpriteFrames 资源（ZIP）',
  npcZip: '下载 NPC.json（ZIP）', mergeInto: '写入我的 .tscn / .tres 副本', sheetPreview: '选帧',
  mapLayers: '地图分层抠图', mode: '分割方式', alpha: '透明度连通区域', label: '标签蒙版', outline: '闭合轮廓',
  alphaThreshold: '透明度阈值', minRegion: '最小区域（像素）', tileSize: '瓦片尺寸', boundary: '边界颜色', tolerance: '容差',
  fill: '底图填充', inpaint: '延展周边像素', marker: '填充标记色', markerColor: '标记色',
  brush: '画笔', erase: '橡皮', pick: '吸取', brushSize: '笔刷大小', brushColor: '标签颜色', clearMask: '清空蒙版', maskCanvas: '标签蒙版绘制',
  analyze: '查找区域', regions: (n: number) => `${n} 个区域`, layersZip: '下载地图分层（ZIP）',
  errors: {
    'res-dir': '目录须以 res:// 开头且位于项目内。', 'no-ornaments': '请至少添加一个纹章。', 'too-many': '最多 64 个纹章。',
    'action-name': '动作名须唯一，且只含字母、数字、- 或 _。', 'action-frames': '每个动作都需要位于其图集内的帧。', 'action-fps': 'FPS 须为 1–60。',
    'no-actions': '请至少添加一个动作。', 'scene-format': '请选择 Godot 4 文本场景（.tscn）或 SpriteFrames 资源（.tres）。', 'scene-root': '场景没有根节点。',
    'scene-size': '场景文件超过 2 MiB。', frames: '帧：请使用数字和范围，如 1-4, 6。', height: '身高：0.05–100 米。',
    'label-size': '请先绘制标签蒙版。', 'too-many-regions': '区域超过 512 个，请提高最小区域。', 'no-regions': '未找到区域。',
    'tile-size': '瓦片尺寸：1–1024。', color: '请使用 #RRGGBB 颜色。', sheet: '请使用不超过 30 MB 的 PNG、JPEG 或 WebP 图集。',
  },
  line: '请检查第', emptyAction: '该动作的所有帧均为空：',
}

const ja: Copy = {
  ...en,
  ornaments: '九分割・紋章の抽出', ornamentHint: '画像上をドラッグして紋章を追加するか、1行に1つ「名前, x, y, 幅, 高さ」を入力します。',
  ornamentLines: '紋章の矩形', margins: '内容の余白', left: '左', top: '上', right: '右', bottom: '下',
  resDir: 'Godot の res:// ディレクトリ', ornamentZip: '紋章パッケージを保存（ZIP）', ornamentCanvas: '紋章の選択',
  godot: 'Godot / NPC 書き出し', sheets: 'シート', addSheet: 'シートを追加', columns: '列数', rows: '行数', sheet: 'シート',
  actions: 'アクション', action: 'アクション', frames: 'コマ（例 1-4, 6）', fps: 'FPS', loop: 'ループ', addAction: 'アクションを追加', removeAction: '削除',
  pickHint: 'プレビューのセルをクリックして、選択中のアクションのコマを追加・削除します。', skipEmpty: '空のセルを飛ばす',
  height: 'NPC の身長（m）', playerZip: 'AnimationPlayer シーンを保存（ZIP）', framesZip: 'SpriteFrames リソースを保存（ZIP）',
  npcZip: 'NPC.json を保存（ZIP）', mergeInto: '自分の .tscn / .tres の複製に書き込む', sheetPreview: 'コマ選択',
  mapLayers: 'マップのレイヤー切り抜き', mode: '分割方法', alpha: 'アルファの連結領域', label: 'ラベルマスク', outline: '閉じた輪郭',
  alphaThreshold: 'アルファしきい値', minRegion: '最小領域（px）', tileSize: 'タイルサイズ', boundary: '境界色', tolerance: '許容値',
  fill: '背景の埋め方', inpaint: '周囲のピクセルを延長', marker: 'マーカー色で塗る', markerColor: 'マーカー色',
  brush: 'ブラシ', erase: '消しゴム', pick: 'スポイト', brushSize: 'ブラシの大きさ', brushColor: 'ラベル色', clearMask: 'マスクを消去', maskCanvas: 'ラベルマスクの描画',
  analyze: '領域を検出', regions: (n: number) => `${n} 領域`, layersZip: 'マップのレイヤーを保存（ZIP）',
  line: '確認する行', emptyAction: 'このアクションのコマはすべて空です：',
}

export const WAWAJI_COPY: Readonly<Record<Lang, Copy>> = { en, zh, ja }
export type WawajiCopy = Copy

export function errorMessage(copy: Copy, cause: unknown): string {
  const code = cause instanceof Error ? cause.message : String(cause)
  if (code.startsWith('line ')) return `${copy.line} ${code.slice(5)}`
  if (code.startsWith('empty-action:')) return `${copy.emptyAction} ${code.slice(13)}`
  return copy.errors[code] ?? code
}

export function canvasPixels(canvas: HTMLCanvasElement): ImageData {
  return canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
