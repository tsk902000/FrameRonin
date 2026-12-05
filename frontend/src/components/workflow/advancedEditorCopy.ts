import type { Lang } from '../../i18n/locales'

export interface AdvancedEditorCopy {
  fourWay: string
  eightWay: string
  seedPoints: string
  seed: string
  addSeed: string
  remove: string
  targetColour: string
  colourTolerance: string
  copyTargets: string
  target: string
  addTarget: string
  clearTargetFirst: string
  noExpiry: string
  expiresAt: string
  timeGateHint: string
  alphaBinary: string
  alphaThreshold: string
  alphaHint: string
  advancedJson: string
}

export const ADVANCED_EDITOR_COPY: Record<Lang, AdvancedEditorCopy> = {
  zh: {
    fourWay: '四向', eightWay: '八向',
    seedPoints: '起点（从这些点向外擦除相近颜色）', seed: '点位', addSeed: '增加点位', remove: '删除',
    targetColour: '目标颜色', colourTolerance: '颜色容差',
    copyTargets: '复制目标（相对选区的偏移）', target: '目标', addTarget: '增加复制目标', clearTargetFirst: '粘贴前先清空目标区域',
    noExpiry: '永不过期', expiresAt: '到期时间（本地时间）', timeGateHint: '到期后运行蓝图会停止并提示。',
    alphaBinary: 'Alpha 二值化', alphaThreshold: 'Alpha 阈值',
    alphaHint: '低于阈值的像素变为完全透明，其余变为完全不透明，然后再量化颜色。',
    advancedJson: '高级：JSON 编辑',
  },
  en: {
    fourWay: '4-way', eightWay: '8-way',
    seedPoints: 'Start points (similar colours are erased outward from each)', seed: 'Point', addSeed: 'Add point', remove: 'Delete',
    targetColour: 'Target colour', colourTolerance: 'Colour tolerance',
    copyTargets: 'Copy targets (offsets from the selection)', target: 'Target', addTarget: 'Add copy target', clearTargetFirst: 'Clear the target area before pasting',
    noExpiry: 'Never expires', expiresAt: 'Expires at (local time)', timeGateHint: 'After this moment the blueprint stops with a notice.',
    alphaBinary: 'Binarize alpha', alphaThreshold: 'Alpha threshold',
    alphaHint: 'Pixels below the threshold become fully transparent and the rest fully opaque before colours are quantized.',
    advancedJson: 'Advanced: edit as JSON',
  },
  ja: {
    fourWay: '4方向', eightWay: '8方向',
    seedPoints: '開始点（各点から近い色を外側へ消去）', seed: '点', addSeed: '点を追加', remove: '削除',
    targetColour: '対象色', colourTolerance: '色の許容差',
    copyTargets: '複製先（選択範囲からのオフセット）', target: '複製先', addTarget: '複製先を追加', clearTargetFirst: '貼り付け前に複製先を消去',
    noExpiry: '無期限', expiresAt: '期限（ローカル時刻）', timeGateHint: '期限を過ぎるとブループリントは通知して停止します。',
    alphaBinary: 'Alpha を二値化', alphaThreshold: 'Alpha しきい値',
    alphaHint: 'しきい値未満のピクセルは完全に透明、それ以外は完全に不透明にしてから減色します。',
    advancedJson: '詳細：JSON で編集',
  },
}

type PerfectMatteKey =
  | 'resize256' | 'preCutOnly' | 'autoTone' | 'edgeProtectionEnabled' | 'restoreOldImage' | 'restoreOldImage2'
  | 'additionalEdgeCleanup' | 'normalizeFrames64' | 'yituProPostprocess' | 'connectivity' | 'tolerance' | 'adaptation'
  | 'edgeStrength' | 'edgeDepth' | 'edgeColorDistance' | 'edgeProtection' | 'interiorSize' | 'speckSize' | 'cleanup'

/** Labels for every perfect matte parameter, so no raw key is ever shown. */
export const PERFECT_MATTE_LABELS: Record<Lang, Record<PerfectMatteKey, string>> = {
  zh: {
    resize256: '第一步：强制缩放到 256×256', preCutOnly: '已是透明背景时只清理边缘', autoTone: '自动判断画面类型',
    edgeProtectionEnabled: '保护前景', restoreOldImage: '抠图后修复老图', restoreOldImage2: '老图修复（第二遍）',
    additionalEdgeCleanup: '额外：再清一次边缘杂色', normalizeFrames64: '额外：动作帧统一为 64×64', yituProPostprocess: '最后：一图 pro++ 后处理',
    connectivity: '背景连通方式', tolerance: '背景容差', adaptation: '渐变适应', edgeStrength: '清边强度', edgeDepth: '向内清理宽度',
    edgeColorDistance: '边缘杂色上限', edgeProtection: '前景保护强度', interiorSize: '封闭区域面积', speckSize: '孤立杂点大小', cleanup: '轮廓净化',
  },
  en: {
    resize256: 'Step 1: force resize to 256×256', preCutOnly: 'Only clean edges when the background is already transparent', autoTone: 'Detect the image type automatically',
    edgeProtectionEnabled: 'Protect the foreground', restoreOldImage: 'Repair older artwork after the matte', restoreOldImage2: 'Older artwork repair (second pass)',
    additionalEdgeCleanup: 'Extra: clean edge colour noise again', normalizeFrames64: 'Extra: make action frames 64×64', yituProPostprocess: 'Last: Yitu pro++ post-process',
    connectivity: 'Background connectivity', tolerance: 'Background tolerance', adaptation: 'Gradient adaptation', edgeStrength: 'Edge cleanup strength', edgeDepth: 'Inward cleanup width',
    edgeColorDistance: 'Edge colour noise limit', edgeProtection: 'Foreground protection strength', interiorSize: 'Enclosed area size', speckSize: 'Isolated speck size', cleanup: 'Outline cleanup',
  },
  ja: {
    resize256: '手順1：256×256 に強制リサイズ', preCutOnly: '背景が透明済みならエッジだけ整える', autoTone: '画像の種類を自動判定',
    edgeProtectionEnabled: '前景を保護', restoreOldImage: '切り抜き後に旧画像を補修', restoreOldImage2: '旧画像の補修（2回目）',
    additionalEdgeCleanup: '追加：エッジの色ノイズを再除去', normalizeFrames64: '追加：アクションフレームを 64×64 に統一', yituProPostprocess: '最後：一図 pro++ 後処理',
    connectivity: '背景の連結', tolerance: '背景の許容差', adaptation: 'グラデーション適応', edgeStrength: 'エッジ清掃の強さ', edgeDepth: '内側への清掃幅',
    edgeColorDistance: 'エッジ色ノイズの上限', edgeProtection: '前景保護の強さ', interiorSize: '閉じた領域の面積', speckSize: '孤立ノイズの大きさ', cleanup: '輪郭の整理',
  },
}
