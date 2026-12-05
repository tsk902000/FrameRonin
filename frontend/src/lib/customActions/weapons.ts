import type { Lang } from '../../i18n/locales'
import { WEAPON_TYPES, type WeaponType } from './catalog'
import { FIGURE_SCALE } from './poses'

/**
 * Original weapon appearance library. Every appearance is drawn procedurally so that the
 * weapon layer, the browser preview and the exported Godot textures stay pixel-identical.
 */
export const MATERIALS = ['wood', 'iron', 'gold'] as const
export const ELEMENTS = ['none', 'fire', 'ice', 'poison'] as const
export const SHAPES = [1, 2, 3] as const
export type Material = typeof MATERIALS[number]
export type Element = typeof ELEMENTS[number]
export type Shape = typeof SHAPES[number]

export interface WeaponVariant { id: string; type: WeaponType; material: Material; element: Element; shape: Shape; code: string }

const TYPE_CODE: Record<WeaponType, string> = { sword: 'SWD', dagger: 'DGR', spear: 'SPR', axe: 'AXE', bow: 'BOW', staff: 'STF' }
const MATERIAL_CODE: Record<Material, string> = { wood: 'W', iron: 'I', gold: 'G' }
const ELEMENT_CODE: Record<Element, string> = { none: 'N', fire: 'F', ice: 'C', poison: 'P' }

export const WEAPON_LIBRARY: readonly WeaponVariant[] = WEAPON_TYPES.flatMap(type => MATERIALS.flatMap(material => ELEMENTS.flatMap(element =>
  SHAPES.map(shape => ({
    id: `${type}-${material}-${element}-${shape}`, type, material, element, shape,
    code: `${TYPE_CODE[type]}-${MATERIAL_CODE[material]}${ELEMENT_CODE[element]}${shape}`,
  })))))

const BY_ID = new Map(WEAPON_LIBRARY.map(variant => [variant.id, variant]))

export function variantById(id: string | null | undefined): WeaponVariant | undefined {
  return id ? BY_ID.get(id) : undefined
}

export function defaultVariantId(type: WeaponType): string {
  return `${type}-iron-none-1`
}

export function variantsOfType(type: WeaponType): WeaponVariant[] {
  return WEAPON_LIBRARY.filter(variant => variant.type === type)
}

const WORDS: Record<Lang, Record<WeaponType | Material | Element, string>> = {
  en: { sword: 'Sword', dagger: 'Dagger', spear: 'Spear', axe: 'Axe', bow: 'Bow', staff: 'Staff', wood: 'Wood', iron: 'Iron', gold: 'Gold', none: 'Plain', fire: 'Fire', ice: 'Ice', poison: 'Poison' },
  zh: { sword: '剑', dagger: '短剑', spear: '长枪', axe: '斧头', bow: '弓', staff: '法杖', wood: '木头', iron: '铁制', gold: '黄金', none: '无属性', fire: '火焰', ice: '冰', poison: '毒' },
  ja: { sword: '剣', dagger: '短剣', spear: '槍', axe: '斧', bow: '弓', staff: '杖', wood: '木', iron: '鉄', gold: '金', none: '無属性', fire: '炎', ice: '氷', poison: '毒' },
}

export function weaponWord(lang: Lang, key: WeaponType | Material | Element): string {
  return WORDS[lang][key]
}

export function variantLabel(variant: WeaponVariant, lang: Lang): string {
  const words = WORDS[lang]
  return `${words[variant.element]} · ${words[variant.material]} · ${words[variant.type]} · ${variant.code}`
}

const LENGTH: Record<WeaponType, number> = { sword: 0.62, dagger: 0.36, spear: 1.15, axe: 0.66, bow: 0.8, staff: 1 }

export function weaponLength(type: WeaponType, cell: number): number {
  return Math.max(6, cell * FIGURE_SCALE * LENGTH[type])
}

const MATERIAL_COLORS: Record<Material, { main: string; light: string; dark: string }> = {
  wood: { main: '#a8743a', light: '#d4a05e', dark: '#5e3a17' },
  iron: { main: '#a9b3bd', light: '#eef3f7', dark: '#4f5964' },
  gold: { main: '#e2b12a', light: '#fff0a3', dark: '#8a6110' },
}
const ELEMENT_COLORS: Record<Exclude<Element, 'none'>, { glow: string; spark: string }> = {
  fire: { glow: '#ff7a1a', spark: '#ffd23a' },
  ice: { glow: '#7fdcff', spark: '#ffffff' },
  poison: { glow: '#6fd13a', spark: '#2f8f1a' },
}
const SHAFT = '#7a4a22'
const GRIP = '#5a3a22'
const OUTLINE = '#22170e'

