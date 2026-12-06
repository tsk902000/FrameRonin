import { wangInside } from './autotiles'

/**
 * Layout references of the themed terrain atlas (lab "tile 16/47"). Both are original, drawn here in code on a
 * 16 px grid, and share one feature block of mountain/cliff, wall, notch and decoration groups:
 * - `nine`: 16 × 8 cells (128 cells, 256 × 128 px): four 3 × 3 nine-grid islands that become Blob 47 sets.
 * - `tile16`: 16 × 9 cells (144 cells, 256 × 144 px): four 4 × 4 Wang pictures that become Wang 16 sets.
 */
export const THEME_CELL = 16
export const THEME_GROUPS = 4
export type ThemeLayoutId = 'nine' | 'tile16'
export const THEME_LAYOUT_IDS: readonly ThemeLayoutId[] = ['nine', 'tile16']

export interface ThemeCell {
  x: number
  y: number
}

export interface ThemeLayout {
  id: ThemeLayoutId
  /** Size in cells. */
  columns: number
  rows: number
  /** How the four flat transition groups are drawn and split. */
  flat: 'blob' | 'wang'
  /** Top-left cell of each flat group (3 × 3 islands, or 4 × 4 Wang pictures). */
  flatOrigins: readonly ThemeCell[]
  /** Top-left cell of the 8 × 8 feature block. */
  features: ThemeCell
}

export const THEME_LAYOUTS: Readonly<Record<ThemeLayoutId, ThemeLayout>> = {
  nine: { id: 'nine', columns: 16, rows: 8, flat: 'blob', flatOrigins: [{ x: 1, y: 1 }, { x: 4, y: 1 }, { x: 1, y: 4 }, { x: 4, y: 4 }], features: { x: 8, y: 0 } },
  tile16: { id: 'tile16', columns: 16, rows: 9, flat: 'wang', flatOrigins: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 5 }, { x: 4, y: 5 }], features: { x: 8, y: 0 } },
}

/** Pixel size of a layout reference. */
export function themeReferenceSize(id: ThemeLayoutId): { width: number; height: number } {
  const layout = THEME_LAYOUTS[id]
  return { width: layout.columns * THEME_CELL, height: layout.rows * THEME_CELL }
}

/**
 * Feature block, in cells from its top-left: a plateau (cliff top) island and a wall-top island on rows 1–3, their
 * faces on rows 4–6 and four decorations standing on ground on row 7. The cliff face runs left end, plain, notch,
 * uphill notch, right end, so the notches sit in a real cliff.
 */
export const THEME_FEATURES = {
  mesa: { x: 0, y: 1, columns: 5, rows: 3 },
  wall: { x: 5, y: 1, columns: 3, rows: 3 },
  cliffFace: { x: 0, y: 4, columns: 5, rows: 3 },
  wallFace: { x: 5, y: 4, columns: 3, rows: 3 },
  decorations: { x: 0, y: 7, count: 4 },
  /** Columns of the cliff face strip that form the 3 × 3 face piece, and the two notch columns. */
  cliffPiece: [0, 1, 4],
  notch: 2,
  uphillNotch: 3,
} as const

/**
 * Wang 16 picture: vertex terrain (1 = inside terrain) of a 5 × 5 corner grid whose 4 × 4 cells show every corner
 * combination exactly once, so one continuous picture holds a whole Wang set.
 */
export const WANG_PICTURE: readonly (readonly number[])[] = [
  [0, 0, 0, 1, 0], [0, 0, 1, 0, 0], [1, 0, 1, 1, 1], [0, 1, 1, 1, 0], [0, 0, 0, 1, 0],
]

/** Wang corner mask (NE 1, SE 2, SW 4, NW 8) of cell (x, y) of the picture. */
export function wangPictureMask(x: number, y: number): number {
  const v = WANG_PICTURE
  return v[y][x + 1] * 1 | v[y + 1][x + 1] * 2 | v[y + 1][x] * 4 | v[y][x] * 8
}

