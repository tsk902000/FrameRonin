import type { Lang } from '../../i18n/locales'

export type SimpleCropCopy = Record<string, string>

export const simpleCropCopy: Record<Lang, SimpleCropCopy> = {
  zh: {
    hint: '上传单张图片后自动适配预览区。', upload: '点击或拖拽一张 PNG / JPEG / WebP 到此处',
    left: '左', top: '上', right: '右', bottom: '下',
    edgeHint: '四边为像素量：正数裁掉该侧，负数在该侧增加透明边。', box: '选框模式',
    full: '铺满全图', tight: '按不透明区', lock: '固定裁切大小', lockW: '选框宽', lockH: '选框高',
    apply: '应用裁切并预览', download: '下载', fine: '发送到精细修图', result: '裁切结果预览',
    output: '输出 {w} × {h} px', source: '原图 {w} × {h} px', invalid: '边缘设置无效：不能裁穿图片。',
    tooLarge: '扩边后输出过大：每边最多 16384 像素、总计 3200 万像素。', notInteger: '边缘值必须是整数。',
    noOpaque: '没有不透明像素，请改用铺满全图或手动选框。', readFailed: '读取图片失败（最多 40 MB、4000 万像素）。',
    done: '已生成裁切结果', failed: '裁切失败', preview: '裁切预览',
  },
  en: {
    hint: 'Open one image; it fits the preview area automatically.', upload: 'Click or drag one PNG / JPEG / WebP here',
    left: 'Left', top: 'Top', right: 'Right', bottom: 'Bottom',
    edgeHint: 'Pixels per edge: positive trims that side, negative adds transparent padding.', box: 'Selection box',
    full: 'Full image', tight: 'Tight (opaque)', lock: 'Fixed box size', lockW: 'Box width', lockH: 'Box height',
    apply: 'Apply & preview', download: 'Download', fine: 'Send to fine editor', result: 'Cropped preview',
    output: 'Output {w} × {h} px', source: 'Source {w} × {h} px', invalid: 'Invalid edges: the crop cannot cut through the whole image.',
    tooLarge: 'Padded output too large: at most 16384 px per side and 32 MP.', notInteger: 'Edge values must be whole pixels.',
    noOpaque: 'No opaque pixels. Use Full image or draw the box by hand.', readFailed: 'Could not read the image (max 40 MB and 40 MP).',
    done: 'Crop ready', failed: 'Crop failed', preview: 'Crop preview',
  },
  ja: {
    hint: '画像を1枚開くとプレビュー領域に自動で合わせます。', upload: 'PNG / JPEG / WebP を1枚クリックまたはドラッグ',
    left: '左', top: '上', right: '右', bottom: '下',
    edgeHint: '各辺のピクセル数：正の値はその辺を切り取り、負の値は透明な余白を追加します。', box: '選択枠モード',
    full: '画像全体', tight: '不透明部分に合わせる', lock: '枠サイズを固定', lockW: '枠の幅', lockH: '枠の高さ',
    apply: '適用してプレビュー', download: 'ダウンロード', fine: '精細編集へ送る', result: 'トリミング結果',
    output: '出力 {w} × {h} px', source: '元画像 {w} × {h} px', invalid: '辺の値が無効です：画像全体を切り抜くことはできません。',
    tooLarge: '余白追加後の出力が大きすぎます（各辺 16384 px、合計 3200 万画素まで）。', notInteger: '辺の値は整数で指定してください。',
    noOpaque: '不透明なピクセルがありません。画像全体を使うか枠を手動で指定してください。', readFailed: '画像を読み込めませんでした（最大 40 MB・4000 万画素）。',
    done: 'トリミング結果を作成しました', failed: 'トリミングに失敗しました', preview: 'トリミングプレビュー',
  },
}

export function fillCropCopy(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

const CROP_CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

export const CROP_PREVIEW_FRAME: React.CSSProperties = {
  display: 'inline-block', alignSelf: 'flex-start', maxWidth: '100%', padding: 8, background: CROP_CHECKER, borderRadius: 8, border: '1px solid #9a8b78',
}

/** Scale so small sprites grow and large sheets shrink to a comfortable preview. */
export function cropPreviewWidth(width: number, height: number): number {
  const scale = Math.min(8, 960 / width, 620 / height)
  return Math.max(1, Math.round(width * scale))
}
