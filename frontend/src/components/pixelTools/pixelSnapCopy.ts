import type { Lang } from '../../i18n/locales'

export interface PixelSnapCopy {
  tab: string
  hint: string
  settings: string
  sizeMode: string
  sizeAuto: string
  sizeTarget: string
  targetWidth: string
  targetHeight: string
  targetHint: string
  gridHint: string
  colors: string
  pendingColors: string
  pendingSize: string
  run: string
  reprocess: string
  download: string
  sendToFine: string
  clear: string
  result: string
  resultEmpty: string
  processing: string
  resultMeta: string
  needImage: string
  needTarget: string
  done: string
  failed: string
  errGrid: string
  errSize: string
  errTarget: string
  errEmpty: string
  regionOnly: string
  credit: string
}

export const pixelSnapCopy: Record<Lang, PixelSnapCopy> = {
  zh: {
    tab: '超级完美像素',
    hint: '单张像素图可自动识别像素格；包含多个角色或多帧的整张精灵图，建议指定目标分辨率，固定格距后按最近邻输出精确尺寸。',
    settings: '处理设置',
    sizeMode: '分辨率模式',
    sizeAuto: '自动识别',
    sizeTarget: '指定目标分辨率',
    targetWidth: '目标宽度',
    targetHeight: '目标高度',
    targetHint: '按目标尺寸固定像素格，再把每个格子取多数色输出；与原图宽高比一致时效果最好。',
    gridHint: '像素格约 {size}px，输出 {width} × {height}px',
    colors: '颜色数',
    pendingColors: '颜色数已改为 {colors}，重新处理后生效',
    pendingSize: '分辨率设置已更改，重新处理后生效',
    run: '执行超级完美像素',
    reprocess: '重新处理',
    download: '下载 PNG',
    sendToFine: '发送到精细处理',
    clear: '清空',
    result: '超级完美像素结果',
    resultEmpty: '尚无结果',
    processing: '处理中…',
    resultMeta: '{width} × {height}px · 格距约 {cell}px',
    needImage: '请先在上方上传图片',
    needTarget: '请填写有效的目标宽度和高度（不超过原图尺寸）',
    done: '超级完美像素完成：{width} × {height}px',
    failed: '超级完美像素失败',
    errGrid: '未识别到稳定的像素格，请改用“指定目标分辨率”',
    errSize: '图片尺寸需在 2–4096px 之间',
    errTarget: '目标分辨率需在 1 和原图尺寸之间',
    errEmpty: '图片全部透明，没有可处理的像素',
    regionOnly: '仅处理上方框选的区域',
    credit: '说明：本功能参考开源 PixelSnap 网格吸附思路，在本地重新实现。',
  },
  en: {
    tab: 'Super Perfect Pixel',
    hint: 'Detect the pixel grid automatically for a single sprite, or set a target resolution for sheets with several characters or frames. The target fixes the cell pitch and outputs that exact size.',
    settings: 'Settings',
    sizeMode: 'Resolution mode',
    sizeAuto: 'Auto-detect',
    sizeTarget: 'Target resolution',
    targetWidth: 'Target width',
    targetHeight: 'Target height',
    targetHint: 'The grid is fixed by the target size and each cell takes its majority colour. Keep the source aspect ratio for the best result.',
    gridHint: 'Cell ≈ {size}px, output {width} × {height}px',
    colors: 'Colours',
    pendingColors: 'Colours changed to {colors}; reprocess to apply',
    pendingSize: 'Resolution settings changed; reprocess to apply',
    run: 'Run Super Perfect Pixel',
    reprocess: 'Reprocess',
    download: 'Download PNG',
    sendToFine: 'Open in fine editor',
    clear: 'Clear',
    result: 'Super Perfect Pixel result',
    resultEmpty: 'No result yet',
    processing: 'Processing…',
    resultMeta: '{width} × {height}px · cell ≈ {cell}px',
    needImage: 'Upload an image above first',
    needTarget: 'Enter a valid target width and height (not larger than the source)',
    done: 'Super Perfect Pixel done: {width} × {height}px',
    failed: 'Super Perfect Pixel failed',
    errGrid: 'No stable pixel grid was found; use Target resolution instead',
    errSize: 'Image sides must be between 2 and 4096px',
    errTarget: 'The target must be between 1 and the source size',
    errEmpty: 'The image is fully transparent',
    regionOnly: 'Only the region selected above is processed',
    credit: 'Note: follows the open-source PixelSnap grid-snapping idea, reimplemented locally.',
  },
  ja: {
    tab: 'スーパーパーフェクトピクセル',
    hint: '単体画像は画素格子を自動検出できます。複数キャラクターや複数フレームのシートは目標解像度を指定すると、格子間隔を固定して正確なサイズで出力します。',
    settings: '設定',
    sizeMode: '解像度モード',
    sizeAuto: '自動検出',
    sizeTarget: '目標解像度',
    targetWidth: '目標の幅',
    targetHeight: '目標の高さ',
    targetHint: '目標サイズで格子を固定し、各マスの多数色を出力します。元画像と同じ縦横比が最適です。',
    gridHint: 'マス約 {size}px、出力 {width} × {height}px',
    colors: '色数',
    pendingColors: '色数を {colors} に変更しました。再処理で反映されます',
    pendingSize: '解像度設定を変更しました。再処理で反映されます',
    run: 'スーパーパーフェクトピクセルを実行',
    reprocess: '再処理',
    download: 'PNG を保存',
    sendToFine: '精密編集へ送る',
    clear: 'クリア',
    result: 'スーパーパーフェクトピクセル結果',
    resultEmpty: '結果はまだありません',
    processing: '処理中…',
    resultMeta: '{width} × {height}px・マス約 {cell}px',
    needImage: '上で画像を追加してください',
    needTarget: '有効な目標の幅と高さを入力してください（元画像以下）',
    done: '完了：{width} × {height}px',
    failed: 'スーパーパーフェクトピクセルに失敗しました',
    errGrid: '安定した画素格子が見つかりません。目標解像度を使用してください',
    errSize: '画像の辺は 2～4096px にしてください',
    errTarget: '目標は 1 以上、元画像以下にしてください',
    errEmpty: '画像がすべて透明です',
    regionOnly: '上で選択した範囲のみ処理します',
    credit: '備考：オープンソースの PixelSnap の格子吸着の考え方を参考に、ローカルで再実装しています。',
  },
}
