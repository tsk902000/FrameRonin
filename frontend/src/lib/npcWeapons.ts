// Original FrameRonin weapon pixel art for the local NPC library. Each weapon is
// drawn from a character map so the catalogue needs no bundled image files.
// Blades point to the right; the grip is where the character's hand holds it.

export const WEAPON_TYPES = ['sword', 'spear', 'bow', 'hammer', 'axe'] as const
export type WeaponType = typeof WEAPON_TYPES[number]

export interface WeaponDefinition {
  id: string
  type: WeaponType
  name: { en: string; zh: string; ja: string }
  grip: { x: number; y: number }
  rows: readonly string[]
  palette?: Readonly<Record<string, string>>
}

const BASE_PALETTE: Readonly<Record<string, string>> = {
  o: '#2b2230', b: '#e8eef2', s: '#9aa8b4', g: '#d9a441', h: '#6b4228', w: '#a0703c',
  r: '#c8333a', j: '#6fd19c', k: '#2f7d5b', x: '#f3e7c4', i: '#5d6670', d: '#3c4148',
}

const SWORD = [
  '.....o',
  '....ogo.ooooooooooooo',
  'ohhhhgobbbbbbbbbbbbbbo',
  '....ogossssssssssssso',
  '.....o..oooooooooooo',
]
const DAO = [
  '......o.......oooo',
  '.....ogo.ooooobbbbo',
  'ohhhhgobbbbbbbbbbbbo',
  '.....ogossssssssssso',
  '......o.ooooooooooo',
]
const SPEAR = [
  '..........................ooo',
  '.........................obbbo',
  'owwwwwwwwwwwwwwwwwwwwwwwwgbbbbbo',
  '.........................ossso',
  '..........................ooo',
]
const TASSEL_SPEAR = [
  '........................oo',
  '......................rrobbo',
  'owwwwwwwwwwwwwwwwwwwwwrgbbbbbo',
  '......................rrossso',
  '.......................r.oo',
]
const BOW = [
  '.oo......', '.xwo.....', '.x.wo....', '.x..wo...', '.x...wo..', '.x...wo..', '.x....wo.',
  '.x....hh.', '.x....hh.', '.x....hh.', '.x....wo.', '.x...wo..', '.x...wo..', '.x..wo...',
  '.x.wo....', '.xwo.....', '.oo......',
]
const HAMMER = [
  '...................oooooo',
  '...................oiiiio',
  '...................oiiiio',
  'ohhhhhhhhhhhhhhhhhhoiiiio',
  '...................oiiiio',
  '...................oddddo',
  '...................oooooo',
]
const AXE = [
  '..............oooo',
  '..............obbbo',
  '..............obbbbo',
  'ohhhhhhhhhhhhhobbbbo',
  '..............ossso',
  '..............ooo',
]
const BATTLE_AXE = [
  '...............ooo.ooo',
  '..............obbo.obbo',
  '..............obbbobbbo',
  'ohhhhhhhhhhhhhhhhhhhhhho',
  '..............osssosssso',
  '..............osso.osso',
  '...............ooo.ooo',
]

export const WEAPONS: readonly WeaponDefinition[] = [
  { id: 'iron-sword', type: 'sword', name: { en: 'Iron sword', zh: '铁剑', ja: '鉄の剣' }, grip: { x: 2, y: 2 }, rows: SWORD },
  { id: 'jade-sword', type: 'sword', name: { en: 'Jade sword', zh: '青玉剑', ja: '翡翠の剣' }, grip: { x: 2, y: 2 }, rows: SWORD,
    palette: { b: '#6fd19c', s: '#2f7d5b' } },
  { id: 'broad-dao', type: 'sword', name: { en: 'Broad dao', zh: '朴刀', ja: '朴刀' }, grip: { x: 2, y: 2 }, rows: DAO },
  { id: 'iron-spear', type: 'spear', name: { en: 'Iron spear', zh: '铁枪', ja: '鉄の槍' }, grip: { x: 9, y: 2 }, rows: SPEAR },
  { id: 'tassel-spear', type: 'spear', name: { en: 'Red-tassel spear', zh: '红缨枪', ja: '紅房の槍' }, grip: { x: 9, y: 2 }, rows: TASSEL_SPEAR },
  { id: 'short-bow', type: 'bow', name: { en: 'Short bow', zh: '短弓', ja: '短弓' }, grip: { x: 6, y: 8 }, rows: BOW },
  { id: 'horn-bow', type: 'bow', name: { en: 'Horn bow', zh: '角弓', ja: '角弓' }, grip: { x: 6, y: 8 }, rows: BOW,
    palette: { w: '#e2d3b0', h: '#7a2f2f' } },
  { id: 'war-hammer', type: 'hammer', name: { en: 'War hammer', zh: '战锤', ja: '戦鎚' }, grip: { x: 3, y: 3 }, rows: HAMMER },
  { id: 'bronze-maul', type: 'hammer', name: { en: 'Bronze maul', zh: '青铜锤', ja: '青銅の大鎚' }, grip: { x: 3, y: 3 }, rows: HAMMER,
    palette: { i: '#b7793a', d: '#7a4c1e' } },
  { id: 'hand-axe', type: 'axe', name: { en: 'Hand axe', zh: '手斧', ja: '手斧' }, grip: { x: 3, y: 3 }, rows: AXE },
  { id: 'battle-axe', type: 'axe', name: { en: 'Battle axe', zh: '双刃战斧', ja: '両刃の戦斧' }, grip: { x: 3, y: 3 }, rows: BATTLE_AXE },
]

export const WEAPON_IDS: ReadonlySet<string> = new Set(WEAPONS.map(weapon => weapon.id))

export function findWeapon(id: string): WeaponDefinition | undefined {
  return WEAPONS.find(weapon => weapon.id === id)
}

export function weaponSize(weapon: WeaponDefinition): { width: number; height: number } {
  return { width: Math.max(...weapon.rows.map(row => row.length)), height: weapon.rows.length }
}

/**
 * Draws the weapon at one canvas pixel per art pixel. With gripCentered the
 * canvas is padded so the grip pixel sits exactly in the middle, which lets a
 * centred Sprite2D/Sprite3D hold any weapon by its grip without offsets.
 */
export function weaponCanvas(weapon: WeaponDefinition, gripCentered = false): HTMLCanvasElement {
  const { width, height } = weaponSize(weapon)
  const { x: gx, y: gy } = weapon.grip
  const canvas = document.createElement('canvas')
  canvas.width = gripCentered ? 2 * Math.max(gx, width - gx - 1) + 1 : width
  canvas.height = gripCentered ? 2 * Math.max(gy, height - gy - 1) + 1 : height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const left = gripCentered ? (canvas.width - 1) / 2 - gx : 0
  const top = gripCentered ? (canvas.height - 1) / 2 - gy : 0
  const palette = { ...BASE_PALETTE, ...weapon.palette }
  weapon.rows.forEach((row, y) => {
    Array.from(row).forEach((char, x) => {
      const color = palette[char]
      if (!color) return
      ctx.fillStyle = color
      ctx.fillRect(left + x, top + y, 1, 1)
    })
  })
  return canvas
}

export function weaponPng(weapon: WeaponDefinition, gripCentered = false): Promise<Blob> {
  const canvas = weaponCanvas(weapon, gripCentered)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'))
}
