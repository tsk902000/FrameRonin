import type { Labels } from './freeImagePresetData'
import type { WorkflowNodeType } from './roninProWorkflow'

/** Single-input blueprint nodes a canvas card can run on its own, with editable numeric parameters. */

export interface NodeParamSpec {
  key: string
  min: number
  max: number
}

export interface CardNodeSpec {
  type: WorkflowNodeType
  label: Labels
  params: readonly NodeParamSpec[]
}

const COORD = 16384
const p = (key: string, min: number, max: number): NodeParamSpec => ({ key, min, max })
const edges = (keys: readonly string[], max: number) => keys.map(key => p(key, 0, max))
const grid = (extra: readonly NodeParamSpec[]) => [p('gCols', 1, 64), p('gRows', 1, 64), ...extra]

export const cardNodeSpecs: readonly CardNodeSpec[] = [
  { type: 'perfectMatte', label: ['完美抠图', 'Perfect matte', '精密背景除去'], params: [p('tolerance', 0, 255), p('connectivity', 4, 8)] },
  { type: 'conditionalSuperEraser', label: ['条件擦除', 'Conditional eraser', '条件付き消去'], params: [p('seedX', 0, COORD), p('seedY', 0, COORD), p('targetR', 0, 255), p('targetG', 0, 255), p('targetB', 0, 255), p('tolerance', 0, 255)] },
  { type: 'regionCopy', label: ['区域复制', 'Region copy', '領域コピー'], params: [...edges(['srcX1', 'srcY1', 'srcX2', 'srcY2'], COORD), p('regionOffsetX', -COORD, COORD), p('regionOffsetY', -COORD, COORD), p('clearTargetFirst', 0, 1)] },
  { type: 'regionDelete', label: ['区域删除', 'Region delete', '領域削除'], params: edges(['srcX1', 'srcY1', 'srcX2', 'srcY2'], COORD) },
  { type: 'movePixels', label: ['移动像素', 'Move pixels', 'ピクセル移動'], params: [...edges(['x1', 'y1', 'x2', 'y2'], COORD), p('moveOffsetX', -COORD, COORD), p('moveOffsetY', -COORD, COORD)] },
  { type: 'perfectPixel', label: ['完美像素', 'Perfect Pixel', 'パーフェクトピクセル'], params: [p('sampleMode', 0, 2), p('minSize', 1, 64), p('peakWidth', 1, 32), p('refineX100', 0, 100), p('fixSquare', 0, 1), p('manualGrid', 0, 1), p('gridCols', 1, 1024), p('gridRows', 1, 1024)] },
  { type: 'colorQuantize', label: ['颜色量化', 'Color quantization', '減色'], params: [p('qColors', 2, 256), p('qDelta', 0, 64)] },
  { type: 'pngToJpg', label: ['PNG 转 JPG', 'PNG to JPEG', 'PNG を JPEG に'], params: [p('jpgQuality', 1, 100)] },
  { type: 'resize', label: ['缩放', 'Resize', 'サイズ変更'], params: [p('w', 1, 8192), p('h', 1, 8192), p('keepAspect', 0, 1), p('pixelated', 0, 1)] },
  { type: 'resizeHard', label: ['硬像素化', 'Pixel grid rebuild', 'ピクセルグリッド再構成'], params: [p('px_gMode', 0, 1), p('px_gSize', 1, 512), p('px_gMax', 1, 128), p('px_recon', 0, 1), p('px_regEn', 0, 1), p('px_regTh', 0, 44200), p('px_qEn', 0, 1), p('px_qCol', 2, 4096), p('px_qDel', 0, 442)] },
  { type: 'crop', label: ['裁切', 'Crop', '切り抜き'], params: edges(['left', 'top', 'right', 'bottom'], COORD) },
  { type: 'matteContiguous', label: ['去背（连通域）', 'Remove connected background', '連続背景を削除'], params: [p('tolerance', 0, 255), p('feather', 0, 100)] },
  { type: 'matteGlobal', label: ['去背（全局）', 'Remove background globally', '背景色を全体削除'], params: [p('tolerance', 0, 255), p('feather', 0, 100)] },
  { type: 'mattePostRepair', label: ['去背后修复', 'Matte repair', '切り抜き補修'], params: [] },
  { type: 'alphaFrontierErode', label: ['边缘侵蚀', 'Edge erosion', 'エッジ侵食'], params: [p('erosion', 0, 100)] },
  { type: 'padExpand', label: ['扩边', 'Pad', '余白追加'], params: edges(['padTop', 'padRight', 'padBottom', 'padLeft'], 8192) },
  { type: 'evenSplitStrip', label: ['均分条带', 'Split grid into strip', 'グリッドを横一列に'], params: [p('evenCols', 1, 64), p('evenRows', 1, 64)] },
  { type: 'evenSplitPerCellEdge', label: ['单格扩边', 'Per-cell padding', 'マスごとの余白'], params: [p('evenCols', 1, 64), p('evenRows', 1, 64), p('cellEdgeMode', 0, 1), ...edges(['edgeL', 'edgeT', 'edgeR', 'edgeB'], 512)] },
  { type: 'mergeStrip', label: ['合并条带', 'Merge strip into grid', '横一列をグリッドに'], params: [p('mergeCols', 1, 64), p('frameCount', 1, 256)] },
  { type: 'gridDeleteRow', label: ['删除行', 'Delete grid row', '行を削除'], params: grid([p('rowIndex', 1, 64)]) },
  { type: 'gridDeleteCol', label: ['删除列', 'Delete grid column', '列を削除'], params: grid([p('colIndex', 1, 64)]) },
  { type: 'gridExpandRow', label: ['扩展行', 'Insert grid row', '行を挿入'], params: grid([p('atRow', 1, 65)]) },
  { type: 'gridExpandCol', label: ['扩展列', 'Insert grid column', '列を挿入'], params: grid([p('atCol', 1, 65)]) },
  { type: 'gridFlipRow', label: ['翻转行', 'Flip grid row', '行を反転'], params: grid([p('rowIndex', 1, 64)]) },
  { type: 'gridFlipCol', label: ['翻转列', 'Flip grid column', '列を反転'], params: grid([p('colIndex', 1, 64)]) },
  { type: 'gridCopyRow', label: ['复制行', 'Copy grid row', '行をコピー'], params: grid([p('rowIndex', 1, 64), p('atRow', 1, 65)]) },
  { type: 'gridCopyCol', label: ['复制列', 'Copy grid column', '列をコピー'], params: grid([p('colIndex', 1, 64), p('atCol', 1, 65)]) },
  { type: 'customGridRearrange', label: ['自定义重组', 'Rearrange grid', 'グリッド再配置'], params: [p('splitCols', 1, 16), p('splitRows', 1, 16), p('outRows', 1, 16), p('outCols', 1, 16)] },
]

