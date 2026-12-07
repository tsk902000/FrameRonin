import type { Lang } from '../../i18n/locales'

/**
 * Public pixel-art palettes for the fine editor's style palette tool, credited to their authors on Lospec.
 * Matching maps every visible pixel to the nearest palette colour in OKLab; alpha and size are kept, no dithering.
 */
export interface StylePalette {
  id: string
  name: string
  author: string
  source: string
  style: Readonly<Record<Lang, string>>
  colors: readonly string[]
}

const lospec = (slug: string) => `https://lospec.com/palette-list/${slug}`
const hexes = (list: string) => list.split(' ').map((hex) => `#${hex.toLowerCase()}`)

export const STYLE_PALETTES: readonly StylePalette[] = [
  {
    id: 'endesga-32', name: 'Endesga 32', author: 'ENDESGA', source: lospec('endesga-32'),
    style: { zh: '通用像素 · 角色扮演', en: 'All-round pixel art · RPG', ja: '汎用ドット絵・RPG' },
    colors: hexes('BE4A2F D77643 EAD4AA E4A672 B86F50 733E39 3E2731 A22633 E43B44 F77622 FEAE34 FEE761 63C74D 3E8948 265C42 193C3E '
      + '124E89 0099DB 2CE8F5 FFFFFF C0CBDC 8B9BB4 5A6988 3A4466 262B44 181425 FF0044 68386C B55088 F6757A E8B796 C28569'),
  },
  {
    id: 'sweetie-16', name: 'Sweetie 16', author: 'GrafxKid', source: lospec('sweetie-16'),
    style: { zh: '柔和糖果色', en: 'Soft candy colours', ja: 'やわらかなキャンディ色' },
    colors: hexes('1A1C2C 5D275D B13E53 EF7D57 FFCD75 A7F070 38B764 257179 29366F 3B5DC9 41A6F6 73EFF7 F4F4F4 94B0C2 566C86 333C57'),
  },
  {
    id: 'pico-8', name: 'PICO-8', author: 'Lexaloffle', source: lospec('pico-8'),
    style: { zh: '幻想主机 · 高对比', en: 'Fantasy console · high contrast', ja: 'ファンタジーコンソール・高コントラスト' },
    colors: hexes('000000 1D2B53 7E2553 008751 AB5236 5F574F C2C3C7 FFF1E8 FF004D FFA300 FFEC27 00E436 29ADFF 83769C FF77A8 FFCCAA'),
  },
  {
    id: 'nintendo-gameboy-bgb', name: 'Nintendo Gameboy (bgb)', author: 'bgb emulator (default palette)', source: lospec('nintendo-gameboy-bgb'),
    style: { zh: '四阶掌机绿', en: 'Four-shade handheld green', ja: '4階調の携帯機グリーン' },
    colors: hexes('081820 346856 88C070 E0F8D0'),
  },
  {
    id: 'ice-cream-gb', name: 'Ice Cream GB', author: 'Kerrie Lake', source: lospec('ice-cream-gb'),
    style: { zh: '四阶暖调甜点', en: 'Four-shade warm dessert', ja: '4階調の暖かいデザート色' },
    colors: hexes('7C3F58 EB6B6F F9A875 FFF6D3'),
  },
  {
    id: 'ink', name: 'Ink', author: 'AprilSundae', source: lospec('ink'),
    style: { zh: '冷调墨灰', en: 'Cool ink greys', ja: '寒色のインクグレー' },
    colors: hexes('1F1F29 413A42 596070 96A2B3 EAF0D8'),
  },
]

export const STYLE_MATCH_MAX_PIXELS = 4096 * 4096
const HEX = /^#[0-9a-f]{6}$/
const STORAGE_KEY = 'spritebook-fine-style-palettes'

export function stylePalette(id: string): StylePalette {
  return STYLE_PALETTES.find((palette) => palette.id === id) ?? STYLE_PALETTES[0]!
}

