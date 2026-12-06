import { theme as antdTheme, type ThemeConfig } from 'antd'
import type { Lang } from '../i18n/locales'

/**
 * Site themes: the original three (wasteland, forest, ocean) plus a dark, a paper, a light neutral and a red one.
 * Each theme drives the antd tokens here and the page colours through CSS variables (siteThemes.css), keyed by
 * `data-site-theme` on <html> so modals and drawers rendered outside the layout follow it too.
 */
export const SITE_THEMES = ['wasteland', 'forest', 'ocean', 'midnight', 'paper', 'neutral', 'crimson'] as const
export type HomeTheme = typeof SITE_THEMES[number]

export const DEFAULT_SITE_THEME: HomeTheme = 'wasteland'
export const SITE_THEME_STORAGE_KEY = 'frameronin-theme'

interface Palette {
  primary: string
  hover: string
  active: string
  border: string
  borderSecondary: string
  container: string
  layout: string
  text: string
  textSecondary: string
  dark?: boolean
}

const WASTELAND: Palette = {
  primary: '#b55233', hover: '#c45c3e', active: '#9a4529', border: '#9a8b78', borderSecondary: '#b8a898',
  container: '#ede6dc', layout: '#c9bfb0', text: '#3d3428', textSecondary: '#6b5d4d',
}

const PALETTES: Readonly<Record<HomeTheme, Palette>> = {
  wasteland: WASTELAND,
  forest: { ...WASTELAND, primary: '#326e51', hover: '#326e51', active: '#326e51', container: '#edf5ee', layout: '#c8d9c9' },
  ocean: { ...WASTELAND, primary: '#24608b', hover: '#24608b', active: '#24608b', container: '#f0f6fa', layout: '#c4d7e4' },
  midnight: {
    primary: '#7c9cff', hover: '#9bb3ff', active: '#5f7fe6', border: '#3a4152', borderSecondary: '#2c3240',
    container: '#1b1f2a', layout: '#11141b', text: '#e4e7ef', textSecondary: '#a3aabb', dark: true,
  },
  paper: {
    primary: '#7a4e2d', hover: '#8c5c37', active: '#633e22', border: '#cdbfa6', borderSecondary: '#e0d5c0',
    container: '#fffaf0', layout: '#f3ead8', text: '#2f2a22', textSecondary: '#6b6152',
  },
  neutral: {
    primary: '#3d63dd', hover: '#5479e6', active: '#2f50bf', border: '#cfd3da', borderSecondary: '#e3e6eb',
    container: '#ffffff', layout: '#eef0f3', text: '#1f2329', textSecondary: '#5b6270',
  },
  crimson: {
    primary: '#b3261e', hover: '#c73a31', active: '#8f1d17', border: '#c9a3a0', borderSecondary: '#e2c8c5',
    container: '#fbf1f0', layout: '#ecd6d3', text: '#3a1f1d', textSecondary: '#6e4a47',
  },
}

const LABELS: Readonly<Record<HomeTheme, Readonly<Record<Lang, string>>>> = {
  wasteland: { en: 'Wasteland', zh: '废土', ja: '荒野' },
  forest: { en: 'Forest', zh: '森林', ja: '森林' },
  ocean: { en: 'Ocean', zh: '海洋', ja: '海洋' },
  midnight: { en: 'Midnight (dark)', zh: '午夜（深色）', ja: 'ミッドナイト（ダーク）' },
  paper: { en: 'Paper', zh: '纸张', ja: 'ペーパー' },
  neutral: { en: 'Neutral light', zh: '中性浅色', ja: 'ニュートラル（ライト）' },
  crimson: { en: 'Crimson', zh: '绯红', ja: 'クリムゾン' },
}

export function isSiteTheme(value: unknown): value is HomeTheme {
  return typeof value === 'string' && (SITE_THEMES as readonly string[]).includes(value)
}

export function siteThemeOptions(lang: Lang): { value: HomeTheme; label: string }[] {
  return SITE_THEMES.map(value => ({ value, label: LABELS[value][lang] }))
}

export function isDarkSiteTheme(theme: HomeTheme): boolean {
  return PALETTES[theme].dark === true
}

/** The theme this browser chose last, or the default when none (or an unknown one) is stored. */
export function readSiteTheme(): HomeTheme {
  try {
    const stored = localStorage.getItem(SITE_THEME_STORAGE_KEY)
    return isSiteTheme(stored) ? stored : DEFAULT_SITE_THEME
  } catch {
    return DEFAULT_SITE_THEME
  }
}

/** Remembers the theme for this browser; false when storage is unavailable (the theme still applies this session). */
export function storeSiteTheme(theme: HomeTheme): boolean {
  try {
    localStorage.setItem(SITE_THEME_STORAGE_KEY, theme)
    return true
  } catch {
    return false
  }
}

/** Marks <html> with the theme so CSS variables, native controls and portals follow it. */
export function applySiteTheme(theme: HomeTheme, root: HTMLElement = document.documentElement): void {
  root.dataset.siteTheme = theme
  root.style.colorScheme = isDarkSiteTheme(theme) ? 'dark' : 'light'
}

/** antd tokens of a theme; the dark theme also switches antd to its dark algorithm. */
export function siteThemeConfig(theme: HomeTheme): ThemeConfig {
  const p = PALETTES[theme]
  return {
    ...(p.dark ? { algorithm: antdTheme.darkAlgorithm } : {}),
    token: {
      colorPrimary: p.primary, colorPrimaryHover: p.hover, colorPrimaryActive: p.active, colorBorder: p.border,
      colorBorderSecondary: p.borderSecondary, colorBgContainer: p.container, colorBgLayout: p.layout,
      colorText: p.text, colorTextSecondary: p.textSecondary,
    },
    components: {
      Card: { headerBg: 'transparent' },
      Steps: { colorPrimary: p.primary, colorText: p.text, colorTextDescription: p.textSecondary },
    },
  }
}
