import type { Lang } from '../../i18n/locales'

export interface DupFramesCopy {
  hint: string
  logic: string
  noDup: string
  found: string
  blankBadge: string
  blankSkipped: string
  outlineTitle: string
  outlineDesc: string
  outlineMerge: string
  outlineWarn: string
  outlineMerged: string
  outlineSection: string
  outlineLine: string
  outlineMergedLine: string
  exportTitle: string
  modeDedupe: string
  modeCopyFirst: string
  downloadProcessed: string
  needResult: string
  noRemoved: string
  dedupeDone: string
  needOutline: string
  noReplace: string
  copyDone: string
  downloadFailed: string
}

export const dupFramesCopy: Record<Lang, DupFramesCopy> = {
  zh: {
    hint: '上传一张序列帧或精灵表，设置列数与行数后均分切格；跳过空白格，找出像素完全相同的帧，并单独提示轮廓相同但颜色不同的帧。',
    logic: '与「自定义切图」相同的均分网格；空白格（全透明）不参与比较；完全重复按 RGBA 比较，轮廓重复按不透明区域比较。',
    noDup: '没有发现完全相同或轮廓相同的帧', found: '共 {frames} 格，发现 {groups} 组完全相同的帧',
    blankBadge: '空白', blankSkipped: '已跳过 {count} 个空白帧：{list}',
    outlineTitle: '发现轮廓相同但颜色不同的帧', outlineDesc: '有 {groups} 组帧的不透明轮廓一致，但颜色或像素不同。要把它们也并入重复帧结果吗？',
    outlineMerge: '并入结果', outlineWarn: '只提醒，不合并', outlineMerged: '已把轮廓相同的帧并入结果',
    outlineSection: '轮廓相同但颜色不同（未合并）', outlineLine: '以下帧号轮廓相同，但颜色或像素不同：{list}',
    outlineMergedLine: '以下帧号轮廓相同，已按你的选择并入结果：{list}',
    exportTitle: '导出处理结果', modeDedupe: '去重（删除后续重复帧）', modeCopyFirst: '复制首帧像素（保留帧数）',
    downloadProcessed: '下载处理后的精灵表', needResult: '请先查找重复帧', noRemoved: '当前没有可删除的重复帧',
    dedupeDone: '已生成去重精灵表：保留 {kept} 帧，删除 {removed} 帧', needOutline: '没有轮廓相同的帧可复制',
    noReplace: '当前没有需要替换的帧', copyDone: '已生成统一像素的精灵表：共 {total} 帧，替换 {replaced} 帧', downloadFailed: '导出失败',
  },
  en: {
    hint: 'Upload a sprite sheet, set columns and rows, and split it evenly. Blank cells are skipped, identical frames are grouped, and frames with the same outline but different colours are flagged.',
    logic: 'Same even grid as Custom Slice. Fully transparent cells are skipped; exact duplicates compare RGBA, outline matches compare the visible alpha mask.',
    noDup: 'No identical or matching-outline frames found', found: '{frames} cells, {groups} group(s) of identical frames',
    blankBadge: 'Blank', blankSkipped: 'Skipped {count} blank frame(s): {list}',
    outlineTitle: 'Same outline, different colours', outlineDesc: '{groups} group(s) share the same visible outline but differ in colour or pixels. Merge them into the duplicate results as well?',
    outlineMerge: 'Merge into results', outlineWarn: 'Only warn', outlineMerged: 'Matching-outline frames merged into the results',
    outlineSection: 'Same outline, different colours (not merged)', outlineLine: 'Same outline, different colours or pixels — frame #s: {list}',
    outlineMergedLine: 'Same outline, merged by your choice — frame #s: {list}',
    exportTitle: 'Export result', modeDedupe: 'Deduplicate (remove later frames)', modeCopyFirst: 'Copy first frame pixels (keep frame count)',
    downloadProcessed: 'Download processed sheet', needResult: 'Find duplicate frames first', noRemoved: 'There are no duplicate frames to remove',
    dedupeDone: 'Deduplicated sheet ready: kept {kept} frame(s), removed {removed}', needOutline: 'No matching-outline frames to copy',
    noReplace: 'No frames need replacing', copyDone: 'Pixel-unified sheet ready: {total} frame(s), replaced {replaced}', downloadFailed: 'Export failed',
  },
  ja: {
    hint: 'スプライトシートをアップロードし、列数と行数で均等分割します。空白セルは除外し、完全一致のコマをまとめ、輪郭が同じで色が違うコマは別途知らせます。',
    logic: '「カスタム切り出し」と同じ均等グリッド。完全に透明なセルは比較しません。完全一致は RGBA、輪郭一致は不透明部分のマスクで比較します。',
    noDup: '完全一致または輪郭一致のコマはありません', found: '全 {frames} セル、完全一致グループ {groups} 件',
    blankBadge: '空白', blankSkipped: '空白コマ {count} 件を除外：{list}',
    outlineTitle: '輪郭が同じで色が違うコマがあります', outlineDesc: '{groups} グループの不透明部分の輪郭は一致していますが、色またはピクセルが異なります。重複結果に統合しますか？',
    outlineMerge: '結果に統合', outlineWarn: '通知のみ', outlineMerged: '輪郭一致のコマを結果に統合しました',
    outlineSection: '輪郭一致・色違い（未統合）', outlineLine: '輪郭は一致、色またはピクセルが異なるコマ番号：{list}',
    outlineMergedLine: '輪郭一致、選択により統合したコマ番号：{list}',
    exportTitle: '処理結果を書き出し', modeDedupe: '重複除去（後のコマを削除）', modeCopyFirst: '先頭コマのピクセルをコピー（コマ数を維持）',
    downloadProcessed: '処理済みシートをダウンロード', needResult: '先に重複コマを検出してください', noRemoved: '削除できる重複コマはありません',
    dedupeDone: '重複除去シートを作成：残り {kept} コマ、削除 {removed} コマ', needOutline: 'コピーできる輪郭一致のコマがありません',
    noReplace: '置き換えるコマはありません', copyDone: 'ピクセル統一シートを作成：全 {total} コマ、置換 {replaced} コマ', downloadFailed: '書き出しに失敗しました',
  },
}

export function fillCopy(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}
