import type { Lang } from '../../i18n/locales'
import type { RigRole } from '../../lib/rig'

/** Body-role names for the part inspector; 'unknown' uses the file name instead. */
export const RIG_ROLE_LABELS: Record<Lang, Record<RigRole, string>> = {
  en: {
    unknown: 'Auto (from file name)', hip: 'Hip', torso: 'Torso', head: 'Head',
    leftUpperArm: 'Left upper arm', leftLowerArm: 'Left forearm', leftHand: 'Left hand',
    rightUpperArm: 'Right upper arm', rightLowerArm: 'Right forearm', rightHand: 'Right hand',
    leftThigh: 'Left thigh', leftLowerLeg: 'Left lower leg', leftFoot: 'Left foot',
    rightThigh: 'Right thigh', rightLowerLeg: 'Right lower leg', rightFoot: 'Right foot',
  },
  zh: {
    unknown: '自动（按文件名）', hip: '髋部', torso: '躯干', head: '头部',
    leftUpperArm: '左上臂', leftLowerArm: '左前臂', leftHand: '左手',
    rightUpperArm: '右上臂', rightLowerArm: '右前臂', rightHand: '右手',
    leftThigh: '左大腿', leftLowerLeg: '左小腿', leftFoot: '左脚',
    rightThigh: '右大腿', rightLowerLeg: '右小腿', rightFoot: '右脚',
  },
  ja: {
    unknown: '自動（ファイル名から）', hip: '腰', torso: '胴体', head: '頭',
    leftUpperArm: '左上腕', leftLowerArm: '左前腕', leftHand: '左手',
    rightUpperArm: '右上腕', rightLowerArm: '右前腕', rightHand: '右手',
    leftThigh: '左太もも', leftLowerLeg: '左すね', leftFoot: '左足',
    rightThigh: '右太もも', rightLowerLeg: '右すね', rightFoot: '右足',
  },
}

export interface RigPartCopy {
  role: string
  visible: string
  scaleX: string
  scaleY: string
  poseOffset: string
  materials: string
  sources: string
  chooseFolder: string
  importSelected: string
  selectAll: string
  clear: string
  empty: string
  readFailed: string
}

export const RIG_PART_COPY: Record<Lang, RigPartCopy> = {
  en: {
    role: 'Body role', visible: 'Show part', scaleX: 'Scale X', scaleY: 'Scale Y',
    poseOffset: 'Current pose offset: X {x} · Y {y} · rotation {rotation}°',
    materials: 'Materials', sources: 'Stash {stash} · local folder {local}', chooseFolder: 'Choose local folder',
    importSelected: 'Import selected ({n})', selectAll: 'Select all', clear: 'Clear',
    empty: 'Add images to the stash or choose a local folder.', readFailed: 'Some images could not be read.',
  },
  zh: {
    role: '身体部位', visible: '显示部件', scaleX: '水平缩放', scaleY: '垂直缩放',
    poseOffset: '当前动作偏移：X {x} · Y {y} · 旋转 {rotation}°',
    materials: '素材', sources: '暂存区 {stash} 张 · 本地文件夹 {local} 张', chooseFolder: '选择本地文件夹',
    importSelected: '导入所选素材（{n}）', selectAll: '全选', clear: '清空',
    empty: '请先把图片放入暂存区或选择本地文件夹。', readFailed: '部分图片无法读取。',
  },
  ja: {
    role: '体の部位', visible: 'パーツを表示', scaleX: '横スケール', scaleY: '縦スケール',
    poseOffset: '現在のポーズのずれ：X {x} · Y {y} · 回転 {rotation}°',
    materials: '素材', sources: '仮置き {stash} 枚・ローカルフォルダー {local} 枚', chooseFolder: 'ローカルフォルダーを選ぶ',
    importSelected: '選んだ素材を読み込む（{n}）', selectAll: 'すべて選択', clear: '解除',
    empty: '仮置きに画像を入れるか、ローカルフォルダーを選んでください。', readFailed: '一部の画像を読み込めませんでした。',
  },
}

export function fillRigCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}
