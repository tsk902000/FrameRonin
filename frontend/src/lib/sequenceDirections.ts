import type { Lang } from '../i18n/locales'

/** Screen-space facings: north is away from the camera (top of the screen), south faces the camera. */
export type CompassDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'
export type FacingChoice = CompassDirection | 'unspecified'

type Words = Readonly<Record<Lang, string>>

export interface CompassEntry {
  id: CompassDirection
  /** Arrow rotation in degrees, 0 pointing up. */
  rotation: number
  short: Words
  label: Words
}

const w = (en: string, zh: string, ja: string): Words => ({ en, zh, ja })

/** The four cardinal labels match the earlier Facing select so saved prompts read the same. */
export const COMPASS: readonly CompassEntry[] = [
  { id: 'N', rotation: 0, short: w('N', '北', '北'), label: w('Away from the camera', '背向镜头', 'カメラに背を向ける') },
  { id: 'NE', rotation: 45, short: w('NE', '东北', '北東'), label: w('Three-quarter back, turned right', '斜后方45°，偏右', '右向きの斜め後ろ') },
  { id: 'E', rotation: 90, short: w('E', '东', '東'), label: w('Right', '右', '右') },
  { id: 'SE', rotation: 135, short: w('SE', '东南', '南東'), label: w('Three-quarter front, turned right', '斜前方45°，偏右', '右向きの斜め前') },
  { id: 'S', rotation: 180, short: w('S', '南', '南'), label: w('Toward the camera', '朝向镜头', 'カメラ正面') },
  { id: 'SW', rotation: -135, short: w('SW', '西南', '南西'), label: w('Three-quarter front, turned left', '斜前方45°，偏左', '左向きの斜め前') },
  { id: 'W', rotation: -90, short: w('W', '西', '西'), label: w('Left', '左', '左') },
  { id: 'NW', rotation: -45, short: w('NW', '西北', '北西'), label: w('Three-quarter back, turned left', '斜后方45°，偏左', '左向きの斜め後ろ') },
]

/** 3 × 3 picker layout; the centre cell is "unspecified" (keep the reference facing). */
export const COMPASS_GRID: readonly (CompassDirection | null)[] = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE']

/** Order of the Facing select: unspecified first, then the earlier four, then the diagonals. */
export const FACING_CHOICES: readonly FacingChoice[] = ['unspecified', 'W', 'E', 'S', 'N', 'SW', 'SE', 'NW', 'NE']

export const FACING_LABEL = w('Facing', '朝向', '向き')
export const UNSPECIFIED_LABEL = w('Unspecified (keep the reference facing)', '不指定（沿用参考图朝向）', '指定なし（参照画像の向きのまま）')

export function compassEntry(id: CompassDirection): CompassEntry {
  const entry = COMPASS.find(item => item.id === id)
  if (!entry) throw new Error('Unknown direction ' + id)
  return entry
}

export function facingName(choice: FacingChoice, lang: Lang): string {
  return choice === 'unspecified' ? UNSPECIFIED_LABEL[lang] : compassEntry(choice).label[lang]
}

/** "Facing · Right" style line appended to a motion block; empty when unspecified. */
export function facingLine(choice: FacingChoice, lang: Lang): string {
  return choice === 'unspecified' ? '' : `${FACING_LABEL[lang]} · ${compassEntry(choice).label[lang]}`
}

/** A preset's motion text followed by its facing line (none when unspecified). */
export function motionBlock(prompt: string, choice: FacingChoice, lang: Lang): string {
  return [prompt, facingLine(choice, lang)].filter(Boolean).join('\n')
}
