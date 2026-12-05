// Original emote bubble art for the exported NPC runtime: one speech bubble per
// emote, drawn from small hand-made pixel patterns, packed into a single strip
// (npc_runtime/emotes.png). The order of NPC_EMOTES is the order of the cells.
import { NPC_EMOTES, type NpcEmote } from './npcLibrary'
import { encodePng } from './worldRasters'

export const EMOTE_CELL = 24
const ICON_SCALE = 2
const ICON_SIZE = 7

type Rgb = readonly [number, number, number]
interface Icon { rows: readonly string[]; main: Rgb; dark: Rgb }

const INK: Rgb = [43, 36, 32]
const FACE: Rgb = [244, 196, 64]

/** 7×7 patterns: '#' main colour, 'o' dark detail, '.' bubble background. */
const ICONS: Readonly<Record<NpcEmote, Icon>> = {
  happy: { rows: ['.#####.', '##o#o##', '#######', '#o###o#', '##ooo##', '.#####.', '.......'], main: FACE, dark: INK },
  sad: { rows: ['.#####.', '##o#o##', '#######', '##ooo##', '#o###o#', '.#####.', '.......'], main: [150, 182, 222], dark: INK },
  angry: { rows: ['.#...#.', '##...##', '.......', '.......', '.......', '##...##', '.#...#.'], main: [214, 58, 47], dark: INK },
  surprised: { rows: ['.#####.', '##o#o##', '#######', '###o###', '##o#o##', '###o###', '.#####.'], main: FACE, dark: INK },
  question: { rows: ['..###..', '.#...#.', '.....#.', '...##..', '...#...', '.......', '...#...'], main: [58, 110, 196], dark: INK },
  alert: { rows: ['...#...', '..###..', '..###..', '...#...', '...#...', '.......', '...#...'], main: [214, 58, 47], dark: INK },
  love: { rows: ['.......', '.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], main: [228, 82, 128], dark: INK },
  music: { rows: ['...####', '...#..#', '...#..#', '...#..#', '.###.##', '####.##', '.##....'], main: [128, 84, 186], dark: INK },
  sweat: { rows: ['...#...', '..###..', '..###..', '.#####.', '.##o##.', '.#####.', '..###..'], main: [110, 190, 230], dark: [236, 248, 255] },
  sleep: { rows: ['#######', '.....#.', '....#..', '...#...', '..#....', '.#.....', '#######'], main: [70, 96, 170], dark: INK },
  idea: { rows: ['..###..', '.#####.', '.#####.', '.#####.', '..###..', '..ooo..', '..ooo..'], main: [250, 214, 70], dark: [120, 110, 96] },
  dots: { rows: ['.......', '.......', '.......', '#..#..#', '.......', '.......', '.......'], main: [96, 96, 104], dark: INK },
}

const BUBBLE: Rgb = [252, 250, 244]

function put(pixels: Uint8Array, width: number, x: number, y: number, color: Rgb): void {
  pixels.set([color[0], color[1], color[2], 255], (y * width + x) * 4)
}

/** Rounded bubble (rows 1–18) with a small tail under its centre, outlined in ink. */
function drawBubble(pixels: Uint8Array, width: number, ox: number): void {
  const body = (x: number, y: number) => x >= 1 && x <= 22 && y >= 1 && y <= 18 && !((x === 1 || x === 22) && (y === 1 || y === 18))
  const tail = (x: number, y: number) => y >= 19 && y <= 21 && Math.abs(x - 11.5) <= 21.5 - y
  const filled = (x: number, y: number) => body(x, y) || tail(x, y)
  for (let y = 0; y < EMOTE_CELL; y++) for (let x = 0; x < EMOTE_CELL; x++) {
    if (!filled(x, y)) continue
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !filled(x + dx, y + dy))
    put(pixels, width, ox + x, y, edge ? INK : BUBBLE)
  }
}

function drawIcon(pixels: Uint8Array, width: number, ox: number, icon: Icon): void {
  const left = ox + Math.floor((EMOTE_CELL - ICON_SIZE * ICON_SCALE) / 2), top = 3
  icon.rows.forEach((row, ry) => Array.from(row).forEach((ch, rx) => {
    if (ch === '.') return
    for (let sy = 0; sy < ICON_SCALE; sy++) for (let sx = 0; sx < ICON_SCALE; sx++) {
      put(pixels, width, left + rx * ICON_SCALE + sx, top + ry * ICON_SCALE + sy, ch === 'o' ? icon.dark : icon.main)
    }
  }))
}

export interface EmoteStrip { width: number; height: number; pixels: Uint8Array; png: Uint8Array }

let cached: EmoteStrip | null = null

/** The emote strip: one EMOTE_CELL × EMOTE_CELL cell per emote, in NPC_EMOTES order (cached; do not modify). */
export function emoteStrip(): EmoteStrip {
  if (cached) return cached
  const width = EMOTE_CELL * NPC_EMOTES.length, height = EMOTE_CELL
  const pixels = new Uint8Array(width * height * 4)
  NPC_EMOTES.forEach((emote, i) => {
    drawBubble(pixels, width, i * EMOTE_CELL)
    drawIcon(pixels, width, i * EMOTE_CELL, ICONS[emote])
  })
  cached = { width, height, pixels, png: encodePng(width, height, 6, 8, pixels) }
  return cached
}

/** Pixel offset of an emote's cell in the strip. */
export function emoteOffset(emote: NpcEmote): number {
  return NPC_EMOTES.indexOf(emote) * EMOTE_CELL
}
