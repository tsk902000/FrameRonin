import type { Lang } from '../../i18n/locales'

export interface PaletteMatchCopy {
  tab: string
  hint: string
  templateTitle: string
  targetTitle: string
  templateUpload: string
  targetUpload: string
  formats: string
  typeError: string
  sizeError: string
  run: string
  download: string
  clear: string
  sendToFine: string
  viewTemplate: string
  viewTarget: string
  viewOutput: string
  outputPalette: string
  statsTemplate: string
  statsTarget: string
  statsOutput: string
  statsAligned: string
  yes: string
  no: string
  more: string
  needImages: string
  done: string
  failed: string
  errEmpty: string
  errTooMany: string
  errTooLarge: string
  errDecode: string
}

export const paletteMatchCopy: Record<Lang, PaletteMatchCopy> = {
  zh: {
    tab: '色表对标',
    hint: '把 AI 生成的像素图统一到手绘原图的色表：先提取模板中所有不透明颜色，再按 LAB 感知距离把待修改图片的每个像素换成最接近的模板色，透明度保持不变。',
    templateTitle: '模板像素画（手绘原图）',
    targetTitle: '待修改像素画（AI 生成）',
    templateUpload: '拖入或点击上传模板',
    targetUpload: '拖入或点击上传待修改图',
    formats: 'PNG / JPG / JFIF / WebP / BMP / GIF，单张不超过 30MB',
    typeError: '请上传 PNG、JPG、JFIF、WebP、BMP 或 GIF 图片',
    sizeError: '图片不能超过 30MB',
    run: '统一色表',
    download: '下载 PNG',
    clear: '清除',
    sendToFine: '发送到精细处理',
    viewTemplate: '模板',
    viewTarget: '待修改原图',
    viewOutput: '统一后',
    outputPalette: '输出色表',
    statsTemplate: '模板色数',
    statsTarget: '原图色数',
    statsOutput: '输出色数',
    statsAligned: '色表一致',
    yes: '是',
    no: '否',
    more: '+{count} 色',
    needImages: '请先上传模板和待修改图片',
    done: '完成：输出共 {count} 种颜色',
    failed: '色表统一失败',
    errEmpty: '模板没有可提取的不透明颜色',
    errTooMany: '模板颜色过多（超过 1024 色），请使用像素画模板',
    errTooLarge: '图片尺寸过大（上限 4096×4096）',
    errDecode: '图片无法读取',
  },
  en: {
    tab: 'Palette match',
    hint: 'Bring an AI sprite onto the palette of a hand-drawn original. Every opaque template colour is collected, then each target pixel is replaced by the nearest template colour in LAB space. Alpha is left unchanged.',
    templateTitle: 'Template (hand-drawn original)',
    targetTitle: 'Target (AI-generated sprite)',
    templateUpload: 'Drop or click to add the template',
    targetUpload: 'Drop or click to add the target',
    formats: 'PNG / JPG / JFIF / WebP / BMP / GIF, up to 30MB each',
    typeError: 'Use a PNG, JPG, JFIF, WebP, BMP or GIF image',
    sizeError: 'Images must be 30MB or smaller',
    run: 'Match palette',
    download: 'Download PNG',
    clear: 'Clear',
    sendToFine: 'Open in fine editor',
    viewTemplate: 'Template',
    viewTarget: 'Target',
    viewOutput: 'Output',
    outputPalette: 'Output palette',
    statsTemplate: 'Template colours',
    statsTarget: 'Target colours',
    statsOutput: 'Output colours',
    statsAligned: 'Palette aligned',
    yes: 'Yes',
    no: 'No',
    more: '+{count} more',
    needImages: 'Add both a template and a target first',
    done: 'Done: the output uses {count} colours',
    failed: 'Palette match failed',
    errEmpty: 'The template has no opaque colours',
    errTooMany: 'The template has more than 1024 colours; use pixel art as the template',
    errTooLarge: 'Image is too large (limit 4096×4096)',
    errDecode: 'The image could not be read',
  },
  ja: {
    tab: 'パレット照合',
    hint: 'AI 生成のドット絵を手描き原画の色表にそろえます。テンプレートの不透明色をすべて取り出し、対象画像の各画素を LAB 距離で最も近い色に置き換えます。透明度はそのままです。',
    templateTitle: 'テンプレート（手描き原画）',
    targetTitle: '対象（AI 生成画像）',
    templateUpload: 'テンプレートをドロップまたはクリック',
    targetUpload: '対象画像をドロップまたはクリック',
    formats: 'PNG / JPG / JFIF / WebP / BMP / GIF、各 30MB まで',
    typeError: 'PNG・JPG・JFIF・WebP・BMP・GIF 画像を使用してください',
    sizeError: '画像は 30MB 以下にしてください',
    run: '色表をそろえる',
    download: 'PNG を保存',
    clear: 'クリア',
    sendToFine: '精密編集へ送る',
    viewTemplate: 'テンプレート',
    viewTarget: '対象',
    viewOutput: '出力',
    outputPalette: '出力色表',
    statsTemplate: 'テンプレート色数',
    statsTarget: '対象の色数',
    statsOutput: '出力色数',
    statsAligned: '色表一致',
    yes: 'はい',
    no: 'いいえ',
    more: '+{count} 色',
    needImages: 'テンプレートと対象画像を先に追加してください',
    done: '完了：出力は {count} 色です',
    failed: 'パレット照合に失敗しました',
    errEmpty: 'テンプレートに不透明な色がありません',
    errTooMany: 'テンプレートの色が 1024 色を超えています。ドット絵を使用してください',
    errTooLarge: '画像が大きすぎます（上限 4096×4096）',
    errDecode: '画像を読み込めません',
  },
}