/** Placeholder colours of the flat groups, [inside, surrounding]. Group 1's inside is also the ground of the features. */
export const THEME_FLAT_COLOURS: readonly [string, string][] = [
  ['#4f9e3a', '#c9a36a'], ['#4f9e3a', '#3c78c8'], ['#8a8a86', '#4f9e3a'], ['#e0c27a', '#3c78c8'],
]
const GROUND = THEME_FLAT_COLOURS[0][0]
const COLOURS = {
  cliffTop: '#b09a72', cliffFace: '#6e5a48', cliffDark: '#4a3c30', cliffLight: '#8f7a64', cave: '#1f1a16',
  stepTread: '#cdbb98', stepRiser: '#7a6450', wallTop: '#c2b8a6', wallFace: '#9a8470', mortar: '#5a4a3e',
  rock: '#8a8a86', bush: '#2f7a2a', petal: '#e05a8a', petalAlt: '#f0d040', stump: '#7a5030', ring: '#a87a4a',
} as const

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const BAND = THEME_CELL / 4

function hash(x: number, y: number) {
  let h = Math.imul(x + 0x3c6ef372, 0x9e3779b1) ^ Math.imul(y + 0x1b873593, 0x85ebca6b)
  h ^= h >>> 13
  return (Math.imul(h, 0xc2b2ae35) >>> 0) % 5
}

/** A little deterministic texture so the agent reads the samples as materials, not flat colour. */
function shade(ctx: Context2D, x0: number, y0: number, width: number, height: number) {
  for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) {
    const n = hash(x, y)
    if (n > 1) continue
    ctx.fillStyle = n === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)'
    ctx.fillRect(x, y, 1, 1)
  }
}

function rect(ctx: Context2D, colour: string, x: number, y: number, width: number, height: number) {
  ctx.fillStyle = colour
  ctx.fillRect(x, y, width, height)
}

/** An island of `base` inside a band of `border`, covering `columns × rows` cells from cell (cx, cy). */
function drawIsland(ctx: Context2D, cell: ThemeCell, columns: number, rows: number, base: string, border: string) {
  const x0 = cell.x * THEME_CELL, y0 = cell.y * THEME_CELL, width = columns * THEME_CELL, height = rows * THEME_CELL
  rect(ctx, border, x0, y0, width, height)
  ctx.fillStyle = base
  ctx.beginPath()
  ctx.roundRect(x0 + BAND, y0 + BAND, width - BAND * 2, height - BAND * 2, BAND)
  ctx.fill()
  shade(ctx, x0, y0, width, height)
}

/** A 4 × 4 Wang picture: each cell is split by its corner terrains, continuous across the whole group. */
function drawWangGroup(ctx: Context2D, origin: ThemeCell, base: string, border: string) {
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    const inside = wangInside(wangPictureMask(cx, cy), THEME_CELL, THEME_CELL)
    const x0 = (origin.x + cx) * THEME_CELL, y0 = (origin.y + cy) * THEME_CELL
    for (let y = 0; y < THEME_CELL; y++) for (let x = 0; x < THEME_CELL; x++) rect(ctx, inside(x, y) ? base : border, x0 + x, y0 + y, 1, 1)
  }
  shade(ctx, origin.x * THEME_CELL, origin.y * THEME_CELL, 4 * THEME_CELL, 4 * THEME_CELL)
}

/** Draw the whole layout reference: an empty checkerboard, the flat groups and the feature block. */
export function drawThemeReference(ctx: Context2D, id: ThemeLayoutId): void {
  const layout = THEME_LAYOUTS[id]
  const { width, height } = themeReferenceSize(id)
  ctx.clearRect(0, 0, width, height)
  for (let y = 0; y < layout.rows; y++) for (let x = 0; x < layout.columns; x++) {
    rect(ctx, (x + y) % 2 ? '#d9d9d9' : '#f2f2f2', x * THEME_CELL, y * THEME_CELL, THEME_CELL, THEME_CELL)
  }
  THEME_FLAT_COLOURS.forEach(([base, border], group) => {
    const origin = layout.flatOrigins[group]
    if (layout.flat === 'blob') drawIsland(ctx, origin, 3, 3, base, border)
    else drawWangGroup(ctx, origin, base, border)
  })
  drawFeatures(ctx, layout.features)
}

