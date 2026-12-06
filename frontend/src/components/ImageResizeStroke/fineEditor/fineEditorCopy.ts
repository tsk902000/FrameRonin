import type { Lang } from '../../../i18n/locales'

const zh = {
  tools: '绘制', fill: '油漆桶', line: '直线', rectangle: '矩形', ellipse: '椭圆', select: '选区', pan: '平移',
  filledShape: '实心形状', fillTolerance: '填充容差', lineWidth: '线宽', wholeImage: '全图',
  wholeImageHint: '不限制连通区域，擦除全图中与取样点颜色相近的像素', edgeCleanup: '边缘去杂色',
  selectionShape: '选区形状', shapeRect: '矩形', shapeEllipse: '椭圆', shapePolygon: '多边形', shapeFreehand: '自由',
  polygonHint: '单击添加顶点，双击或 Enter 闭合，Esc 取消。',
  selectionHint: '拖动选区或用方向键移动（Shift 每次 8px），Delete 删除内容，Ctrl+C / Ctrl+V 复制粘贴为新图层，Esc 取消。',
  copy: '复制选区', paste: '粘贴为新图层', removeSelection: '删除选区内容', clearSelection: '取消选区', toLayer: '移到新图层',
  layers: '图层', baseLayer: '底图', layerName: '图层 {n}', addLayer: '新建图层', duplicateLayer: '复制图层',
  layerUp: '上移', layerDown: '下移', deleteLayer: '删除图层', mergeAll: '合并所有图层', visible: '显示/隐藏',
  mergeHint: '隐藏的图层会被丢弃，可撤销。',
  transform: '图层变换', flipH: '水平翻转', flipV: '垂直翻转', rotate180: '旋转180°', fillLayer: '填满图层',
  layerColor: '图层颜色', palette: '颜色索引', stylePalette: '风格调色板', alphaBinary: 'Alpha 两值化', quantize: '量化颜色', grayscale: '灰度',
  invert: '反色', lighten: '提亮', darken: '压暗', stroke: '描边', outerStroke: '外描边', innerStroke: '内描边',
  strokeWidth: '描边宽度', strokeColor: '描边颜色', colors: '颜色数', apply: '应用',
  paletteTitle: '颜色索引（当前图层）', paletteHint: '点击色块选中，再选择新颜色替换图层中所有该颜色的像素。', paletteReplace: '替换为',
  paletteMore: '颜色超过 256 种，请先量化颜色。',
  view: '视图', zoomIn: '放大', zoomOut: '缩小', fit: '适应画布', grid: '像素网格', gridHint: '放大到每像素至少 4 屏幕像素时显示，不会导出',
  expand: '模数化扩图', expandHint: '画布扩展到 32 的倍数', boundsHint: '原图 {w}×{h} · 蓝框内可绘制', crosshair: '十字抠图',
  crosshairHint: '在画面中心十字处执行超级橡皮（适合触屏）',
  undo: '撤销', redo: '重做', replace: '更换图片', shortcuts: '快捷键：B 画笔 · E 橡皮 · I 吸管 · S 超级橡皮 · G 油漆桶 · L 直线 · U 矩形 · Shift+U 椭圆 · M 选区 · 按住空格平移 · 方向键平移视图（选区工具下移动选区，Shift 加速） · [ ] 调整笔刷 · Ctrl+Z / Ctrl+Shift+Z 撤销重做 · 滚轮缩放 · 右键拖拽平移',
}

type Copy = typeof zh

const en: Copy = {
  tools: 'Draw', fill: 'Fill', line: 'Line', rectangle: 'Rectangle', ellipse: 'Ellipse', select: 'Selection', pan: 'Pan',
  filledShape: 'Filled shape', fillTolerance: 'Fill tolerance', lineWidth: 'Line width', wholeImage: 'Whole image',
  wholeImageHint: 'Not limited to the connected region: erases every pixel close to the sampled colour', edgeCleanup: 'Clean edges',
  selectionShape: 'Selection shape', shapeRect: 'Rectangle', shapeEllipse: 'Ellipse', shapePolygon: 'Polygon', shapeFreehand: 'Freehand',
  polygonHint: 'Click to add points; double-click or Enter closes, Esc cancels.',
  selectionHint: 'Drag the selection or use arrow keys (Shift = 8px). Delete clears it, Ctrl+C / Ctrl+V pastes as a new layer, Esc deselects.',
  copy: 'Copy selection', paste: 'Paste as new layer', removeSelection: 'Delete selection', clearSelection: 'Deselect', toLayer: 'Move to new layer',
  layers: 'Layers', baseLayer: 'Base', layerName: 'Layer {n}', addLayer: 'New layer', duplicateLayer: 'Duplicate layer',
  layerUp: 'Layer up', layerDown: 'Layer down', deleteLayer: 'Delete layer', mergeAll: 'Merge all layers', visible: 'Show / hide',
  mergeHint: 'Hidden layers are dropped. Undoable.',
  transform: 'Transform layer', flipH: 'Flip H', flipV: 'Flip V', rotate180: 'Rotate 180°', fillLayer: 'Fill layer',
  layerColor: 'Layer colour', palette: 'Indexed colours', stylePalette: 'Style palette', alphaBinary: 'Binary alpha', quantize: 'Quantize colours', grayscale: 'Grayscale',
  invert: 'Invert', lighten: 'Lighten', darken: 'Darken', stroke: 'Stroke', outerStroke: 'Outer stroke', innerStroke: 'Inner stroke',
  strokeWidth: 'Stroke width', strokeColor: 'Stroke colour', colors: 'Colours', apply: 'Apply',
  paletteTitle: 'Indexed colours (active layer)', paletteHint: 'Click a swatch, then pick a new colour to replace every pixel of that colour.', paletteReplace: 'Replace with',
  paletteMore: 'More than 256 colours; quantize the layer first.',
  view: 'View', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit view', grid: 'Pixel grid', gridHint: 'Shown at 4× or more; never exported',
  expand: 'Expand ×32', expandHint: 'Pads the canvas to multiples of 32', boundsHint: 'Image {w}×{h} · draw inside the blue frame', crosshair: 'Crosshair cutout',
  crosshairHint: 'Runs the magic eraser at the centre crosshair (for touch screens)',
  undo: 'Undo', redo: 'Redo', replace: 'Replace image', shortcuts: 'Keys: B brush · E eraser · I eyedropper · S magic eraser · G fill · L line · U rectangle · Shift+U ellipse · M selection · hold Space to pan · arrow keys pan the view (nudge the selection in M; Shift = faster) · [ ] brush size · Ctrl+Z / Ctrl+Shift+Z undo / redo · wheel zoom · right-drag pan',
}

