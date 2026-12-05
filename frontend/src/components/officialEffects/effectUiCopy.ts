import type { Lang } from '../../i18n/locales'

export interface EffectUiCopy {
  gallery: string
  playAll: string
  pauseAll: string
  styles: string
  swatches: string
  continueDraft: string
  clearDraft: string
  draftSaved: string
  /** Card heart toggle; {name} is the effect name. */
  addFavorite: string
  removeFavorite: string
  noFavorites: string
  playPreview: string
  pausePreview: string
}

export const effectUiCopy: Record<Lang, EffectUiCopy> = {
  zh: { gallery: '特效卡片', playAll: '播放全部动图', pauseAll: '暂停全部动图，显示代表帧', styles: '风格版本', swatches: '配色预设', continueDraft: '继续草稿', clearDraft: '清除自定义草稿', draftSaved: '上次的自定义草稿已保存',
    addFavorite: '收藏 {name}', removeFavorite: '取消收藏 {name}', noFavorites: '还没有符合条件的收藏。点卡片右上角的爱心即可收藏。', playPreview: '播放详情预览', pausePreview: '暂停详情预览' },
  en: { gallery: 'Effect cards', playAll: 'Play all GIFs', pauseAll: 'Pause all GIFs (show still frames)', styles: 'Styles', swatches: 'Colour presets', continueDraft: 'Continue draft', clearDraft: 'Clear custom draft', draftSaved: 'A saved customization draft is available',
    addFavorite: 'Add {name} to favorites', removeFavorite: 'Remove {name} from favorites', noFavorites: 'No favorites match yet. Use the heart on a card to add one.', playPreview: 'Play detail preview', pausePreview: 'Pause detail preview' },
  ja: { gallery: 'エフェクトカード', playAll: 'すべての GIF を再生', pauseAll: 'すべての GIF を停止（代表フレーム表示）', styles: 'スタイル', swatches: '配色プリセット', continueDraft: '下書きを再開', clearDraft: 'カスタム下書きを削除', draftSaved: '保存したカスタマイズ下書きがあります',
    addFavorite: '{name} をお気に入りに追加', removeFavorite: '{name} をお気に入りから外す', noFavorites: '条件に合うお気に入りはまだありません。カードのハートで追加できます。', playPreview: '詳細プレビューを再生', pausePreview: '詳細プレビューを一時停止' },
}

export interface ColorPreset {
  id: string
  swatch: string
  label: Readonly<Record<Lang, string>>
  /** Text written into the colour field and sent to the image agent. */
  value: string
}

export const RANDOM_VARIATION_VALUE = 'random palette variation: choose a fresh, harmonious colour scheme that differs from the sample'

export const EFFECT_COLOR_PRESETS: readonly ColorPreset[] = [
  { id: 'original', swatch: 'linear-gradient(135deg,#ff8a3d,#3d8bff)', label: { zh: '原配色', en: 'Original', ja: '元の配色' }, value: '' },
  { id: 'ice', swatch: '#9fe8ff', label: { zh: '冰蓝', en: 'Ice blue', ja: 'アイスブルー' }, value: 'ice blue with white-cyan highlights' },
  { id: 'water', swatch: '#3aa6e0', label: { zh: '水蓝', en: 'Water blue', ja: 'ウォーターブルー' }, value: 'clear water blue with pale foam highlights' },
  { id: 'deep', swatch: '#1f3fa8', label: { zh: '深蓝', en: 'Deep blue', ja: 'ディープブルー' }, value: 'deep navy blue with bright blue edges' },
  { id: 'flame', swatch: '#ff7a1a', label: { zh: '火焰橙', en: 'Flame orange', ja: 'フレイムオレンジ' }, value: 'flame orange with yellow cores' },
  { id: 'crimson', swatch: '#d0142c', label: { zh: '赤红', en: 'Crimson', ja: 'クリムゾン' }, value: 'crimson red with hot pink highlights' },
  { id: 'gold', swatch: '#f2c230', label: { zh: '金黄', en: 'Gold', ja: 'ゴールド' }, value: 'golden yellow with white sparks' },
  { id: 'emerald', swatch: '#1fb35a', label: { zh: '翠绿', en: 'Emerald', ja: 'エメラルド' }, value: 'emerald green with lime highlights' },
  { id: 'teal', swatch: '#14b8a6', label: { zh: '青绿', en: 'Teal', ja: 'ティール' }, value: 'teal with mint highlights' },
  { id: 'pink', swatch: '#ff7ac8', label: { zh: '粉色', en: 'Pink', ja: 'ピンク' }, value: 'soft pink with white highlights' },
  { id: 'purple', swatch: '#8a4dff', label: { zh: '紫色', en: 'Purple', ja: 'パープル' }, value: 'violet purple with magenta highlights' },
  { id: 'white', swatch: '#ffffff', label: { zh: '纯白', en: 'Pure white', ja: 'ピュアホワイト' }, value: 'pure white with faint silver shading' },
  { id: 'random', swatch: 'conic-gradient(#f33,#fc3,#3c6,#39f,#c3f,#f33)', label: { zh: '随机变化', en: 'Random variation', ja: 'ランダム変化' }, value: RANDOM_VARIATION_VALUE },
]
