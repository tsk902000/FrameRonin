import type { Lang } from '../../i18n/locales'

const en = {
  version: 'Result version',
  cutout: 'Cutout',
  original: 'Original background',
  versionHint: 'Both versions are kept. Edits in each version stay when you switch; downloads, Sheet Pro and "Use as reference" use the version shown.',
  loadingOriginal: 'Reading the original-background frames…',
  originalFailed: 'Could not read the original sheet: {error}',
  pick: 'Pick a frame…',
  pickTitle: 'Continue from a frame',
  pickHint: 'Choose any frame of any result as the new reference. Afterwards adjust the reference and the prompt, then generate again.',
  result: 'Result',
  frame: 'Frame {n}',
  frames: 'Frames',
  useFrame: 'Use this frame',
  noOriginal: 'This result has no separate original-background version.',
  loadFailed: 'Could not read these frames: {error}',
}

export type SequenceResultCopy = typeof en

const zh: SequenceResultCopy = {
  version: '成果版本',
  cutout: '透明版',
  original: '原背景版',
  versionHint: '两个版本都会保留，切换后各自的编辑仍在；下载、单图调整 Pro 和“用作参考图”使用当前显示的版本。',
  loadingOriginal: '正在读取原背景版的帧…',
  originalFailed: '无法读取原始图集：{error}',
  pick: '选择帧…',
  pickTitle: '从某一帧续接',
  pickHint: '选择任意成果中的任意一帧作为新的参考图。载入后可调整参考图和提示词，再次生成。',
  result: '成果',
  frame: '第 {n} 帧',
  frames: '帧',
  useFrame: '使用这一帧',
  noOriginal: '此成果没有单独的原背景版。',
  loadFailed: '无法读取这些帧：{error}',
}

const ja: SequenceResultCopy = {
  version: '結果のバージョン',
  cutout: '切り抜き版',
  original: '元背景版',
  versionHint: '両方のバージョンを保持します。切り替えてもそれぞれの編集は残ります。ダウンロード、シート調整 Pro、「参照画像として使う」は表示中のバージョンを使います。',
  loadingOriginal: '元背景版のコマを読み込んでいます…',
  originalFailed: '元のシートを読み込めません：{error}',
  pick: 'コマを選ぶ…',
  pickTitle: 'コマから続ける',
  pickHint: 'どの結果のどのコマでも新しい参照画像にできます。読み込んだ後に参照画像とプロンプトを調整して再生成してください。',
  result: '結果',
  frame: 'コマ {n}',
  frames: 'コマ',
  useFrame: 'このコマを使う',
  noOriginal: 'この結果には別の元背景版がありません。',
  loadFailed: 'これらのコマを読み込めません：{error}',
}

export const sequenceResultCopy: Record<Lang, SequenceResultCopy> = { en, zh, ja }