const ja: Copy = {
  tools: '描画', fill: '塗りつぶし', line: '直線', rectangle: '長方形', ellipse: '楕円', select: '選択', pan: '移動',
  filledShape: '塗りつぶし図形', fillTolerance: '塗りつぶし許容値', lineWidth: '線幅', wholeImage: '画像全体',
  wholeImageHint: '連結範囲に限らず、取得色に近い画像内のすべての画素を消去します', edgeCleanup: '輪郭の色補正',
  selectionShape: '選択形状', shapeRect: '長方形', shapeEllipse: '楕円', shapePolygon: '多角形', shapeFreehand: 'フリーハンド',
  polygonHint: 'クリックで頂点を追加、ダブルクリックか Enter で閉じ、Esc で取消。',
  selectionHint: '選択範囲をドラッグ、または矢印キーで移動（Shift で 8px）。Delete で消去、Ctrl+C / Ctrl+V で新規レイヤーに貼り付け、Esc で解除。',
  copy: '選択をコピー', paste: '新規レイヤーに貼り付け', removeSelection: '選択範囲を削除', clearSelection: '選択解除', toLayer: '新規レイヤーへ移動',
  layers: 'レイヤー', baseLayer: '背景', layerName: 'レイヤー {n}', addLayer: '新規レイヤー', duplicateLayer: 'レイヤー複製',
  layerUp: '上へ', layerDown: '下へ', deleteLayer: 'レイヤー削除', mergeAll: 'すべて結合', visible: '表示／非表示',
  mergeHint: '非表示のレイヤーは破棄されます。元に戻せます。',
  transform: 'レイヤー変形', flipH: '左右反転', flipV: '上下反転', rotate180: '180°回転', fillLayer: '全体塗り',
  layerColor: 'レイヤー色', palette: 'インデックスカラー', stylePalette: 'スタイルパレット', alphaBinary: 'Alpha 二値化', quantize: '減色', grayscale: 'グレー',
  invert: '色反転', lighten: '明るく', darken: '暗く', stroke: '縁取り', outerStroke: '外側の縁取り', innerStroke: '内側の縁取り',
  strokeWidth: '縁取り幅', strokeColor: '縁取り色', colors: '色数', apply: '適用',
  paletteTitle: 'インデックスカラー（現在のレイヤー）', paletteHint: '色をクリックして選び、新しい色でその色の画素をすべて置き換えます。', paletteReplace: '置換後の色',
  paletteMore: '256 色を超えています。先に減色してください。',
  view: '表示', zoomIn: '拡大', zoomOut: '縮小', fit: '全体表示', grid: 'グリッド', gridHint: '4倍以上で表示・出力には含みません',
  expand: '32単位拡張', expandHint: 'キャンバスを 32 の倍数に拡張', boundsHint: '元画像 {w}×{h}・青枠内に描画できます', crosshair: '十字切り抜き',
  crosshairHint: '画面中央の十字でスーパー消しゴムを実行（タッチ向け）',
  undo: '元に戻す', redo: 'やり直す', replace: '画像を差し替え', shortcuts: 'キー：B ブラシ・E 消しゴム・I スポイト・S スーパー消しゴム・G 塗りつぶし・L 直線・U 長方形・Shift+U 楕円・M 選択・Space 長押しで移動・矢印キーで表示を移動（選択ツールでは選択範囲を移動、Shift で高速）・[ ] ブラシサイズ・Ctrl+Z / Ctrl+Shift+Z 元に戻す／やり直す・ホイールで拡大縮小・右ドラッグで移動',
}

export type FineEditorCopy = Copy
export const fineEditorCopy: Record<Lang, FineEditorCopy> = { zh, en, ja }
