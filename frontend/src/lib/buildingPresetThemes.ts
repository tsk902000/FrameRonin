// Original seasonal and time-of-day looks for the building preset library. Every look is a small, deterministic
// transform of a preset's parameters (palette tints plus one or two settings), so each class × variant gets four
// more presets without any stored data.
import type { BuildParams, Trilingual } from './buildingTypes'
import { shade } from './buildingBodies'

export const PRESET_THEMES = ['spring', 'autumn', 'winter', 'dusk'] as const
export type PresetTheme = typeof PRESET_THEMES[number]
/** 'classic' is the untinted look of the five core variants. */
export type PresetLook = PresetTheme | 'classic'

export const LOOK_LABELS: Readonly<Record<PresetLook, Trilingual>> = {
  classic: { zh: '经典', en: 'Classic', ja: 'クラシック' },
  spring: { zh: '春景', en: 'Spring', ja: '春景色' },
  autumn: { zh: '秋色', en: 'Autumn', ja: '秋色' },
  winter: { zh: '雪冬', en: 'Winter', ja: '雪の冬' },
  dusk: { zh: '暮色', en: 'Dusk', ja: '夕暮れ' },
}

/**
 * Extra search words per look (beyond its three labels). None of them repeats a variant, roof, category or feature
 * word, so a query such as "standard" (variant 0) or "lantern" (the lanterns flag) keeps its own meaning.
 */
export const LOOK_KEYWORDS: Readonly<Record<PresetLook, string>> = {
  classic: 'classic 经典 クラシック',
  spring: 'spring blossom green 春 花 新緑',
  autumn: 'autumn fall maple harvest 秋 枫 紅葉',
  winter: 'winter snow snowy frost 冬 雪 霜',
  dusk: 'dusk evening sunset 黄昏 傍晚 夕方',
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Linear blend of two #rrggbb colours (t = 0 keeps `from`). */
export function mixColor(from: string, to: string, t: number): string {
  const a = parseInt(from.slice(1), 16), b = parseInt(to.slice(1), 16)
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t)
  return '#' + [16, 8, 0].map(s => channel(s).toString(16).padStart(2, '0')).join('')
}

const THEMES: Readonly<Record<PresetTheme, (p: BuildParams) => BuildParams>> = {
  spring: p => ({ ...p, wall: mixColor(p.wall, '#f4efe2', 0.15), tile: mixColor(p.tile, '#5f8f5a', 0.35), accent: mixColor(p.accent, '#d97a8c', 0.5) }),
  autumn: p => ({
    ...p, wall: mixColor(p.wall, '#c79a64', 0.2), tile: mixColor(p.tile, '#9b4a2a', 0.4), trim: shade(p.trim, -0.1), accent: mixColor(p.accent, '#d8902f', 0.5),
  }),
  winter: p => ({
    ...p, wall: mixColor(p.wall, '#d7dde2', 0.25), tile: mixColor(p.tile, '#e8eef2', 0.55), chimney: true,
    roofPitch: round2(Math.min(1.4, Math.max(0.2, p.roofPitch + 0.15))),
  }),
  dusk: p => ({
    ...p, wall: shade(p.wall, -0.18), tile: mixColor(p.tile, '#3a3550', 0.35), trim: shade(p.trim, -0.2), accent: mixColor(p.accent, '#e0a040', 0.6), lanterns: true,
  }),
}

/** A preset's parameters in one of the four looks. */
export function themedParams(p: BuildParams, theme: PresetTheme): BuildParams {
  return THEMES[theme](p)
}
