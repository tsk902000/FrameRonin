import type { TileProp } from './tileProps'

/**
 * Cliff and wall faces: below every southern edge of a raised area (a plateau or a wall top) a vertical
 * face `height` tiles tall is laid out from a 3 × 3 palette piece. Piece rows are top / middle / bottom,
 * piece columns are left end / middle / right end of a face run. Notches (1 × 3 columns such as a cave
 * mouth or a stairway) can be set into the middle of face runs automatically.
 */
export const FACE_MIN_HEIGHT = 1
export const FACE_MAX_HEIGHT = 12
export const FACE_PIECE_SIDE = 3
/** A face run gets one notch per this many middle columns (at least one when it has a middle column). */
export const NOTCH_SPACING = 4
/** Most notch props the faces tool cycles through. */
export const MAX_FACE_NOTCHES = 4

export interface FaceOptions {
  columns: number
  rows: number
  /** 3 × 3 tiles, row-major; -1 leaves that part of the face empty. */
  piece: readonly number[]
  height: number
  /** Whether a source cell belongs to the raised area. */
  solid: (cell: number) => boolean
  /** Notch columns (top, middle, bottom tile), set in turn into the middle of face runs; -1 keeps the face tile. */
  notches?: readonly (readonly number[])[]
}

function pieceRow(offset: number, height: number) {
  if (height === 1 || offset === height - 1) return 2
  return offset === 0 ? 0 : 1
}

function pieceColumn(leftEdge: boolean, rightEdge: boolean) {
  if (!leftEdge && rightEdge) return 0
  if (leftEdge && !rightEdge) return 2
  return 1
}

interface FaceRun {
  x: number
  y: number
  length: number
}

/** Offsets in a face run of `length` columns that get a notch: spread evenly over its middle (never its two ends). */
export function notchColumns(length: number): number[] {
  const middle = length - 2
  if (middle < 1) return []
  const count = Math.max(1, Math.floor(middle / NOTCH_SPACING))
  return Array.from({ length: count }, (_, i) => 1 + Math.floor((i + 0.5) * middle / count))
}

type Raised = (x: number, y: number) => boolean

/** Lay one face column below edge cell (x, y); `pick(row)` gives the tile of each piece row (top, middle, bottom). */
function layColumn(faces: number[], at: { x: number; y: number }, options: FaceOptions, height: number, raised: Raised,
  pick: (row: number) => number) {
  for (let offset = 0; offset < height; offset++) {
    const fy = at.y + 1 + offset
    if (fy >= options.rows || raised(at.x, fy)) break
    const tile = pick(pieceRow(offset, height))
    if (tile >= 0) faces[fy * options.columns + at.x] = tile
  }
}

/** Face cells (-1 elsewhere) for a source layer; faces stop at the map border and at other raised cells. */
export function buildFaceCells(source: readonly number[], options: FaceOptions): number[] {
  const { columns, rows, piece, solid } = options
  const height = Math.min(FACE_MAX_HEIGHT, Math.max(FACE_MIN_HEIGHT, Math.round(options.height)))
  const raised: Raised = (x, y) => x >= 0 && y >= 0 && x < columns && y < rows && solid(source[y * columns + x])
  const edge = (x: number, y: number) => raised(x, y) && y + 1 < rows && !raised(x, y + 1)
  const faces = Array<number>(columns * rows).fill(-1)
  const runs: FaceRun[] = []
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    if (!edge(x, y)) continue
    if (!edge(x - 1, y)) runs.push({ x, y, length: 0 })
    runs[runs.length - 1].length++
    const column = pieceColumn(edge(x - 1, y), edge(x + 1, y))
    layColumn(faces, { x, y }, options, height, raised, row => piece[row * FACE_PIECE_SIDE + column])
  }
  const notches = (options.notches ?? []).filter(notch => notch.length === FACE_PIECE_SIDE)
  let placed = 0
  for (const run of notches.length ? runs : []) for (const offset of notchColumns(run.length)) {
    const notch = notches[placed++ % notches.length]
    layColumn(faces, { x: run.x + offset, y: run.y }, options, height, raised, row => notch[row])
  }
  return faces
}

/** Props that can be set into a face: one tile wide and three tall. */
export function notchProps(props: readonly TileProp[]): TileProp[] {
  return props.filter(prop => prop.columns === 1 && prop.rows === FACE_PIECE_SIDE)
}

/**
 * Notch props that belong with a face piece: the 1 × 3 props whose tiles directly follow the piece's last tile in the
 * tile set, in that order (a themed atlas writes its cliff face, then its cave and uphill notches).
 */
export function companionNotches(piece: readonly number[] | undefined, props: readonly TileProp[]): TileProp[] {
  if (!piece || piece.length !== FACE_PIECE_SIDE * FACE_PIECE_SIDE) return []
  const candidates = notchProps(props)
  const found: TileProp[] = []
  let first = Math.max(...piece) + 1
  for (let n = 0; n < MAX_FACE_NOTCHES; n++) {
    const match = candidates.find(prop => prop.tiles.every((tile, row) => tile === first + row))
    if (!match) break
    found.push(match)
    first += FACE_PIECE_SIDE
  }
  return found
}
