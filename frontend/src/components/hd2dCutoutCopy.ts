import type { Lang } from '../i18n/locales'

const en = {
  post: 'Post-processing settings',
  connectivity: 'Background connectivity',
  four: '4-way · no diagonal leaks',
  eight: '8-way · more thorough',
  smart: 'Smart type detection',
  smartHint: 'Reads the background colour from the outer border and switches on gradient adaptation when the border is not flat.',
  gradient: 'Gradient adaptation',
  protectStrength: 'Foreground protection strength',
  edgeStrength: 'Edge clean strength (0 = off)',
  edgeDepth: 'Inward width (px)',
  edgeColorDistance: 'Noise colour limit',
  interiorSize: 'Remove enclosed background from (px, 0 = off)',
  outline: 'Outline purification (0–3)',
  reset: 'Reset to defaults',
  batch: 'Post-process completed sheets',
  batchHint: 'Applies the colour-key settings below to every finished Max sheet in this batch and downloads the results as a ZIP. The generated files stay unchanged.',
  batchRun: 'Download post-processed ZIP',
  batchProgress: 'Processing {done} / {total}…',
}

export type Hd2dCutoutCopy = typeof en

const zh: Hd2dCutoutCopy = {
  post: '后处理设置',
  connectivity: '背景连通方式',
  four: '四向 · 防斜穿',
  eight: '八向 · 更彻底',
  smart: '智能判型',
  smartHint: '从外边缘读取背景色；边缘不是纯色时自动开启渐变适应。',
  gradient: '渐变适应',
  protectStrength: '前景保护强度',
  edgeStrength: '边缘清理强度（0 为关闭）',
  edgeDepth: '向内宽度（像素）',
  edgeColorDistance: '杂色上限',
  interiorSize: '清除封闭背景（≥ 像素，0 为关闭）',
  outline: '轮廓净化（0–3）',
  reset: '恢复默认',
  batch: '后处理已完成的图集',
  batchHint: '用下方的颜色抠图设置处理本批次所有已完成的 Max 图集，并打包下载结果；原生成文件保持不变。',
  batchRun: '下载后处理 ZIP',
  batchProgress: '正在处理 {done} / {total}…',
}

const ja: Hd2dCutoutCopy = {
  post: '後処理の設定',
  connectivity: '背景の連結方法',
  four: '4 方向 · 斜めに漏れない',
  eight: '8 方向 · より徹底的',
  smart: 'タイプを自動判定',
  smartHint: '外周から背景色を読み取り、単色でない場合はグラデーション追従を有効にします。',
  gradient: 'グラデーション追従',
  protectStrength: '前景保護の強さ',
  edgeStrength: '輪郭クリーンの強さ（0 でオフ）',
  edgeDepth: '内側への幅（px）',
  edgeColorDistance: 'ノイズ色の上限',
  interiorSize: '囲まれた背景を除去（px 以上、0 でオフ）',
  outline: '輪郭の浄化（0–3）',
  reset: '初期値に戻す',
  batch: '完了したシートを後処理',
  batchHint: '下の色抜き設定をこのバッチの完了した Max シートすべてに適用し、結果を ZIP で保存します。生成ファイルは変更されません。',
  batchRun: '後処理した ZIP を保存',
  batchProgress: '処理中 {done} / {total}…',
}

export const hd2dCutoutCopy: Record<Lang, Hd2dCutoutCopy> = { en, zh, ja }
