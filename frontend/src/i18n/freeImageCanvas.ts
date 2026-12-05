import type { Lang } from './locales'

const strings = {
  freeImageTitle: ['自由生图', 'Free Image Canvas', '自由画像キャンバス'],
  freeImageIntro: ['导入或生成图片，在画布上分支处理并保存。', 'Import or generate images, branch edits, and save your canvas.', '画像を読み込み・生成し、編集を分岐して保存します。'],
  import: ['上传图片', 'Import images', '画像を読み込む'],
  save: ['保存画布', 'Save canvas', 'キャンバスを保存'],
  load: ['打开画布', 'Open canvas', 'キャンバスを開く'],
  prompt: ['画面描述', 'Image description', '画像の説明'],
  content: ['参考', 'Content reference', '内容の参照'],
  style: ['风格参考', 'Style reference', 'スタイル参照'],
  process: ['蓝图处理', 'Process image', '画像を加工'],
  dialog: ['蓝图节点处理', 'Processing nodes', '加工ノード'],
  run: ['开始处理', 'Apply chain', '加工を開始'],
  crop: ['裁切', 'Crop', '切り抜き'],
  perfectPixel: ['完美像素', 'Perfect Pixel', 'パーフェクトピクセル'],
  colorQuantize: ['颜色量化', 'Color quantization', '減色'],
  matteContiguous: ['去背（连通域）', 'Remove connected background', '連続した背景を削除'],
  colors: ['目标色数', 'Palette colors', '色数'],
  tolerance: ['去背容差', 'Background tolerance', '背景の許容差'],
  margin: ['裁切：各边像素', 'Crop margin on each edge', '切り抜き幅（各辺）'],
  resize: ['缩放', 'Resize', 'サイズ変更'],
  width: ['缩放：目标宽度', 'Resize width', '出力幅'],
  height: ['缩放：目标高度', 'Resize height', '出力高さ'],
  card: ['图片卡片', 'Image card', '画像カード'],
  from: ['来源', 'From', '元画像'],
  noGrid: ['未检测到像素网格。请移除完美像素节点后重试。', 'Could not detect a pixel grid. Remove Perfect Pixel and retry.', 'ピクセルグリッドを検出できません。パーフェクトピクセルを外して再試行してください。'],
  failed: ['操作失败', 'Operation failed', '操作に失敗しました'],
  generate: ['生成图片', 'Generate image', '画像を生成'],
  refStyle: ['参考风格生图', 'Generate with style reference', 'スタイルを参照して生成'],
  promptLimit: ['描述与参考图说明合计最多 4000 个字符。请缩短描述。', 'Shorten the description so it fits within 4,000 characters including reference instructions.', '参照画像の指示を含めて4,000文字に収まるよう説明を短くしてください。'],
  cancel: ['取消', 'Cancel', 'キャンセル'],
} as const
export function canvasText(lang: Lang, key: keyof typeof strings) {
  return strings[key][{ zh: 0, en: 1, ja: 2 }[lang]]
}
