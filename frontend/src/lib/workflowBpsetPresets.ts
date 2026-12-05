/**
 * 蓝图成品预设：对应 `public/bpset/*.json`，与仓库内 JSON 文件同步维护
 */
import type { Lang } from '../i18n/locales'

const base =
  import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`

export interface WorkflowBpsetPresetMeta {
  id: string
  /** fetch 用 URL */
  url: string
  /** i18n 键：按钮文案 */
  labelKey: string
  /** 本地原创预设的内联文案（无 locales 键时使用） */
  labels?: Readonly<Record<Lang, string>>
}

/** 预设按钮文案：优先内联文案，否则查 locales */
export function workflowPresetLabel(
  preset: WorkflowBpsetPresetMeta,
  lang: Lang,
  t: (key: string) => string,
): string {
  return preset.labels?.[lang] ?? t(preset.labelKey)
}

function bpsetUrl(filename: string): string {
  return `${base}bpset/${encodeURIComponent(filename)}`
}

function bpsetiUrl(filename: string): string {
  return `${base}bpseti/${encodeURIComponent(filename)}`
}

/** 顺序即 UI 按钮顺序（与 public/bpset 下文件一一对应） */
export const WORKFLOW_BPSET_PRESETS: WorkflowBpsetPresetMeta[] = [
  {
    id: 'rpgmakerv1.1x',
    url: bpsetUrl('rpgmakerv1.1x.json'),
    labelKey: 'roninProWorkflowBpset_rpgmakerv1_1x',
  },
  {
    id: 'rpgmakerV3X',
    url: bpsetUrl('rpgmakerV3X.json'),
    labelKey: 'roninProWorkflowBpset_rpgmakerV3X',
  },
  {
    id: 'rpgmakerVX',
    url: bpsetUrl('RPGMakerVX.json'),
    labelKey: 'roninProWorkflowBpset_rpgmakerVX',
  },
  {
    id: 'rpgmakerXP',
    url: bpsetUrl('RPGMakerXP.json'),
    labelKey: 'roninProWorkflowBpset_rpgmakerXP',
  },
  {
    id: 'Dfinal',
    url: bpsetUrl('Dfinal.json'),
    labelKey: 'roninProWorkflowBpset_Dfinal',
  },
  {
    id: 'niaoguai',
    url: bpsetUrl('鸟怪.json'),
    labelKey: 'roninProWorkflowBpset_niaoguai',
  },
  {
    id: 'bafangxiang',
    url: bpsetUrl('八方向.json'),
    labelKey: 'roninProWorkflowBpset_bafangxiang',
  },
  {
    id: 'putongV2_2_2',
    url: bpsetUrl('普通V2&2.2.json'),
    labelKey: 'roninProWorkflowBpset_putongV2_2_2',
  },
  {
    id: 'gou',
    url: bpsetUrl('狗.json'),
    labelKey: 'roninProWorkflowBpset_gou',
  },
  {
    id: 'gongbing',
    url: bpsetUrl('弓兵.json'),
    labelKey: 'roninProWorkflowBpset_gongbing',
  },
  {
    id: 'tunshitiandi',
    url: bpsetUrl('吞食天地.json'),
    labelKey: 'roninProWorkflowBpset_tunshitiandi',
  },
  {
    id: 'xiaosuJianshi',
    url: bpsetUrl('小苏剑士.json'),
    labelKey: 'roninProWorkflowBpset_xiaosuJianshi',
  },
  {
    id: 'rpgN',
    url: bpsetUrl('rpgN.json'),
    labelKey: 'roninProWorkflowBpset_rpgN',
    labels: { zh: 'RPG N', en: 'RPG N', ja: 'RPG N' },
  },
]

/**
 * 直运行预设：从 `public/bpseti/*.json` 加载，执行流水线但不写入蓝图画布
 */
export const WORKFLOW_BPSETI_DIRECT_PRESETS: WorkflowBpsetPresetMeta[] = [
  {
    id: 'direct-128tudou',
    url: bpsetiUrl('128土豆.json'),
    labelKey: 'roninProWorkflowBpseti_128tudou',
  },
  {
    id: 'direct-xx2',
    url: bpsetiUrl('XX2.json'),
    labelKey: 'roninProWorkflowBpseti_xx2',
    labels: { zh: 'XX2（V2 + 镜像左行）', en: 'XX2 (V2 + mirrored left walk)', ja: 'XX2（V2＋左歩行ミラー）' },
  },
  {
    id: 'direct-yijianquandongzuo',
    url: bpsetiUrl('一键全动作.json'),
    labelKey: 'roninProWorkflowBpseti_yijianQuanDongzuo',
    labels: { zh: '一键全动作', en: 'All actions one-click (一键全动作)', ja: '全アクション一括（一键全动作）' },
  },
  {
    id: 'direct-yituquandongzuo2',
    url: bpsetiUrl('一图全动作2.json'),
    labelKey: 'roninProWorkflowBpseti_yituQuanDongzuo2',
    labels: { zh: '一图全动作2 帧整理（6 × 8）', en: 'All actions 2 frames (6 × 8, 一图全动作2)', ja: '全アクション2 フレーム整理（6 × 8）' },
  },
  {
    id: 'direct-feavata',
    url: bpsetiUrl('FEAVATA.json'),
    labelKey: 'roninProWorkflowBpseti_feAvata',
    labels: { zh: 'FEAVATA 头像裁切', en: 'FEAVATA portrait crop', ja: 'FEAVATA 顔グラ切り出し' },
  },
  {
    id: 'direct-yitusheji',
    url: bpsetiUrl('一图射击.json'),
    labelKey: 'roninProWorkflowBpseti_yitusheji',
    labels: { zh: '一图射击帧整理', en: 'Shooter frames (一图射击)', ja: 'シューティング整理（一图射击）' },
  },
]
