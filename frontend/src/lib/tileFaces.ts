/**
 * Cliff and wall faces: below every southern edge of a raised area (a plateau or a wall top) a vertical
 * face `height` tiles tall is laid out from a 3 × 3 palette piece. Piece rows are top / middle / bottom,
 * piece columns are left end / middle / right end of a face run.
 */
export const FACE_MIN_HEIGHT = 1
export const FACE_MAX_HEIGHT = 12
export const FACE_PIECE_SIDE = 3

export interface FaceOptions {
  columns: number
  rows: number
  /** 3 × 3 tiles, row-major; -1 leaves that part of the face empty. */
  piece: readonly number[]
  height: number
  /** Whether a source cell belongs to the raised area. */
  solid: (cell: number) => boolean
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

/** Face cells (-1 elsewhere) for a source layer; faces stop at the map border and at other raised cells. */
export function buildFaceCells(source: readonly number[], options: FaceOptions): number[] {
  const { columns, rows, piece, solid } = options
  const height = Math.min(FACE_MAX_HEIGHT, Math.max(FACE_MIN_HEIGHT, Math.round(options.height)))
  const raised = (x: number, y: number) => x >= 0 && y >= 0 && x < columns && y < rows && solid(source[y * columns + x])
  const edge = (x: number, y: number) => raised(x, y) && y + 1 < rows && !raised(x, y + 1)
  const faces = Array<number>(columns * rows).fill(-1)
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    if (!edge(x, y)) continue
    const column = pieceColumn(edge(x - 1, y), edge(x + 1, y))
    for (let offset = 0; offset < height; offset++) {
      const fy = y + 1 + offset
      if (fy >= rows || raised(x, fy)) break
      const tile = piece[pieceRow(offset, height) * FACE_PIECE_SIDE + column]
      if (tile >= 0) faces[fy * columns + x] = tile
    }
  }
  return faces
}
