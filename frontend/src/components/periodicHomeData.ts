import inventory from '../config/hostedIndex.json'
import { destinations, type Destination } from '../config/featureDestinations'
import type { Lang } from '../i18n/locales'

/** Label for a home shortcut, taken from the periodic entry that opens the same destination. */
export function shortcutLabel(destination: Destination, lang: Lang): string {
  const target = JSON.stringify(destination)
  const row = inventory.find(entry => JSON.stringify(destinations[entry.id]) === target)
  if (row) return row[lang]
  return 'mode' in destination ? destination.feature ?? destination.mode : ''
}

type L3 = Readonly<Record<Lang, string>>
const l3 = (en: string, zh: string, ja: string): L3 => ({ en, zh, ja })

export interface ModuleOption {
  label: L3
  destination: Destination
}

/** Modules with more than one local entry open a details dialog instead of launching straight away. */
export const MODULE_OPTIONS: Readonly<Partial<Record<number, readonly ModuleOption[]>>> = {
  14: [
    { label: l3('One Image series (HD-2D)', '一图系列（HD-2D）', '一枚絵シリーズ（HD-2D）'), destination: { mode: 'hd2d', feature: 'actions' } },
    { label: l3('One Image Custom', '一图自定义', '一枚絵カスタム'), destination: { mode: 'customActions' } },
    { label: l3('Eight-direction action pack', '八方向动作包', '8方向アクションパック'), destination: { mode: 'actionPack' } },
  ],
  21: [
    { label: l3('Map Stitch', '地图拼接', 'マップ接合'), destination: { mode: 'mapStitch' } },
    { label: l3('Map Stitch 2', '地图拼接2', 'マップ接合2'), destination: { mode: 'mapStitch2' } },
    { label: l3('Map layer editor', '地图分层编辑器', 'マップレイヤー編集'), destination: { mode: 'mapLayers' } },
  ],
  24: [
    { label: l3('GIF / frame reorder', 'GIF / 序列帧重排', 'GIF・コマの並べ替え'), destination: { mode: 'gif' } },
    { label: l3('Layered GIF composer', '分层 GIF 合成', 'レイヤー GIF 合成'), destination: { mode: 'gifLayers' } },
  ],
  29: [
    { label: l3('Choose a processing mode', '选择处理方式', '処理方法を選ぶ'), destination: { mode: 'image' } },
    { label: l3('Simple processing', '简单处理', '簡易処理'), destination: { mode: 'image', feature: 'normal' } },
    { label: l3('Fine processing', '精细处理', '詳細処理'), destination: { mode: 'image', feature: 'fine' } },
  ],
  31: [
    { label: l3('Tile map editor', 'Tile 地图编辑器', 'タイルマップエディター'), destination: { mode: 'tileMap' } },
    { label: l3('Wall 16 autotiles', '墙体 tile16', '壁の 16 タイル'), destination: { mode: 'tileMap', feature: 'wall16' } },
    { label: l3('Tile adjustment', 'Tile 调整', 'タイル調整'), destination: { mode: 'tileAdjust' } },
  ],
}

export const PERIODIC_COPY = {
  en: {
    title: 'Periodic table', table: 'Full table', grouped: 'By category', search: 'Search tools, symbols or numbers',
    all: 'All', empty: 'No matching tools.', exit: 'Back to standard home', count: (n: number) => `${n} tools`,
    number: 'Number', symbol: 'Symbol', category: 'Category', status: 'Status', open: 'Open',
    inDevelopment: 'In development', hosted: 'Opens frameronin.com', ready: 'Local tool', choose: 'Choose an entry',
    categories: 'Categories',
  },
  zh: {
    title: '功能周期表', table: '完整表格', grouped: '按分类', search: '搜索功能、符号或编号',
    all: '全部', empty: '没有匹配的功能。', exit: '返回普通首页', count: (n: number) => `${n} 个功能`,
    number: '编号', symbol: '符号', category: '分类', status: '状态', open: '打开',
    inDevelopment: '开发中', hosted: '打开 frameronin.com', ready: '本地工具', choose: '选择入口',
    categories: '分类',
  },
  ja: {
    title: '機能周期表', table: '表全体', grouped: '分類別', search: '機能名・記号・番号で検索',
    all: 'すべて', empty: '一致する機能はありません。', exit: '通常のホームへ戻る', count: (n: number) => `${n} 件の機能`,
    number: '番号', symbol: '記号', category: '分類', status: '状態', open: '開く',
    inDevelopment: '開発中', hosted: 'frameronin.com を開く', ready: 'ローカルツール', choose: '入口を選択',
    categories: '分類',
  },
} as const

export const PERIODIC_VIEW_KEY = 'frameronin.periodic-home'

export function readPeriodicView(): boolean {
  try { return sessionStorage.getItem(PERIODIC_VIEW_KEY) === '1' } catch { return false }
}

export function writePeriodicView(active: boolean): void {
  try {
    if (active) sessionStorage.setItem(PERIODIC_VIEW_KEY, '1')
    else sessionStorage.removeItem(PERIODIC_VIEW_KEY)
  } catch { /* The view still switches for this page load. */ }
}

/** Tiles 58–79 are the RoninPro sub-tools; tiles 50–57 are the Pixel Lab tools. */
const RONIN_PRO_TILES = { first: 58, last: 79 } as const
const PIXEL_LAB_TILES = { first: 50, last: 57 } as const
const PIXEL_LAB_NAMES = ['Pixel Lab', '像素实验区', 'ピクセルラボ', 'ピクセル実験区'] as const

/** Extra search words for a tile, so "RoninPro" or "Pixel Lab" also find the tools inside those modules. */
export function searchKeywords(id: number): readonly string[] {
  if (id >= RONIN_PRO_TILES.first && id <= RONIN_PRO_TILES.last) return ['RoninPro']
  if (id >= PIXEL_LAB_TILES.first && id <= PIXEL_LAB_TILES.last) return PIXEL_LAB_NAMES
  return []
}
