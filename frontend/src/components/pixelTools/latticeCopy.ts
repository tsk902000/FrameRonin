import type { Lang } from '../../i18n/locales'

export interface LatticeCopy {
  algorithm: string
  classic: string
  lattice: string
  binaryAlpha: string
  binaryAlphaHint: string
  hint: string
  mode: string
  modeAuto: string
  modeGrid: string
  rows: string
  cols: string
  perRow: string
  background: string
  bgAuto: string
  bgWhite: string
  bgGreen: string
  detect: string
  previewLayout: string
  detecting: string
  regionsTitle: string
  regionCount: string
  editHint: string
  merge: string
  splitX: string
  splitY: string
  remove: string
  overlap: string
  boxX: string
  boxY: string
  boxW: string
  boxH: string
  seamTitle: string
  seamHint: string
  seamsAdjusted: string
  verticalLine: string
  horizontalLine: string
  seamConsent: string
  reconstruct: string
  progress: string
  cancel: string
  cancelled: string
  reviewTitle: string
  reviewFrames: string
  guide: string
  guideHint: string
  previewGuide: string
  result: string
  decoded: string
  padded: string
  assisted: string
  empty: string
  resultHint: string
  download: string
  sendToFine: string
  useClassic: string
  needImage: string
  done: string
  errors: Record<string, string>
}