/** Parameter labels shared by several nodes; unknown keys fall back to the key itself. */
export const nodeParamLabels: Readonly<Record<string, Labels>> = {
  tolerance: ['容差', 'Tolerance', '許容差'], connectivity: ['连通方式（4/8）', 'Connectivity (4 or 8)', '連結（4/8）'],
  seedX: ['采样点 X', 'Sample X', 'サンプル X'], seedY: ['采样点 Y', 'Sample Y', 'サンプル Y'],
  targetR: ['目标 R', 'Target R', '目標 R'], targetG: ['目标 G', 'Target G', '目標 G'], targetB: ['目标 B', 'Target B', '目標 B'],
  srcX1: ['区域 X1', 'Region X1', '領域 X1'], srcY1: ['区域 Y1', 'Region Y1', '領域 Y1'], srcX2: ['区域 X2', 'Region X2', '領域 X2'], srcY2: ['区域 Y2', 'Region Y2', '領域 Y2'],
  regionOffsetX: ['复制偏移 X', 'Copy offset X', 'コピー移動 X'], regionOffsetY: ['复制偏移 Y', 'Copy offset Y', 'コピー移動 Y'],
  clearTargetFirst: ['先清空目标区（0/1）', 'Clear target first (0/1)', '先に移動先を消去（0/1）'],
  x1: ['移动 X1', 'Move X1', '移動 X1'], y1: ['移动 Y1', 'Move Y1', '移動 Y1'], x2: ['移动 X2', 'Move X2', '移動 X2'], y2: ['移动 Y2', 'Move Y2', '移動 Y2'],
  moveOffsetX: ['移动偏移 X', 'Move offset X', '移動量 X'], moveOffsetY: ['移动偏移 Y', 'Move offset Y', '移動量 Y'],
  sampleMode: ['采样方式（0 中心/1 中位/2 多数）', 'Sampling (0 centre, 1 median, 2 majority)', 'サンプリング（0 中心/1 中央値/2 多数）'],
  minSize: ['最小格子', 'Minimum cell', '最小セル'], peakWidth: ['峰宽', 'Peak width', 'ピーク幅'], refineX100: ['细化强度 ×100', 'Refine strength ×100', '精細化 ×100'],
  fixSquare: ['修正方格（0/1）', 'Force square cells (0/1)', '正方形に補正（0/1）'], manualGrid: ['手动网格（0/1）', 'Manual grid (0/1)', '手動グリッド（0/1）'],
  gridCols: ['手动列数', 'Manual columns', '手動列数'], gridRows: ['手动行数', 'Manual rows', '手動行数'],
  qColors: ['目标色数', 'Palette colors', '色数'], qDelta: ['合并色距', 'Merge distance', '統合距離'], jpgQuality: ['JPG 质量', 'JPEG quality', 'JPEG 品質'],
  w: ['目标宽度', 'Target width', '出力幅'], h: ['目标高度', 'Target height', '出力高さ'], keepAspect: ['保持比例（0/1）', 'Keep aspect (0/1)', '比率を維持（0/1）'], pixelated: ['像素缩放（0/1）', 'Nearest-neighbour (0/1)', 'ニアレストネイバー（0/1）'],
  px_gMode: ['手动网格（0/1）', 'Manual grid (0/1)', '手動グリッド（0/1）'], px_gSize: ['手动格子尺寸', 'Manual cell size', '手動セルサイズ'], px_gMax: ['自动最大格子', 'Automatic grid limit', '自動グリッド上限'],
  px_recon: ['重建像素（0/1）', 'Rebuild pixels (0/1)', 'ピクセル再構成（0/1）'], px_regEn: ['区域识别（0/1）', 'Merge regions (0/1)', '領域統合（0/1）'], px_regTh: ['区域阈值 ×100', 'Region threshold ×100', '領域しきい値 ×100'],
  px_qEn: ['量化（0/1）', 'Quantize (0/1)', '量子化（0/1）'], px_qCol: ['颜色数量', 'Palette colors', '色数'], px_qDel: ['颜色容差', 'Colour tolerance', '色の許容差'],
  left: ['裁剪左', 'Crop left', '左を切る'], top: ['裁剪上', 'Crop top', '上を切る'], right: ['裁剪右', 'Crop right', '右を切る'], bottom: ['裁剪下', 'Crop bottom', '下を切る'],
  feather: ['羽化', 'Feather', 'ぼかし'], erosion: ['侵蚀强度', 'Erosion strength', '侵食の強さ'],
  padTop: ['上扩边', 'Pad top', '上の余白'], padRight: ['右扩边', 'Pad right', '右の余白'], padBottom: ['下扩边', 'Pad bottom', '下の余白'], padLeft: ['左扩边', 'Pad left', '左の余白'],
  evenCols: ['切分列数', 'Split columns', '分割列数'], evenRows: ['切分行数', 'Split rows', '分割行数'], cellEdgeMode: ['单格边缘模式（0 扩边/1 裁边）', 'Cell edge mode (0 pad, 1 trim)', 'マス端モード（0 追加/1 切る）'],
  edgeL: ['左边缘', 'Left edge', '左端'], edgeT: ['上边缘', 'Top edge', '上端'], edgeR: ['右边缘', 'Right edge', '右端'], edgeB: ['下边缘', 'Bottom edge', '下端'],
  mergeCols: ['合并列数', 'Output columns', '出力列数'], frameCount: ['帧数', 'Frame count', 'コマ数'],
  gCols: ['网格列数', 'Grid columns', 'グリッド列数'], gRows: ['网格行数', 'Grid rows', 'グリッド行数'],
  rowIndex: ['行序号', 'Row number', '行番号'], colIndex: ['列序号', 'Column number', '列番号'], atRow: ['插入到行前', 'Insert before row', 'この行の前に'], atCol: ['插入到列前', 'Insert before column', 'この列の前に'],
  splitCols: ['输入切分列', 'Input columns', '入力列数'], splitRows: ['输入切分行', 'Input rows', '入力行数'], outRows: ['输出行数', 'Output rows', '出力行数'], outCols: ['输出列数', 'Output columns', '出力列数'],
}

export function clampParam(spec: NodeParamSpec, value: number): number {
  if (!Number.isFinite(value)) return spec.min
  return Math.min(spec.max, Math.max(spec.min, Math.round(value)))
}
