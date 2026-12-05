/** Component-local strings for the Max viewer's Add eyes panel. */
import type { Lang } from '../../i18n/locales'
import type { EyeFacing } from '../../lib/maxEyes'

export interface MaxEyesCopy {
  toggle: string
  hint: string
  color: string
  size: string
  highlight: string
  line: string
  spacing: string
  nudgeX: string
  nudgeY: string
  summary: string
  facings: string
  facing: Record<EyeFacing, string>
  cell: string
  headFound: string
  headUnclear: string
  noHead: string
  cellEnabled: string
  left: string
  right: string
  up: string
  down: string
  resetCell: string
  apply: string
  applied: string
  undo: string
  pickCell: string
}

const en: MaxEyesCopy = {
  toggle: 'Add eyes',
  hint: 'Eyes follow each action\'s facing from the standard Max layout and the head found in each cell. Click a cell to check or nudge it; cells with an unclear head start without eyes.',
  color: 'Eye colour',
  size: 'Eye size',
  highlight: 'Highlight pixel',
  line: 'Eye line (% of head)',
  spacing: 'Eye spacing (% of head)',
  nudgeX: 'Move all eyes X',
  nudgeY: 'Move all eyes Y',
  summary: 'Eyes in {eyes} of {total} cells · {unclear} unclear heads',
  facings: 'Facing per action',
  facing: { front: 'Front (two eyes)', threeQuarter: '3/4 left (two eyes)', side: 'Profile left (one eye)', back: 'Back (no eyes)' },
  cell: 'Cell {row},{column} · {clip} · {facing}',
  headFound: 'Head found',
  headUnclear: 'Head unclear: check before applying',
  noHead: 'Empty cell',
  cellEnabled: 'Eyes in this cell',
  left: 'Move cell eyes left',
  right: 'Move cell eyes right',
  up: 'Move cell eyes up',
  down: 'Move cell eyes down',
  resetCell: 'Reset cell',
  apply: 'Apply eyes',
  applied: 'Eyes added: {n} pixels',
  undo: 'Undo ({n})',
  pickCell: 'Click a cell in the sheet to adjust it.',
}

const zh: MaxEyesCopy = {
  toggle: '添加眼睛',
  hint: '眼睛按标准 Max 布局中各动作的朝向和每格识别到的头部放置。点击格子可检查或微调；头部不明确的格子默认不加眼睛。',
  color: '眼睛颜色',
  size: '眼睛大小',
  highlight: '高光像素',
  line: '眼睛高度（头部 %）',
  spacing: '眼距（头部 %）',
  nudgeX: '整体移动 X',
  nudgeY: '整体移动 Y',
  summary: '{total} 格中 {eyes} 格加眼睛 · {unclear} 格头部不明确',
  facings: '各动作朝向',
  facing: { front: '正面（双眼）', threeQuarter: '左前 3/4（双眼）', side: '左侧面（单眼）', back: '背面（不加）' },
  cell: '格子 {row},{column} · {clip} · {facing}',
  headFound: '已识别头部',
  headUnclear: '头部不明确，应用前请检查',
  noHead: '空格子',
  cellEnabled: '此格加眼睛',
  left: '此格眼睛左移',
  right: '此格眼睛右移',
  up: '此格眼睛上移',
  down: '此格眼睛下移',
  resetCell: '重置此格',
  apply: '应用眼睛',
  applied: '已添加眼睛：{n} 个像素',
  undo: '撤销（{n}）',
  pickCell: '点击图集中的格子进行调整。',
}

const ja: MaxEyesCopy = {
  toggle: '目を追加',
  hint: '標準 Max 配置の各アクションの向きと、各マスで見つけた頭の位置に合わせて目を置きます。マスをクリックすると確認・微調整できます。頭が不明確なマスは初期状態で目を付けません。',
  color: '目の色',
  size: '目のサイズ',
  highlight: 'ハイライト',
  line: '目の高さ（頭の %）',
  spacing: '目の間隔（頭の %）',
  nudgeX: '全体を X 方向に移動',
  nudgeY: '全体を Y 方向に移動',
  summary: '{total} マス中 {eyes} マスに目 · 頭が不明確 {unclear} マス',
  facings: 'アクションごとの向き',
  facing: { front: '正面（両目）', threeQuarter: '左斜め前（両目）', side: '左横顔（片目）', back: '背面（なし）' },
  cell: 'マス {row},{column} · {clip} · {facing}',
  headFound: '頭を検出',
  headUnclear: '頭が不明確です。適用前に確認してください',
  noHead: '空のマス',
  cellEnabled: 'このマスに目を付ける',
  left: 'このマスの目を左へ',
  right: 'このマスの目を右へ',
  up: 'このマスの目を上へ',
  down: 'このマスの目を下へ',
  resetCell: 'このマスをリセット',
  apply: '目を適用',
  applied: '目を追加しました：{n} ピクセル',
  undo: '元に戻す（{n}）',
  pickCell: 'シートのマスをクリックして調整します。',
}

export const maxEyesCopy: Record<Lang, MaxEyesCopy> = { en, zh, ja }
