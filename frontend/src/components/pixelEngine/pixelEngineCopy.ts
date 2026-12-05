import type { Lang } from '../../i18n/locales'

export interface PixelEngineCopy {
  hint: string
  upload: string
  grid: string
  auto: string
  manual: string
  cellSize: string
  autoMax: string
  quantize: string
  colors: string
  delta: string
  regionMerge: string
  regionThreshold: string
  matte: string
  matteTolerance: string
  live: string
  run: string
  status: string
  processing: string
  original: string
  result: string
  background: string
  checker: string
  none: string
  solid: string
  bgColor: string
  showGrid: string
  gridColor: string
  viewHint: string
  resetView: string
  downloadOptimized: string
  downloadCells: string
  sendToFine: string
  readFailed: string
  failed: string
}

export const pixelEngineCopy: Record<Lang, PixelEngineCopy> = {
  zh: {
    hint: '自动检测像素格、重建每格颜色、合并相近区域并量化调色板；参数变化后自动重新计算。',
    upload: '点击或拖拽一张 PNG / JPEG / WebP 到此处',
    grid: '网格模式', auto: '自动', manual: '手动', cellSize: '格子大小', autoMax: '自动网格上限',
    quantize: '限制颜色数', colors: '颜色数', delta: '颜色合并差值',
    regionMerge: '合并相邻区域', regionThreshold: '区域合并阈值',
    matte: '先去背（左上角连通）', matteTolerance: '去背容差',
    live: '实时更新', run: '重新计算',
    status: '格子 {cell}px · {w}×{h} 格 · {colors} 色', processing: '计算中…',
    original: '原图', result: '优化结果', background: '预览背景', checker: '棋盘格', none: '无', solid: '纯色', bgColor: '背景颜色',
    showGrid: '显示网格', gridColor: '网格颜色', viewHint: '滚轮缩放，右键拖动平移（左右同步）', resetView: '适配视图',
    downloadOptimized: '下载优化结果', downloadCells: '下载 1 格 1 像素 PNG', sendToFine: '发送到精细修图',
    readFailed: '读取图片失败（最多 30 MB、1600 万像素）。', failed: '像素引擎处理失败',
  },
  en: {
    hint: 'Detects the pixel grid, rebuilds one colour per cell, merges close regions and quantizes the palette. Changes re-run automatically.',
    upload: 'Click or drag one PNG / JPEG / WebP here',
    grid: 'Grid mode', auto: 'Auto', manual: 'Manual', cellSize: 'Cell size', autoMax: 'Auto grid limit',
    quantize: 'Limit colours', colors: 'Colours', delta: 'Colour merge delta',
    regionMerge: 'Merge adjacent regions', regionThreshold: 'Region merge threshold',
    matte: 'Remove background first (top-left, contiguous)', matteTolerance: 'Matte tolerance',
    live: 'Live update', run: 'Run again',
    status: 'Cell {cell}px · {w}×{h} cells · {colors} colours', processing: 'Processing…',
    original: 'Original', result: 'Optimized', background: 'Preview background', checker: 'Checkerboard', none: 'None', solid: 'Solid', bgColor: 'Background colour',
    showGrid: 'Show grid', gridColor: 'Grid colour', viewHint: 'Wheel to zoom, right-drag to pan (both panes stay in sync)', resetView: 'Fit view',
    downloadOptimized: 'Download optimized PNG', downloadCells: 'Download 1 px per cell PNG', sendToFine: 'Send to fine editor',
    readFailed: 'Could not read the image (max 30 MB and 16 MP).', failed: 'Pixel Engine failed',
  },
  ja: {
    hint: 'ピクセルグリッドを検出し、セルごとに色を再構成、近い領域を統合してパレットを量子化します。設定を変えると自動で再計算します。',
    upload: 'PNG / JPEG / WebP を1枚クリックまたはドラッグ',
    grid: 'グリッド', auto: '自動', manual: '手動', cellSize: 'セルサイズ', autoMax: '自動グリッド上限',
    quantize: '色数を制限', colors: '色数', delta: '色の統合差',
    regionMerge: '隣接領域を統合', regionThreshold: '領域統合しきい値',
    matte: '先に背景除去（左上から連続）', matteTolerance: '背景除去の許容値',
    live: 'リアルタイム更新', run: '再計算',
    status: 'セル {cell}px · {w}×{h} セル · {colors} 色', processing: '処理中…',
    original: '元画像', result: '最適化結果', background: 'プレビュー背景', checker: 'チェッカー', none: 'なし', solid: '単色', bgColor: '背景色',
    showGrid: 'グリッド表示', gridColor: 'グリッド色', viewHint: 'ホイールで拡大縮小、右ドラッグで移動（左右同期）', resetView: '全体表示',
    downloadOptimized: '最適化 PNG をダウンロード', downloadCells: '1 セル 1 ピクセル PNG をダウンロード', sendToFine: '精細編集へ送る',
    readFailed: '画像を読み込めませんでした（最大 30 MB・1600 万画素）。', failed: 'ピクセルエンジンの処理に失敗しました',
  },
}
