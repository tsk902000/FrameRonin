import type { Lang } from '../../i18n/locales'

const en = {
  identify: 'Find similar frames',
  ignoreNear: 'Ignore the nearest 4 frames',
  identifyHint: 'For each frame, finds the other frame with the smallest mean difference on a small grayscale copy with overall brightness removed. Frames linked by their best matches share a border colour. Use "Sel N" to keep only the span between a frame and its match when looking for a loop.',
  needTwo: 'Need at least 2 frames',
  done: 'Nearest similar frame labeled for all {n} frames',
  failed: 'Similar-frame analysis failed',
  like: '{pct}% like {n}',
  span: 'Sel {n}',
  spanAria: 'Select {n} frames between frame {from} and its nearest match; clear the rest',
  dragHint: 'Hold the left mouse button and sweep across frames to select or clear them.',
  matteMode: 'Matte mode',
  continuous: 'Continuous matte (recommended: only removes background connected to the top-left corner; same-colour areas inside stay)',
  full: 'Full-frame chroma key (one tolerance everywhere; for unobstructed solid backgrounds)',
  edgeAdjust: 'Edge adjust',
  edgeHint: 'Erodes the transparent edge inward to remove thin background outlines; 0 is off.',
}

export type VideoFramesCopy = typeof en

const zh: VideoFramesCopy = {
  identify: '识别相似帧',
  ignoreNear: '忽略临近 4 帧',
  identifyHint: '对每一帧，在缩小的灰度图上去掉整体亮度后，找出平均差异最小的另一帧。最佳匹配互相连通的帧使用同一边框颜色。寻找循环时可用「选 N」只保留本帧与最相似帧之间的帧。',
  needTwo: '至少需要 2 帧才能比较',
  done: '已为 {n} 帧标出各自最相似的一帧',
  failed: '相似帧分析失败',
  like: '{pct}% 像 {n}',
  span: '选 {n}',
  spanAria: '选中第 {from} 帧与最相似帧之间共 {n} 帧，其余取消勾选',
  dragHint: '按住鼠标左键滑过帧可连续选择或取消。',
  matteMode: '抠图方式',
  continuous: '连续抠图（推荐：仅移除与左上角连通的背景，不连通的同色区域保留）',
  full: '全图色度键（整张图统一容差，适合无遮挡的纯色背景）',
  edgeAdjust: '边缘调节',
  edgeHint: '向内收缩透明边界，减轻背景细描边；0 为关闭。',
}

const ja: VideoFramesCopy = {
  identify: '類似フレームを検出',
  ignoreNear: '近傍 4 フレームを無視',
  identifyHint: '各フレームについて、全体の明るさを除いた縮小グレー画像で平均差が最小の別フレームを探します。最良一致でつながるフレームは同じ枠色になります。ループ探しでは「選 N」でそのフレームと一致先の間だけを残せます。',
  needTwo: '比較には 2 枚以上のフレームが必要です',
  done: '{n} フレームすべてに最も近いフレームを表示しました',
  failed: '類似フレーム解析に失敗しました',
  like: '{pct}% {n} に近い',
  span: '選 {n}',
  spanAria: 'フレーム {from} と最も近いフレームの間の {n} フレームを選択し、それ以外は解除',
  dragHint: '左ボタンを押したままフレーム上をなぞると連続選択・解除できます。',
  matteMode: '切り抜き方式',
  continuous: '連続切り抜き（推奨：左上につながる背景のみ除去し、内側の同色部分は残す）',
  full: '全体クロマキー（全体に同じ許容値。遮るもののない単色背景向け）',
  edgeAdjust: '輪郭調整',
  edgeHint: '透明な輪郭を内側へ縮め、背景の細い縁取りを減らします。0 でオフ。',
}

export const videoFramesCopy: Record<Lang, VideoFramesCopy> = { en, zh, ja }

export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}
