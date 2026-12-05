import type { Lang } from '../../i18n/locales'

export interface SheetProCopy {
  autoDetect: string
  detected: string
  detectFailed: string
  preset: string
  selectAll: string
  excludeBlank: string
  deleteBlank: string
  deleteDuplicate: string
  deleteUnselected: string
  excludedBlank: string
  deletedBlank: string
  deletedDuplicate: string
  deletedUnselected: string
  noBlank: string
  noDuplicate: string
  noUnselected: string
  noneSelected: string
  scanFailed: string
  selectedCount: string
  edgesTitle: string
  edgesHint: string
  top: string
  right: string
  bottom: string
  left: string
  edgesInvalid: string
  edgesFailed: string
  addToStash: string
  addedToStash: string
  hdMode: string
  hdModeHint: string
  gifScale: string
  wheelHint: string
  resultSize: string
}

export const sheetProCopy: Record<Lang, SheetProCopy> = {
  zh: {
    autoDetect: '自动识别列 × 行', detected: '已识别 {cols} 列 × {rows} 行', detectFailed: '未能识别行列，请手动输入或选择预设',
    preset: '常用预设（列 × 行）', selectAll: '全选帧', excludeBlank: '排除空白帧', deleteBlank: '删除空白帧',
    deleteDuplicate: '删除相同帧', deleteUnselected: '删除未选中帧',
    excludedBlank: '已取消勾选 {n} 个空白帧', deletedBlank: '已删除 {n} 个空白帧', deletedDuplicate: '已删除 {n} 个相同帧',
    deletedUnselected: '已删除 {n} 个未选中帧', noBlank: '没有空白帧', noDuplicate: '没有相同帧', noUnselected: '没有未选中的帧',
    noneSelected: '没有选中任何帧，未删除。请先勾选要保留的帧',
    scanFailed: '扫描帧失败', selectedCount: '已选 {n} / {total} 帧',
    edgesTitle: '拼合图裁边 / 扩边', edgesHint: '单位：像素。正数裁掉该侧，负数增加透明边，0 不调整；下载与添加到缓存都使用调整后的图片。',
    top: '上', right: '右', bottom: '下', left: '左', edgesInvalid: '边缘设置超出范围：不能裁掉整张图。', edgesFailed: '裁边失败',
    addToStash: '添加到缓存', addedToStash: '已添加到缓存', hdMode: '高清模式', hdModeHint: '大尺寸帧以 1× 预览',
    gifScale: 'GIF 倍率', wheelHint: '在预览区滚动滚轮可缩放（1–8×）', resultSize: '结果 {w} × {h} px',
  },
  en: {
    autoDetect: 'Auto-detect columns × rows', detected: 'Detected {cols} columns × {rows} rows', detectFailed: 'Could not detect the grid. Enter it by hand or pick a preset.',
    preset: 'Presets (columns × rows)', selectAll: 'Select all frames', excludeBlank: 'Exclude blank frames', deleteBlank: 'Delete blank frames',
    deleteDuplicate: 'Delete identical frames', deleteUnselected: 'Delete unselected frames',
    excludedBlank: 'Unchecked {n} blank frame(s)', deletedBlank: 'Deleted {n} blank frame(s)', deletedDuplicate: 'Deleted {n} identical frame(s)',
    deletedUnselected: 'Deleted {n} unselected frame(s)', noBlank: 'No blank frames found', noDuplicate: 'No identical frames found', noUnselected: 'No unselected frames',
    noneSelected: 'No frames are selected, so nothing was deleted. Select the frames to keep first.',
    scanFailed: 'Could not scan the frames', selectedCount: '{n} / {total} frames selected',
    edgesTitle: 'Combined sheet crop / expand', edgesHint: 'Pixels per side: positive crops, negative adds transparent margin, 0 leaves the side. Download and Add to stash use the adjusted image.',
    top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left', edgesInvalid: 'Edge values out of range: the crop cannot remove the whole sheet.', edgesFailed: 'Could not adjust the edges',
    addToStash: 'Add to stash', addedToStash: 'Added to stash', hdMode: 'HD mode', hdModeHint: 'Preview large frames at 1×',
    gifScale: 'GIF scale', wheelHint: 'Scroll the wheel over the preview to zoom (1–8×)', resultSize: 'Result {w} × {h} px',
  },
  ja: {
    autoDetect: '列 × 行を自動検出', detected: '{cols} 列 × {rows} 行を検出しました', detectFailed: 'グリッドを検出できません。手入力するかプリセットを選んでください。',
    preset: 'プリセット（列 × 行）', selectAll: '全フレームを選択', excludeBlank: '空白フレームを除外', deleteBlank: '空白フレームを削除',
    deleteDuplicate: '同一フレームを削除', deleteUnselected: '未選択フレームを削除',
    excludedBlank: '空白フレーム {n} 件の選択を外しました', deletedBlank: '空白フレーム {n} 件を削除しました', deletedDuplicate: '同一フレーム {n} 件を削除しました',
    deletedUnselected: '未選択フレーム {n} 件を削除しました', noBlank: '空白フレームはありません', noDuplicate: '同一フレームはありません', noUnselected: '未選択のフレームはありません',
    noneSelected: 'フレームが選択されていないため削除しませんでした。残すフレームを先に選択してください',
    scanFailed: 'フレームを解析できませんでした', selectedCount: '{n} / {total} フレーム選択中',
    edgesTitle: '結合画像のトリミング / 拡張', edgesHint: '単位はピクセル。正の値でその辺を切り取り、負の値で透明な余白を追加、0 は変更なし。ダウンロードとストックには調整後の画像を使います。',
    top: '上', right: '右', bottom: '下', left: '左', edgesInvalid: '辺の値が範囲外です：シート全体を切り取ることはできません。', edgesFailed: '辺の調整に失敗しました',
    addToStash: 'ストックに追加', addedToStash: 'ストックに追加しました', hdMode: 'HD モード', hdModeHint: '大きなフレームを 1× でプレビュー',
    gifScale: 'GIF 倍率', wheelHint: 'プレビュー上でホイールを回すと拡大縮小（1–8×）', resultSize: '結果 {w} × {h} px',
  },
}

export function fillSheetCopy(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}