export const latticeCopy: Record<Lang, LatticeCopy> = {
  zh: {
    algorithm: '处理算法', classic: '经典算法', lattice: '新版逐帧恢复',
    binaryAlpha: '完美像素后处理：Alpha 两值化', binaryAlphaHint: '输出透明度只保留全透明或不透明（阈值 128）。',
    hint: '逐帧恢复：去掉透明、白色或绿色背景后，按原始分辨率为每一帧单独重建像素格，再统一补边成一张序列图。',
    mode: '分帧方式', modeAuto: '自动识别角色范围', modeGrid: '按行列分帧', rows: '分帧行数', cols: '分帧列数', perRow: '输出每行帧数',
    background: '原图背景', bgAuto: '自动识别', bgWhite: '白色', bgGreen: '绿色',
    detect: '识别角色范围', previewLayout: '预览分帧', detecting: '正在识别…',
    regionsTitle: '识别框（编号即输出顺序）', regionCount: '识别范围数：{count}',
    editHint: '点击框可选中或取消；选中多个可合并，选中一个可修改坐标或拆分。武器、特效可合并到角色，粘连角色可拆开。',
    merge: '合并选中', splitX: '左右拆分', splitY: '上下拆分', remove: '移除选中', overlap: '有框重叠或超出图片，请调整后再继续。',
    boxX: '左', boxY: '上', boxW: '宽', boxH: '高',
    seamTitle: '分帧预览', seamHint: '部分分割线可能穿过角色（红色粗线）。请调整坐标并确认后再继续。',
    seamsAdjusted: '分割线已吸附到附近的空隙。', verticalLine: '竖线 {n}', horizontalLine: '横线 {n}',
    seamConsent: '已检查分割线，按当前预览继续',
    reconstruct: '逐帧恢复', progress: '正在恢复帧 {done}/{total}', cancel: '取消处理', cancelled: '已取消处理',
    reviewTitle: '部分帧没有可靠的像素格，可填写辅助格距后重新预览', reviewFrames: '需要辅助的帧：{frames}',
    guide: '辅助格距（源图像素）', guideHint: '已按清晰帧推测填写建议值（如有）。只作用于无法可靠识别的帧。',
    previewGuide: '按当前设置预览',
    result: '逐帧恢复结果', decoded: '恢复尺寸（按帧顺序）', padded: '统一补边尺寸：{width} × {height}px',
    assisted: '已辅助恢复的帧（请检查细节）：{frames}', empty: '保留为透明的空白帧：{frames}',
    resultHint: '各帧只补透明边、不拉伸；补边不会对齐脚底或动画锚点。',
    download: '下载 PNG', sendToFine: '发送到精细处理', useClassic: '切换经典算法',
    needImage: '请先在上方上传图片', done: '已恢复 {count} 帧',
    errors: {
      ERR_LATTICE_SIZE: '图片或输出尺寸超出处理范围，请框选较小区域。',
      ERR_LATTICE_LAYOUT: '行列数需在 1–16，总帧数不超过 64，且单帧不能太小。',
      ERR_LATTICE_BACKGROUND: '没有识别到透明、白色或绿色背景，请选择正确的原图背景。',
      ERR_LATTICE_GRID: '没有找到可恢复的角色像素，请检查背景设置或框选范围，或改用经典算法。',
      ERR_LATTICE_REGIONS: '识别范围过多或无效，请调整背景、框选范围或改用按行列分帧。',
    },
  },
  en: {
    algorithm: 'Algorithm', classic: 'Classic', lattice: 'Frame-by-frame reconstruction',
    binaryAlpha: 'Perfect Pixel post-process: binary alpha', binaryAlphaHint: 'Output alpha is only fully transparent or opaque (threshold 128).',
    hint: 'Frame-by-frame: removes a transparent, white or green background, rebuilds each frame on its own pixel grid at the original resolution, then pads the frames into one sheet.',
    mode: 'Frame detection', modeAuto: 'Detect character bounds', modeGrid: 'Split by rows/columns', rows: 'Frame rows', cols: 'Frame columns', perRow: 'Output frames per row',
    background: 'Source background', bgAuto: 'Auto', bgWhite: 'White', bgGreen: 'Green',
    detect: 'Detect character bounds', previewLayout: 'Preview frame layout', detecting: 'Detecting…',
    regionsTitle: 'Detected boxes (numbers are output order)', regionCount: 'Detected regions: {count}',
    editHint: 'Click boxes to select or deselect. Merge several boxes, or edit or split a single one. Join weapons and effects to their character, split characters that touch.',
    merge: 'Merge selected', splitX: 'Split left/right', splitY: 'Split top/bottom', remove: 'Remove selected', overlap: 'Boxes overlap or leave the image. Adjust them before continuing.',
    boxX: 'X', boxY: 'Y', boxW: 'Width', boxH: 'Height',
    seamTitle: 'Frame layout preview', seamHint: 'Some cuts may cross artwork (thick red lines). Adjust the coordinates and confirm before continuing.',
    seamsAdjusted: 'Cuts were moved to nearby empty gutters.', verticalLine: 'Vertical cut {n}', horizontalLine: 'Horizontal cut {n}',
    seamConsent: 'I checked the cuts; use this layout',
    reconstruct: 'Reconstruct frames', progress: 'Reconstructing frame {done}/{total}', cancel: 'Cancel', cancelled: 'Processing cancelled',
    reviewTitle: 'Some frames have no reliable pixel grid. Enter a guide spacing and preview again.', reviewFrames: 'Frames needing guidance: {frames}',
    guide: 'Guide spacing (source pixels)', guideHint: 'Prefilled from the clear frames when possible. Only frames without a reliable grid use it.',
    previewGuide: 'Preview with these settings',
    result: 'Reconstructed frames', decoded: 'Decoded sizes (frame order)', padded: 'Padded frame size: {width} × {height}px',
    assisted: 'Assisted frames (check details): {frames}', empty: 'Blank frames kept transparent: {frames}',
    resultHint: 'Frames are padded with transparency, never stretched. Padding does not align feet or animation pivots.',
    download: 'Download PNG', sendToFine: 'Open in fine editor', useClassic: 'Switch to Classic',
    needImage: 'Upload an image above first', done: 'Reconstructed {count} frames',
    errors: {
      ERR_LATTICE_SIZE: 'The image or output is too large. Select a smaller area.',
      ERR_LATTICE_LAYOUT: 'Use 1–16 rows and columns, at most 64 frames, and frames that are not too small.',
      ERR_LATTICE_BACKGROUND: 'No transparent, white or green background was found. Choose the source background.',
      ERR_LATTICE_GRID: 'No recoverable character pixels were found. Check the background or selection, or use Classic.',
      ERR_LATTICE_REGIONS: 'Too many or invalid regions. Adjust the background or selection, or split by rows/columns.',
    },
  },
  ja: {
    algorithm: '処理方式', classic: '従来方式', lattice: 'フレーム別復元',
    binaryAlpha: 'パーフェクトピクセル後処理：Alpha 二値化', binaryAlphaHint: '出力の透明度を完全透明か不透明のみにします（しきい値 128）。',
    hint: 'フレーム別復元：透明・白・緑の背景を除去し、元の解像度のまま各フレームの画素格子を個別に再構築して、1枚のシートに余白付きでまとめます。',
    mode: '分割方式', modeAuto: 'キャラクター範囲を自動検出', modeGrid: '行列で分割', rows: '分割行数', cols: '分割列数', perRow: '1行あたりの出力フレーム数',
    background: '元画像の背景', bgAuto: '自動判定', bgWhite: '白', bgGreen: '緑',
    detect: 'キャラクター範囲を検出', previewLayout: '分割をプレビュー', detecting: '検出中…',
    regionsTitle: '検出枠（番号は出力順）', regionCount: '検出数：{count}',
    editHint: '枠をクリックで選択／解除。複数選択で結合、1つ選択で座標の編集や分割ができます。武器やエフェクトは結合、接したキャラクターは分割してください。',
    merge: '選択を結合', splitX: '左右に分割', splitY: '上下に分割', remove: '選択を削除', overlap: '枠が重なっているか画像外です。調整してください。',
    boxX: '左', boxY: '上', boxW: '幅', boxH: '高さ',
    seamTitle: '分割プレビュー', seamHint: '一部の分割線がキャラクターを横切る可能性があります（太い赤線）。座標を調整し、確認してから続けてください。',
    seamsAdjusted: '分割線を近くの余白に合わせました。', verticalLine: '縦線 {n}', horizontalLine: '横線 {n}',
    seamConsent: '分割線を確認しました。この配置で続ける',
    reconstruct: 'フレームを復元', progress: 'フレーム復元中 {done}/{total}', cancel: 'キャンセル', cancelled: '処理をキャンセルしました',
    reviewTitle: '信頼できる格子がないフレームがあります。補助格子間隔を入力して再プレビューしてください。', reviewFrames: '補助が必要なフレーム：{frames}',
    guide: '補助格子間隔（元画像の画素）', guideHint: '明確なフレームから推定した値を入力済みです。格子を判定できないフレームのみに使います。',
    previewGuide: 'この設定でプレビュー',
    result: 'フレーム復元結果', decoded: '復元サイズ（フレーム順）', padded: '余白追加後のサイズ：{width} × {height}px',
    assisted: '補助したフレーム（細部を確認）：{frames}', empty: '透明で保持した空白フレーム：{frames}',
    resultHint: '透明な余白を追加するだけで引き伸ばしません。足元やアニメーションの基点は揃いません。',
    download: 'PNG を保存', sendToFine: '精密編集へ送る', useClassic: '従来方式に切替',
    needImage: '上で画像を追加してください', done: '{count} フレームを復元しました',
    errors: {
      ERR_LATTICE_SIZE: '画像または出力が大きすぎます。範囲を小さくしてください。',
      ERR_LATTICE_LAYOUT: '行・列は 1～16、合計 64 フレーム以内で、小さすぎないようにしてください。',
      ERR_LATTICE_BACKGROUND: '透明・白・緑の背景を判定できません。元画像の背景を選択してください。',
      ERR_LATTICE_GRID: '復元できるキャラクターの画素がありません。背景や範囲を確認するか従来方式を使用してください。',
      ERR_LATTICE_REGIONS: '検出範囲が多すぎるか無効です。背景や範囲を調整するか行列分割を使用してください。',
    },
  },
}
