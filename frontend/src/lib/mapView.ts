export const mapViews = ['topdown', 'angled45', 'sideScroll'] as const
export type MapView = (typeof mapViews)[number]

export function readMapView(value: unknown): MapView {
  return value === 'angled45' || value === 'sideScroll' ? value : 'topdown'
}

export const mapViewLabels = {
  en: { topdown: 'top-down', angled45: '45° oblique', sideScroll: 'side-scrolling' },
  zh: { topdown: '俯视', angled45: '45° 斜俯视', sideScroll: '横版侧视' },
  ja: { topdown: '見下ろし視点', angled45: '45° 斜め視点', sideScroll: '横スクロール視点' },
}