type Point = readonly [number, number]
type Colors = typeof MATERIAL_COLORS[Material]

interface Pen { ctx: CanvasRenderingContext2D; length: number; line: number }

function shape(pen: Pen, points: readonly Point[], fill: string) {
  const { ctx, length } = pen
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x * length, y * length) : ctx.moveTo(x * length, y * length))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = pen.line
  ctx.strokeStyle = OUTLINE
  ctx.stroke()
}

function bar(pen: Pen, x: number, from: number, to: number, width: number, fill: string) {
  shape(pen, [[x - width / 2, from], [x + width / 2, from], [x + width / 2, to], [x - width / 2, to]], fill)
}

function bladePoints(form: Shape, width: number, tip: number): Point[] {
  if (form === 3) return [[-width, -0.06], [width * 0.6, -0.06], [width * 2.6, tip * 0.55], [width * 3.4, tip], [width * 1.2, tip * 0.6], [-width, -0.3]]
  return [[-width, -0.06], [width, -0.06], [width, tip + 0.1], [0, tip], [-width, tip + 0.1]]
}

function drawSword(pen: Pen, variant: WeaponVariant, colors: Colors) {
  const width = variant.shape === 2 ? 0.08 : 0.055
  shape(pen, [[-0.035, 0.11], [0.035, 0.11], [0.035, 0.17], [-0.035, 0.17]], colors.dark)
  bar(pen, 0, -0.02, 0.12, 0.05, GRIP)
  const guard = variant.shape === 2 ? 0.17 : 0.13
  shape(pen, [[-guard, -0.06], [guard, -0.06], [guard, -0.02], [-guard, -0.02]], colors.dark)
  const blade = bladePoints(variant.shape, width, -0.95)
  shape(pen, blade, colors.main)
  if (variant.shape !== 3) bar(pen, 0, -0.08, -0.82, width * 0.5, colors.light)
  return blade
}

function drawSpear(pen: Pen, variant: WeaponVariant, colors: Colors) {
  bar(pen, 0, 0.35, -0.7, 0.04, variant.material === 'wood' ? colors.main : SHAFT)
  const leaf: Point[] = [[0, -0.97], [0.05, -0.82], [0, -0.69], [-0.05, -0.82]]
  if (variant.shape === 3) {
    bar(pen, -0.07, -0.72, -0.9, 0.03, colors.main)
    bar(pen, 0.07, -0.72, -0.9, 0.03, colors.main)
    shape(pen, [[-0.09, -0.7], [0.09, -0.7], [0.09, -0.74], [-0.09, -0.74]], colors.dark)
  }
  if (variant.shape === 2) shape(pen, [[0.02, -0.79], [0.16, -0.86], [0.19, -0.71], [0.02, -0.73]], colors.main)
  shape(pen, leaf, colors.main)
  shape(pen, [[-0.035, -0.67], [0.035, -0.67], [0.035, -0.71], [-0.035, -0.71]], colors.dark)
  return leaf
}

function drawAxe(pen: Pen, variant: WeaponVariant, colors: Colors) {
  bar(pen, 0, 0.15, -0.88, 0.045, variant.material === 'wood' ? colors.main : SHAFT)
  const single: Point[] = variant.shape === 3
    ? [[0.02, -0.88], [0.13, -0.94], [0.24, -0.8], [0.22, -0.58], [0.1, -0.66], [0.02, -0.74]]
    : [[0.02, -0.88], [0.16, -0.97], [0.26, -0.8], [0.16, -0.62], [0.02, -0.72]]
  if (variant.shape === 2) shape(pen, single.map(([x, y]) => [-x, y] as Point), colors.main)
  shape(pen, single, colors.main)
  bar(pen, 0.19, -0.9, -0.7, 0.025, colors.light)
  return single
}