function drawFeatures(ctx: Context2D, block: ThemeCell) {
  const at = (x: number, y: number): ThemeCell => ({ x: block.x + x, y: block.y + y })
  const f = THEME_FEATURES
  drawIsland(ctx, at(f.mesa.x, f.mesa.y), f.mesa.columns, f.mesa.rows, COLOURS.cliffTop, GROUND)
  drawIsland(ctx, at(f.wall.x, f.wall.y), f.wall.columns, f.wall.rows, COLOURS.wallTop, GROUND)
  drawCliffFace(ctx, at(f.cliffFace.x, f.cliffFace.y))
  drawWallFace(ctx, at(f.wallFace.x, f.wallFace.y))
  drawDecorations(ctx, at(f.decorations.x, f.decorations.y))
}

/** Rock face below the plateau: rounded ends, strata, a lip on top, a shadow at the foot, a cave and a stairway. */
function drawCliffFace(ctx: Context2D, origin: ThemeCell) {
  const x0 = origin.x * THEME_CELL, y0 = origin.y * THEME_CELL
  const width = THEME_FEATURES.cliffFace.columns * THEME_CELL, height = THEME_FEATURES.cliffFace.rows * THEME_CELL
  rect(ctx, GROUND, x0, y0, width, height)
  ctx.fillStyle = COLOURS.cliffFace
  ctx.beginPath()
  ctx.roundRect(x0 + BAND, y0, width - BAND * 2, height - BAND, [0, 0, BAND, BAND])
  ctx.fill()
  for (let y = y0 + 5; y < y0 + height - BAND; y += 5) rect(ctx, COLOURS.cliffDark, x0 + BAND, y, width - BAND * 2, 1)
  rect(ctx, COLOURS.cliffLight, x0 + BAND, y0, width - BAND * 2, 2)
  rect(ctx, COLOURS.cliffDark, x0 + BAND, y0 + height - BAND - 2, width - BAND * 2, 2)
  const notch = x0 + THEME_FEATURES.notch * THEME_CELL
  ctx.fillStyle = COLOURS.cave
  ctx.beginPath()
  ctx.roundRect(notch + 3, y0 + THEME_CELL + 2, THEME_CELL - 6, THEME_CELL * 2 - BAND - 2, [THEME_CELL / 2, THEME_CELL / 2, 0, 0])
  ctx.fill()
  const stairs = x0 + THEME_FEATURES.uphillNotch * THEME_CELL
  for (let y = y0; y < y0 + height - BAND; y += 4) {
    rect(ctx, COLOURS.stepTread, stairs + 2, y, THEME_CELL - 4, 3)
    rect(ctx, COLOURS.stepRiser, stairs + 2, y + 3, THEME_CELL - 4, 1)
  }
  shade(ctx, x0, y0, width, height)
}

/** Brick wall face below the wall top: courses of offset bricks, end pillars, a cap line and a footing. */
function drawWallFace(ctx: Context2D, origin: ThemeCell) {
  const x0 = origin.x * THEME_CELL, y0 = origin.y * THEME_CELL
  const width = THEME_FEATURES.wallFace.columns * THEME_CELL, height = THEME_FEATURES.wallFace.rows * THEME_CELL
  rect(ctx, GROUND, x0, y0, width, height)
  rect(ctx, COLOURS.wallFace, x0 + BAND, y0, width - BAND * 2, height - BAND)
  for (let course = 0; course * 4 < height - BAND; course++) {
    const y = y0 + course * 4
    rect(ctx, COLOURS.mortar, x0 + BAND, y + 3, width - BAND * 2, 1)
    for (let x = x0 + BAND + (course % 2 ? 4 : 0); x < x0 + width - BAND; x += 8) rect(ctx, COLOURS.mortar, x, y, 1, 3)
  }
  rect(ctx, COLOURS.wallTop, x0 + BAND, y0, width - BAND * 2, 2)
  rect(ctx, COLOURS.mortar, x0 + BAND, y0, 2, height - BAND)
  rect(ctx, COLOURS.mortar, x0 + width - BAND - 2, y0, 2, height - BAND)
  shade(ctx, x0, y0, width, height)
}

