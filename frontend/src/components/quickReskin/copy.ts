/** Component-local Quick Reskin strings for the mode, draw, history and local-source controls. */
import type { BigPixelTier, ReskinAa, ReskinCutout, ReskinMode, ReskinSubject } from '../../lib/reskinOptions'
import type { ReskinWarningKind } from '../../lib/reskinQuality'
import type { LocalResultKind } from '../../lib/reskinLocalSources'

export type ReskinLang = 'en' | 'zh' | 'ja'

export interface ReskinCopy {
  mode: string
  modes: Record<ReskinMode, string>
  modeHelp: Record<ReskinMode, string>
  subject: string
  subjects: Record<ReskinSubject, string>
  examples: Record<ReskinSubject, string>
  scale: string
  scaleDefault: string
  aa: string
  aaOptions: Record<ReskinAa, string>
  bigPixel: string
  bigPixelTier: string
  tiers: Record<BigPixelTier, string>
  bigPixelHelp: string
  margin: string
  cutout: string
  cutouts: Record<ReskinCutout, string>
  draws: string
  resampled: string
  pages: (count: number) => string
  generatePage: (page: number, total: number) => string
  pagesDone: (done: number, total: number) => string
  checks: string
  warnings: Record<ReskinWarningKind, string>
  drawTab: (n: number) => string
  completed: (done: number, total: number) => string
  downloadDraw: string
  downloadAll: string
  rawDraw: (n: number) => string
  pageOriginal: (n: number) => string
  cleanup: string
  restore: string
  history: string
  historyHelp: string
  historyEmpty: string
  historyOpen: string
  historyDelete: string
  historyClear: string
  historySummary: (sources: number, draws: number) => string
  historyOpened: string
  local: string
  localKind: string
  localKinds: Record<LocalResultKind, string>
  localFile: string
  localHelp: string
  columns: string
  rows: string
  cellLimit: (limit: number) => string
  recoverySinglePage: string
}