export function isPaletteHex(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

type Oklab = readonly [number, number, number]

const LINEAR = Float64Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/** sRGB (0–255) to OKLab (Björn Ottosson's published matrices). */
export function rgbToOklab(r: number, g: number, b: number): Oklab {
  const lr = LINEAR[r & 255]!, lg = LINEAR[g & 255]!, lb = LINEAR[b & 255]!
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function hexRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function validColors(colors: readonly string[]): void {
  if (!colors.length || !colors.every(isPaletteHex)) throw new Error('ERR_PALETTE_INVALID')
}

function nearest(lab: Oklab, palette: readonly Oklab[]): number {
  let best = 0
  let bestDistance = Infinity
  palette.forEach((entry, index) => {
    const d = (lab[0] - entry[0]) ** 2 + (lab[1] - entry[1]) ** 2 + (lab[2] - entry[2]) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = index
    }
  })
  return best
}

/** The palette colour (#rrggbb) perceptually nearest to an sRGB colour. */
export function nearestPaletteHex(r: number, g: number, b: number, colors: readonly string[]): string {
  validColors(colors)
  return colors[nearest(rgbToOklab(r, g, b), colors.map((hex) => rgbToOklab(...hexRgb(hex))))]!
}

/**
 * Maps every pixel with alpha above zero to its nearest palette colour (RGBA bytes in, new array out). Alpha is
 * copied unchanged and fully transparent pixels are left exactly as they were.
 */
export function matchPixels(data: Uint8ClampedArray, colors: readonly string[]): Uint8ClampedArray<ArrayBuffer> {
  validColors(colors)
  const rgb = colors.map(hexRgb)
  const labs = rgb.map((entry) => rgbToOklab(...entry))
  const cache = new Map<number, number>()
  const out = new Uint8ClampedArray(data)
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue
    const key = (out[i]! << 16) | (out[i + 1]! << 8) | out[i + 2]!
    let index = cache.get(key)
    if (index === undefined) {
      index = nearest(rgbToOklab(out[i]!, out[i + 1]!, out[i + 2]!), labs)
      cache.set(key, index)
    }
    const [r, g, b] = rgb[index]!
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
  }
  return out
}

/** A matched copy of a layer; the input ImageData is never modified. */
export function matchToStylePalette(image: ImageData, colors: readonly string[]): ImageData {
  if (image.width * image.height > STYLE_MATCH_MAX_PIXELS) throw new Error('ERR_PALETTE_TOO_LARGE')
  return new ImageData(matchPixels(image.data, colors), image.width, image.height)
}

/** The tool's remembered state: the chosen palette and any edited swatches, per browser. */
export interface StylePaletteMemory {
  selected: string
  edits: Readonly<Record<string, readonly string[]>>
}

/** Drops unknown palettes and edits that no longer fit their palette (wrong length or a malformed colour). */
export function sanitizeMemory(raw: unknown): StylePaletteMemory {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const selected = typeof value.selected === 'string' && STYLE_PALETTES.some((p) => p.id === value.selected)
    ? value.selected : STYLE_PALETTES[0]!.id
  const stored = value.edits && typeof value.edits === 'object' ? value.edits as Record<string, unknown> : {}
  const edits = Object.fromEntries(STYLE_PALETTES.flatMap((palette) => {
    const list: unknown = stored[palette.id]
    return Array.isArray(list) && list.length === palette.colors.length && list.every(isPaletteHex) ? [[palette.id, [...list]]] : []
  }))
  return { selected, edits }
}

export function loadMemory(): StylePaletteMemory {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return sanitizeMemory(stored ? JSON.parse(stored) : null)
  } catch {
    return sanitizeMemory(null)
  }
}

/** Returns false when the browser cannot store the edits (they still apply for this session). */
export function saveMemory(memory: StylePaletteMemory): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory))
    return true
  } catch {
    return false
  }
}

/** The swatches to use for a palette: the remembered edits, or the published colours. */
export function paletteColors(memory: StylePaletteMemory, id: string): readonly string[] {
  return memory.edits[id] ?? stylePalette(id).colors
}

export function withEdit(memory: StylePaletteMemory, id: string, index: number, hex: string): StylePaletteMemory {
  const current = paletteColors(memory, id)
  const color = hex.toLowerCase()
  if (!isPaletteHex(color) || index < 0 || index >= current.length) return memory
  return { ...memory, edits: { ...memory.edits, [id]: current.map((entry, i) => (i === index ? color : entry)) } }
}

export function withoutEdits(memory: StylePaletteMemory, id: string): StylePaletteMemory {
  return { ...memory, edits: Object.fromEntries(Object.entries(memory.edits).filter(([key]) => key !== id)) }
}
