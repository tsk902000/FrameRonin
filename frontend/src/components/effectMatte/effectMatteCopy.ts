import type { Lang } from '../../i18n/locales'
import type { EffectBackground } from '../../lib/effectMatte'

export interface EffectMatteCopy {
  title: string
  hint: string
  backgrounds: Record<Exclude<EffectBackground, 'custom'>, string>
  custom: string
  reset: string
  backgroundHint: string
  pickHint: string
  keyColor: string
  sampleFailed: string
  modelColor: string
  modelSmoke: string
  colorHint: string
  smokeHint: string
  blackHint: string
  colorTolerance: string
  blackPoint: string
  whitePoint: string
  density: string
  despill: string
  viewResult: string
  viewAlpha: string
  checker: string
  checkBlack: string
  checkWhite: string
  previewHint: string
  source: string
  result: string
  download: string
  stash: string
  stashed: string
  loading: string
  loadFailed: string
}

export const effectMatteCopy: Record<Lang, EffectMatteCopy> = {
  zh: {
    title: '半透明特效',
    hint: '用于纯色背景上的光效、火焰、烟雾和薄纱：按底色估算连续透明度并去除背景混色，下载结果始终是带透明度的彩色 PNG。',
    backgrounds: { black: '黑底', white: '白底', green: '绿底', blue: '蓝底', magenta: '洋红底' },
    custom: '取色底', reset: '重置参数',
    backgroundHint: '选择原图的底色会从图片边缘自动取样并重置参数；也可以点击原图空白处取色。仍有残留时略提高底色容差（会损失微弱光晕）。',
    pickHint: '点击原图取底色', keyColor: '底色', sampleFailed: '没有在图片边缘找到这种底色，已使用标准色值，请点击原图取色确认。',
    modelColor: '彩色光效', modelSmoke: '烟雾／薄纱',
    colorHint: '尽量保留弱光和彩色渐变。单张图片只能估算透明度，和底色相同的颜色无法区分。',
    smokeHint: '适合绿幕、蓝幕上的灰白烟雾和薄纱，按明暗层次估算透明度；彩色火焰请用彩色光效。',
    blackHint: '黑底无需取色：亮度直接转为透明度并补偿光效颜色，适合闪光、火焰、能量特效（与加法叠加效果可能略有不同）。',
    colorTolerance: '底色容差', blackPoint: '背景清理', whitePoint: '不透明白点', density: '透明度浓度', despill: '残余溢色抑制',
    viewResult: '彩色结果', viewAlpha: 'Alpha 蒙版', checker: '棋盘格', checkBlack: '黑底检查', checkWhite: '白底检查',
    previewHint: '蒙版中的灰色代表半透明。背景清理越高越会丢失弱光；浓度越大越不透明。',
    source: '原图', result: '特效抠图结果', download: '下载透明 PNG', stash: '发送到暂存', stashed: '已发送到暂存',
    loading: '正在读取图片…', loadFailed: '图片读取失败',
  },
  en: {
    title: 'Translucent FX',
    hint: 'For glow, fire, smoke and gauze on a solid background: estimates continuous alpha from the background colour and removes its colour mix. Downloads are always colour PNGs with transparency.',
    backgrounds: { black: 'Black screen', white: 'White screen', green: 'Green screen', blue: 'Blue screen', magenta: 'Magenta screen' },
    custom: 'Sampled', reset: 'Reset',
    backgroundHint: 'Choosing the source background samples it from the image border and resets the settings. You can also click an empty area of the source. If residue remains, raise the tolerance slightly (faint glow will fade).',
    pickHint: 'Click the source to sample the background', keyColor: 'Background', sampleFailed: 'That background was not found on the image border, so the standard colour is used. Click the source to sample it.',
    modelColor: 'Coloured glow', modelSmoke: 'Smoke / veil',
    colorHint: 'Keeps faint light and colour gradients. Alpha from a single image is an estimate; colours equal to the background cannot be separated.',
    smokeHint: 'For neutral smoke and gray or white veils on green or blue screens; alpha follows their light and shade. Use Coloured glow for coloured flames.',
    blackHint: 'No sampling needed: brightness becomes alpha and glow colours are compensated. Good for flashes, fire and energy effects (may differ slightly from additive blending).',
    colorTolerance: 'Screen tolerance', blackPoint: 'Background cleanup', whitePoint: 'Opaque white point', density: 'Alpha density', despill: 'Residual despill',
    viewResult: 'Colour result', viewAlpha: 'Alpha mask', checker: 'Checker', checkBlack: 'Check on black', checkWhite: 'Check on white',
    previewHint: 'Gray in the mask means translucent. More cleanup removes faint light; higher density is more opaque.',
    source: 'Source', result: 'Effect matte result', download: 'Download transparent PNG', stash: 'Send to stash', stashed: 'Sent to stash',
    loading: 'Reading image…', loadFailed: 'The image could not be read',
  },
  ja: {
    title: '半透明エフェクト',
    hint: '単色背景の光・炎・煙・薄布向け。背景色から連続した透明度を推定し、背景の色混ざりを除去します。保存は常に透明付きカラー PNG です。',
    backgrounds: { black: '黒背景', white: '白背景', green: '緑背景', blue: '青背景', magenta: 'マゼンタ背景' },
    custom: '取得色', reset: 'リセット',
    backgroundHint: '元画像の背景を選ぶと画像の縁から色を取得し、設定をリセットします。元画像の空白部分をクリックして取得することもできます。残りがある場合は許容値を少し上げてください（弱い光は薄くなります）。',
    pickHint: '元画像をクリックして背景色を取得', keyColor: '背景色', sampleFailed: '画像の縁にその背景色が見つからないため標準色を使用しました。元画像をクリックして取得してください。',
    modelColor: 'カラー発光', modelSmoke: '煙／薄布',
    colorHint: '弱い光やカラーグラデーションを保持します。単一画像の透明度は推定値で、背景と同じ色は分離できません。',
    smokeHint: '緑・青背景上のグレーの煙や白い薄布向け。明暗から透明度を推定します。色付きの炎はカラー発光を使用してください。',
    blackHint: '色の取得は不要です。明るさを透明度にし、発光色を補正します。閃光・炎・エネルギー表現向け（加算合成とは少し異なる場合があります）。',
    colorTolerance: '背景色の許容値', blackPoint: '背景クリーンアップ', whitePoint: '不透明ホワイトポイント', density: '透明度の濃さ', despill: '残留色かぶり除去',
    viewResult: 'カラー結果', viewAlpha: 'Alpha マスク', checker: 'チェッカー', checkBlack: '黒背景で確認', checkWhite: '白背景で確認',
    previewHint: 'マスクのグレーは半透明です。クリーンアップを上げると弱い光が消え、濃さを上げると不透明になります。',
    source: '元画像', result: 'エフェクト切り抜き結果', download: '透明 PNG を保存', stash: '一時保存へ送る', stashed: '一時保存に送りました',
    loading: '画像を読み込み中…', loadFailed: '画像を読み込めません',
  },
}