export const reskinCopy: Record<ReskinLang, ReskinCopy> = {
  en: {
    mode: 'Reskin mode',
    modes: { pixel: 'Pixel reskin (default)', realistic: 'Pixel → HD', complex: 'Complex → HD' },
    modeHelp: {
      pixel: 'Frames up to 64 × 64 px; the result keeps the source size.',
      realistic: 'Frames up to 64 × 64 px rendered at 4× with smooth shading. Tall sheets are split into pages. Each page is limited to 4096 px / 16 MP and each finished source sheet to 16384 px / 32 MP.',
      complex: 'Frames up to 256 × 256 px at the chosen scale. Tall sheets are split into pages, one request each. Each page is limited to 4096 px / 16 MP and each finished source sheet to 16384 px / 32 MP.',
    },
    subject: 'Reskin subject',
    subjects: { humanoid: 'Humanoid', weapon: 'Weapon sequence', ui: 'UI elements', 'non-humanoid': 'Other non-humanoid' },
    examples: {
      humanoid: 'e.g. a desert ranger with a sand-coloured hood and copper bracers',
      weapon: 'e.g. turn the blade into dark obsidian with a violet edge glow',
      ui: 'e.g. lacquered wood panels with jade buttons and brass corners',
      'non-humanoid': 'e.g. turn the beetle into a moss-covered stone golem beetle',
    },
    scale: 'Output scale', scaleDefault: '(default)', aa: 'AA',
    aaOptions: { none: 'No AA', 'direct-aa': 'direct-aa', 'direct-aa-sharpen': 'direct-aa-sharpen' },
    bigPixel: 'Big pixel', bigPixelTier: 'Big-pixel tier',
    tiers: { auto: 'Automatic', X1: 'X1', X2: 'X2', X3: 'X3' },
    bigPixelHelp: 'Renders chunky upscaled pixel art and snaps it to a clean grid with hard alpha. GIF sources keep their timing.',
    margin: 'Frame margin (px)',
    cutout: 'Background removal',
    cutouts: { exact: 'Exact colour everywhere', connected: 'Connected to cell edges', keep: 'Keep generated colour' },
    draws: 'Synchronized draws',
    resampled: 'Generated page resampled to the output size',
    pages: count => `${count} pages · one request per page`,
    generatePage: (page, total) => `Generate page ${page} of ${total}`,
    pagesDone: (done, total) => `Pages received: ${done}/${total}`,
    checks: 'Input checks',
    warnings: {
      frameSize: 'Frames are wider or taller than 128 px',
      blur: 'Frames may be blurry or have soft edges',
      background: 'The background may not have been removed',
    },
    drawTab: n => `Draw ${n}`,
    completed: (done, total) => `Completed ${done}/${total}`,
    downloadDraw: 'Download this draw (ZIP)', downloadAll: 'Download all draws (ZIP)',
    rawDraw: n => `Raw image ${n}`, pageOriginal: n => `Page ${n} original`,
    cleanup: 'Edge cleanup', restore: 'Restore before cleanup',
    history: 'Quick Reskin history',
    historyHelp: 'Runs are kept in this browser only (newest 12).',
    historyEmpty: 'No saved runs yet.',
    historyOpen: 'Open run', historyDelete: 'Delete run', historyClear: 'Clear history',
    historySummary: (sources, draws) => `${sources} sources · ${draws} draws`,
    historyOpened: 'Run restored from history.',
    local: 'Use a local result as the source',
    localKind: 'Local result type',
    localKinds: { max1: 'Max+1 atlas (384 × 832)', max2: 'Max+2 atlas (640 × 896)', grid: 'NPC 2000 / one-image result (grid)' },
    localFile: 'Local result PNG',
    localHelp: 'Keeps the atlas layout cell for cell. Cells above 64 px need Complex → HD.',
    columns: 'Local grid columns', rows: 'Local grid rows',
    cellLimit: limit => `This mode accepts frames up to ${limit} × ${limit} px. Use Complex → HD for larger frames.`,
    recoverySinglePage: 'Hosted recovery applies to single-page pixel reskins.',
  },
  zh: {
    mode: '换皮模式',
    modes: { pixel: '像素换皮（默认）', realistic: '像素换高清', complex: '复杂转高清' },
    modeHelp: {
      pixel: '单帧不超过 64 × 64 像素，结果保持原尺寸。',
      realistic: '单帧不超过 64 × 64 像素，以 4 倍尺寸平滑绘制。过高的图集会分页。每页上限 4096 像素 / 1600 万像素，每个素材的成品图集上限 16384 像素 / 3200 万像素。',
      complex: '单帧不超过 256 × 256 像素，按所选倍率输出。过高的图集分页，每页一次请求。每页上限 4096 像素 / 1600 万像素，每个素材的成品图集上限 16384 像素 / 3200 万像素。',
    },
    subject: '换皮对象',
    subjects: { humanoid: '人形', weapon: '武器序列', ui: 'UI 界面', 'non-humanoid': '其他非人形' },
    examples: {
      humanoid: '例如：沙漠游侠，沙色兜帽，铜护腕',
      weapon: '例如：把刀身换成黑曜石，刃口带紫色微光',
      ui: '例如：漆木面板，玉石按钮，黄铜包角',
      'non-humanoid': '例如：把甲虫换成长满青苔的石像甲虫',
    },
    scale: '尺寸设置', scaleDefault: '（默认）', aa: 'AA',
    aaOptions: { none: '不用AA', 'direct-aa': 'direct-aa', 'direct-aa-sharpen': 'direct-aa-sharpen' },
    bigPixel: '大像素', bigPixelTier: '大像素档位',
    tiers: { auto: '自动', X1: 'X1', X2: 'X2', X3: 'X3' },
    bigPixelHelp: '生成放大的粗像素画，再吸附到干净网格并使用硬边透明。GIF 素材保留原时长。',
    margin: '帧边距（像素）',
    cutout: '去背方式',
    cutouts: { exact: '全图精确颜色', connected: '与格子边缘连通', keep: '保留生成的背景色' },
    draws: '同步抽卡数',
    resampled: '已将生成页面重采样到输出尺寸',
    pages: count => `${count} 页 · 每页一次请求`,
    generatePage: (page, total) => `生成第 ${page} / ${total} 页`,
    pagesDone: (done, total) => `已收到页面：${done}/${total}`,
    checks: '输入检查',
    warnings: {
      frameSize: '检测到单帧宽或高超过 128 像素',
      blur: '图片可能过糊或存在软边',
      background: '图片可能没有去除背景',
    },
    drawTab: n => `第 ${n} 抽`,
    completed: (done, total) => `已完成 ${done}/${total}`,
    downloadDraw: '下载当前结果（ZIP）', downloadAll: '下载全部结果（ZIP）',
    rawDraw: n => `原始图 ${n}`, pageOriginal: n => `第 ${n} 页原图`,
    cleanup: '边缘清理', restore: '恢复清理前',
    history: '快速换皮历史记录',
    historyHelp: '记录只保存在本浏览器中（最新 12 次）。',
    historyEmpty: '暂无记录。',
    historyOpen: '打开记录', historyDelete: '删除记录', historyClear: '清空记录',
    historySummary: (sources, draws) => `${sources} 个序列 · ${draws} 抽`,
    historyOpened: '已从历史记录恢复。',
    local: '使用本地结果作为素材',
    localKind: '本地结果类型',
    localKinds: { max1: 'Max+1 图集（384 × 832）', max2: 'Max+2 图集（640 × 896）', grid: 'NPC 2000 / 一图结果（网格）' },
    localFile: '本地结果 PNG',
    localHelp: '逐格保留图集布局。超过 64 像素的格子需使用复杂转高清。',
    columns: '本地网格列数', rows: '本地网格行数',
    cellLimit: limit => `当前模式的单帧上限为 ${limit} × ${limit} 像素。更大的帧请使用复杂转高清。`,
    recoverySinglePage: '云端任务领取仅适用于单页像素换皮。',
  },
  ja: {
    mode: 'リスキンモード',
    modes: { pixel: 'ピクセルリスキン（既定）', realistic: 'ピクセル → 高精細', complex: '複雑 → 高精細' },
    modeHelp: {
      pixel: '各コマ 64 × 64 px まで。結果は元のサイズを保ちます。',
      realistic: '各コマ 64 × 64 px まで。4 倍で滑らかに描画します。縦長のシートはページに分割します。各ページの上限は 4096 px / 16 MP、各素材の完成シートの上限は 16384 px / 32 MP です。',
      complex: '各コマ 256 × 256 px まで。選んだ倍率で出力し、縦長のシートはページごとに 1 回生成します。各ページの上限は 4096 px / 16 MP、各素材の完成シートの上限は 16384 px / 32 MP です。',
    },
    subject: 'リスキン対象',
    subjects: { humanoid: '人型', weapon: '武器シーケンス', ui: 'UI 要素', 'non-humanoid': 'その他の非人型' },
    examples: {
      humanoid: '例：砂色のフードと銅の腕当てを着けた砂漠のレンジャー',
      weapon: '例：刃を黒曜石に変え、刃先に紫の光',
      ui: '例：漆塗りの木製パネル、翡翠のボタン、真鍮の角金具',
      'non-humanoid': '例：甲虫を苔むした石のゴーレム甲虫に',
    },
    scale: '出力倍率', scaleDefault: '（既定）', aa: 'AA',
    aaOptions: { none: 'AA なし', 'direct-aa': 'direct-aa', 'direct-aa-sharpen': 'direct-aa-sharpen' },
    bigPixel: 'ビッグピクセル', bigPixelTier: 'ビッグピクセル段階',
    tiers: { auto: '自動', X1: 'X1', X2: 'X2', X3: 'X3' },
    bigPixelHelp: '拡大した粗いドット絵を生成し、きれいなグリッドと硬い透明境界に整えます。GIF の表示時間は保持します。',
    margin: 'コマの余白（px）',
    cutout: '背景の除去',
    cutouts: { exact: '全体の完全一致色', connected: 'セルの縁につながる部分', keep: '生成された背景色を残す' },
    draws: '同時生成数',
    resampled: '生成ページを出力サイズに再サンプリングしました',
    pages: count => `${count} ページ · ページごとに 1 回生成`,
    generatePage: (page, total) => `${page} / ${total} ページを生成`,
    pagesDone: (done, total) => `受信済みページ：${done}/${total}`,
    checks: '入力チェック',
    warnings: {
      frameSize: '幅または高さが 128 px を超えるコマがあります',
      blur: 'ぼやけているか境界が柔らかい可能性があります',
      background: '背景が除去されていない可能性があります',
    },
    drawTab: n => `${n} 回目`,
    completed: (done, total) => `完了 ${done}/${total}`,
    downloadDraw: 'この結果を保存（ZIP）', downloadAll: 'すべての結果を保存（ZIP）',
    rawDraw: n => `元画像 ${n}`, pageOriginal: n => `${n} ページ目の元画像`,
    cleanup: '境界のクリーンアップ', restore: 'クリーンアップ前に戻す',
    history: 'クイックリスキン履歴',
    historyHelp: '履歴はこのブラウザーにのみ保存されます（最新 12 件）。',
    historyEmpty: '保存された実行はありません。',
    historyOpen: '開く', historyDelete: '削除', historyClear: '履歴を消去',
    historySummary: (sources, draws) => `${sources} シーケンス · ${draws} 回`,
    historyOpened: '履歴から復元しました。',
    local: 'ローカルの結果を素材にする',
    localKind: 'ローカル結果の種類',
    localKinds: { max1: 'Max+1 アトラス（384 × 832）', max2: 'Max+2 アトラス（640 × 896）', grid: 'NPC 2000 / 一枚絵の結果（グリッド）' },
    localFile: 'ローカル結果 PNG',
    localHelp: 'アトラスの配置をセル単位で保持します。64 px を超えるセルは「複雑 → 高精細」が必要です。',
    columns: 'ローカルグリッド列数', rows: 'ローカルグリッド行数',
    cellLimit: limit => `このモードの各コマは ${limit} × ${limit} px までです。大きいコマには「複雑 → 高精細」を使用してください。`,
    recoverySinglePage: 'クラウドジョブの取得は 1 ページのピクセルリスキンにのみ適用できます。',
  },
}
