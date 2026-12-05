import type { Lang } from '../../i18n/locales'

const en = {
  viewer: 'Result viewer',
  previous: 'Previous image',
  next: 'Next image',
  position: '{index} / {total}',
  zoom: 'Zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit window',
  background: 'Preview background',
  customBackground: 'Custom preview background',
  eraser: 'Super eraser',
  eraserTolerance: 'Super eraser tolerance',
  wholeImage: 'Whole image same colour',
  undoErase: 'Undo erase ({n})',
  eraseHint: 'Click to erase · right-drag to pan · mouse wheel zooms at the pointer · edits are saved to the result',
  erased: 'Erased {n} pixels',
  sequence: 'Sequence preview',
  action: 'Action',
  allActions: 'All actions (cycle)',
  fps: 'Frame rate',
  fpsOption: '{n} fps',
  play: 'Play',
  pause: 'Pause',
  failed: 'Could not update the image',
  reskin: 'Reskin this sheet',
}

export type MaxViewerCopy = typeof en

const zh: MaxViewerCopy = {
  viewer: '成果查看器',
  previous: '上一张',
  next: '下一张',
  position: '{index} / {total}',
  zoom: '缩放',
  zoomIn: '放大',
  zoomOut: '缩小',
  fit: '适应窗口',
  background: '预览背景',
  customBackground: '自定义预览背景',
  eraser: '超级橡皮',
  eraserTolerance: '超级橡皮容差',
  wholeImage: '全图同色',
  undoErase: '撤销擦除（{n}）',
  eraseHint: '点击擦除 · 右键拖动平移 · 滚轮按指针位置缩放 · 修改会保存到成果',
  erased: '已擦除 {n} 个像素',
  sequence: '序列动画',
  action: '动作',
  allActions: '全部动作（循环）',
  fps: '帧率',
  fpsOption: '{n} 帧 / 秒',
  play: '播放',
  pause: '暂停',
  failed: '图片更新失败',
  reskin: '用此图集快速换皮',
}

const ja: MaxViewerCopy = {
  viewer: '成果ビューアー',
  previous: '前の画像',
  next: '次の画像',
  position: '{index} / {total}',
  zoom: '拡大率',
  zoomIn: '拡大',
  zoomOut: '縮小',
  fit: 'ウィンドウに合わせる',
  background: 'プレビュー背景',
  customBackground: 'プレビュー背景を指定',
  eraser: 'スーパー消しゴム',
  eraserTolerance: 'スーパー消しゴムの許容値',
  wholeImage: '画像全体の同色',
  undoErase: '消去を元に戻す（{n}）',
  eraseHint: 'クリックで消去 · 右ドラッグで移動 · ホイールでポインター位置を拡大 · 変更は成果に保存されます',
  erased: '{n} ピクセルを消去しました',
  sequence: 'シーケンスのプレビュー',
  action: 'アクション',
  allActions: 'すべてのアクション（循環）',
  fps: 'フレームレート',
  fpsOption: '{n} fps',
  play: '再生',
  pause: '一時停止',
  failed: '画像を更新できませんでした',
  reskin: 'このシートをクイック着せ替え',
}

export const maxViewerCopy: Record<Lang, MaxViewerCopy> = { en, zh, ja }

export function fillCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}