function drawBow(pen: Pen, variant: WeaponVariant, colors: Colors) {
  const { ctx, length } = pen
  const tip = variant.shape === 3 ? 0.56 : 0.48
  const bend = variant.shape === 2 ? 0.34 : 0.26
  const end = variant.shape === 2 ? -0.04 * length : 0
  ctx.beginPath()
  ctx.moveTo(0, -tip * length)
  ctx.lineTo(0, tip * length)
  ctx.lineWidth = Math.max(1, pen.line * 0.8)
  ctx.strokeStyle = '#e8e0c8'
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(end, -tip * length)
  ctx.quadraticCurveTo(bend * length, 0, end, tip * length)
  ctx.lineWidth = Math.max(2, length * 0.05) + pen.line * 2
  ctx.strokeStyle = OUTLINE
  ctx.stroke()
  ctx.lineWidth = Math.max(1, length * 0.05)
  ctx.strokeStyle = colors.main
  ctx.stroke()
  bar(pen, bend * 0.5, -0.06, 0.06, 0.06, GRIP)
  return [[bend * 0.4, -tip * 0.8], [bend * 0.6, -tip * 0.3], [bend * 0.6, tip * 0.3], [bend * 0.4, tip * 0.8]] as Point[]
}

function drawStaff(pen: Pen, variant: WeaponVariant, colors: Colors) {
  const { ctx, length } = pen
  bar(pen, 0, 0.42, -0.56, 0.045, variant.material === 'gold' ? colors.dark : SHAFT)
  const gem = variant.element === 'none' ? '#8fb8ff' : ELEMENT_COLORS[variant.element].glow
  if (variant.shape === 2) {
    ctx.beginPath()
    ctx.arc(0.07 * length, -0.6 * length, 0.07 * length, Math.PI, Math.PI * 2.2)
    ctx.lineWidth = Math.max(2, length * 0.045)
    ctx.strokeStyle = colors.main
    ctx.stroke()
  }
  const crown: Point[] = variant.shape === 3
    ? [[0, -0.8], [0.055, -0.67], [0, -0.56], [-0.055, -0.67]]
    : [[-0.07, -0.6], [-0.05, -0.68], [0, -0.73], [0.05, -0.68], [0.07, -0.6], [0, -0.56]]
  shape(pen, crown, variant.shape === 3 ? gem : colors.main)
  if (variant.shape !== 3) {
    ctx.beginPath()
    ctx.arc(0, -0.645 * length, 0.04 * length, 0, Math.PI * 2)
    ctx.fillStyle = gem
    ctx.fill()
  }
  return crown
}

function elementOverlay(pen: Pen, element: Element, area: readonly Point[]) {
  if (element === 'none') return
  const { ctx, length } = pen
  const colors = ELEMENT_COLORS[element]
  ctx.save()
  ctx.globalAlpha = 0.5
  ctx.beginPath()
  area.forEach(([x, y], i) => i ? ctx.lineTo(x * length, y * length) : ctx.moveTo(x * length, y * length))
  ctx.closePath()
  ctx.fillStyle = colors.glow
  ctx.fill()
  ctx.restore()
  const dot = Math.max(1, Math.round(length / 24))
  ctx.fillStyle = colors.spark
  area.slice(0, 4).forEach(([x, y], i) => ctx.fillRect((x + (i % 2 ? 0.05 : -0.05)) * length, (y - 0.03) * length, dot, dot))
}

/** Draws a weapon with its grip at the origin, pointing toward -y; +x is the leading edge. */
export function drawWeapon(ctx: CanvasRenderingContext2D, variant: WeaponVariant, length: number) {
  const pen: Pen = { ctx, length, line: Math.max(1, length / 40) }
  const colors = MATERIAL_COLORS[variant.material]
  ctx.save()
  ctx.lineJoin = 'round'
  const area = variant.type === 'sword' || variant.type === 'dagger' ? drawSword(pen, variant, colors)
    : variant.type === 'spear' ? drawSpear(pen, variant, colors)
      : variant.type === 'axe' ? drawAxe(pen, variant, colors)
        : variant.type === 'bow' ? drawBow(pen, variant, colors) : drawStaff(pen, variant, colors)
  elementOverlay(pen, variant.element, area)
  ctx.restore()
}

const thumbnails = new Map<string, string>()

/** Cached thumbnail for pickers; the weapon is drawn diagonally to fit a square. */
export function weaponThumbnail(variant: WeaponVariant, size = 48): string {
  const key = `${variant.id}:${size}`
  const cached = thumbnails.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.translate(size / 2, size / 2)
  ctx.rotate(Math.PI / 4)
  ctx.translate(0, size * 0.32)
  drawWeapon(ctx, variant, size * 0.78)
  const url = canvas.toDataURL('image/png')
  thumbnails.set(key, url)
  return url
}
