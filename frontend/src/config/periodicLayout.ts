/**
 * Grid placement of the 79 periodic-table entries (18 columns × 7 rows).
 * Numbers match config/hostedIndex.json; rows and columns follow the published table layout.
 */
export const PERIODIC_COLUMNS = 18

const POSITIONS: Readonly<Record<number, readonly [row: number, column: number]>> = {
  1: [1, 1], 2: [1, 18],
  3: [2, 1], 4: [2, 2], 5: [2, 13], 6: [2, 14], 7: [2, 15], 8: [2, 16], 9: [2, 17], 10: [2, 18],
  11: [3, 1], 12: [3, 2], 13: [3, 13], 14: [3, 14], 15: [3, 15], 16: [3, 16], 17: [3, 17], 18: [3, 18],
  19: [4, 1], 20: [4, 2], 21: [4, 3], 22: [4, 4], 23: [4, 5], 24: [4, 6], 25: [4, 7], 26: [4, 8], 27: [4, 9],
  28: [4, 10], 29: [4, 11], 30: [4, 12], 31: [4, 13], 32: [4, 14], 33: [4, 15], 34: [4, 16], 35: [4, 17], 36: [4, 18],
  37: [5, 1], 38: [5, 2], 39: [5, 3], 40: [5, 4], 41: [5, 5], 42: [5, 6], 43: [5, 7],
  44: [5, 13], 45: [5, 14], 46: [5, 15], 47: [5, 16], 48: [5, 17], 49: [5, 18],
  50: [6, 1], 51: [6, 2], 52: [6, 3], 53: [6, 4], 54: [6, 5], 55: [6, 6], 56: [6, 7], 57: [6, 8], 58: [6, 9],
  59: [6, 10], 60: [6, 11], 61: [6, 12], 62: [6, 13], 63: [6, 14], 64: [6, 15], 65: [6, 16], 66: [6, 17], 67: [6, 18],
  68: [7, 1], 69: [7, 2], 70: [7, 3], 71: [7, 4], 72: [7, 5], 73: [7, 6], 74: [7, 7], 75: [7, 8], 76: [7, 9],
  77: [7, 10], 78: [7, 11], 79: [7, 12],
}

export type PeriodicGroup = 'ai' | 'characters' | 'animation' | 'images' | 'world' | 'games' | 'resources' | 'workspace'

/** Category order and swatches used by the legend chips and the tile accents. */
export const PERIODIC_GROUPS: readonly { id: PeriodicGroup; color: string; names: readonly [en: string, zh: string, ja: string] }[] = [
  { id: 'ai', color: '#6fd0c6', names: ['AI generation', 'AI 生成', 'AI 生成'] },
  { id: 'characters', color: '#9fb4fb', names: ['Characters & reskin', '角色与换皮', 'キャラクター・着せ替え'] },
  { id: 'animation', color: '#f8bd78', names: ['Frames & animation', '帧与动画', 'フレーム・アニメ'] },
  { id: 'images', color: '#c7a6fb', names: ['Image editing', '图像编辑', '画像編集'] },
  { id: 'world', color: '#f09a95', names: ['World & maps', '世界与地图', '世界・マップ'] },
  { id: 'games', color: '#a6d987', names: ['Game creation', '游戏制作', 'ゲーム制作'] },
  { id: 'resources', color: '#efd37c', names: ['Resources & plugins', '素材与插件', '素材・プラグイン'] },
  { id: 'workspace', color: '#9dbfd4', names: ['Workspace', '工作台', 'ワークスペース'] },
]

export function periodicPosition(id: number): { row: number; column: number } | undefined {
  const position = POSITIONS[id]
  return position ? { row: position[0], column: position[1] } : undefined
}

export function isPeriodicGroup(value: string): value is PeriodicGroup {
  return PERIODIC_GROUPS.some(group => group.id === value)
}