/** Four small objects on ground: a rock, a bush, flowers and a tree stump. */
function drawDecorations(ctx: Context2D, origin: ThemeCell) {
  const x0 = origin.x * THEME_CELL, y0 = origin.y * THEME_CELL
  rect(ctx, GROUND, x0, y0, THEME_FEATURES.decorations.count * THEME_CELL, THEME_CELL)
  const disc = (colour: string, cx: number, cy: number, r: number) => {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }
  disc(COLOURS.rock, x0 + 8, y0 + 9, 5)
  disc(COLOURS.bush, x0 + 24, y0 + 8, 6)
  for (const [dx, dy, colour] of [[4, 5, COLOURS.petal], [10, 4, COLOURS.petalAlt], [7, 10, COLOURS.petal], [12, 11, COLOURS.petalAlt]] as const) {
    disc(colour, x0 + 32 + dx, y0 + dy, 1.5)
  }
  disc(COLOURS.stump, x0 + 56, y0 + 9, 5)
  disc(COLOURS.ring, x0 + 56, y0 + 9, 2.5)
  shade(ctx, x0, y0, THEME_FEATURES.decorations.count * THEME_CELL, THEME_CELL)
}

export interface ThemeGroup {
  base: string
  border: string
}

export interface ThemeNames {
  /** Inside and surrounding terrain of the four flat groups; group 1's inside terrain is also the features' ground. */
  groups: readonly ThemeGroup[]
  cliff: string
  wall: string
}

const PLACES = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

/** The padded canvas the reference was sent on: its size and the whole-number scale of the layout band inside it. */
export interface ThemePromptFrame {
  width: number
  height: number
  scale: number
}

/** How the canvas is described: the plain reference, or the layout band on the padded agent canvas. */
function canvasLines(id: ThemeLayoutId, frame?: ThemePromptFrame): string[] {
  const { width, height } = themeReferenceSize(id)
  const layout = THEME_LAYOUTS[id]
  const cells = `${layout.columns} × ${layout.rows} cells`
  if (!frame || frame.scale < 1) {
    return [`It is ${width} × ${height} pixels on a 16-pixel grid (${cells}). Keep the layout exactly; empty checkerboard cells stay empty.`]
  }
  const band = `${width * frame.scale} × ${height * frame.scale}`
  return [
    `The canvas is ${frame.width} × ${frame.height} pixels (3:2). The layout is the ${band} band across its middle, on a ${THEME_CELL * frame.scale}-pixel grid (${cells}).`,
    'The flat grey bands outside the layout are only padding: keep them flat grey and keep the output at this 3:2 shape. Keep the layout exactly where it is; empty checkerboard cells stay empty.',
  ]
}

/** The agent request: restyle the reference without moving anything. */
export function themePrompt(theme: string, names: ThemeNames, id: ThemeLayoutId, frame?: ThemePromptFrame): string {
  const layout = THEME_LAYOUTS[id]
  const ground = names.groups[0]?.base ?? 'ground'
  const flat = layout.flat === 'blob'
    ? 'Left half: four 3 × 3 groups, each an island of one terrain surrounded by a band of another, on an empty checkerboard.'
    : 'Left half: four 4 × 4 groups, each one continuous picture of two terrains meeting along smooth curves; keep every curve where it is.'
  return [
    `Restyle the attached tile layout reference into a ${theme.trim() || 'fantasy'} pixel-art terrain set.`,
    ...canvasLines(id, frame),
    flat,
    ...names.groups.map((group, index) => `Group ${index + 1} (${PLACES[index]}): ${group.base} inside, ${group.border} around it.`),
    `Right half: a raised plateau of ${names.cliff} and a wall whose top is ${names.wall}, both ringed by ${ground}; under the plateau its vertical cliff face`
      + ' (left end, plain face, a cave notch, a stairway notch climbing up, right end); under the wall top its wall face;',
    `on the bottom row four small decorations on ${ground}: a rock, a bush, flowers and a tree stump.`,
    'Only change materials and colours. Keep the edges seamless where cells meet. No text, grid lines, characters or new shapes.',
  ].join('\n')
}
