import { lineageOrder, type ImageCard } from './freeImageCanvas'

/** Card footprint on the Free Image board, in board pixels (before zoom). */
export const CARD_WIDTH = 240
export const CARD_GAP = 16
export const SLOT_HEIGHT = 440
export const BOARD_COLUMNS = 4
const MAX_COORDINATE = 100_000

export interface BoardPoint {
  x: number
  y: number
}

export interface BoardLayout {
  positions: ReadonlyMap<string, BoardPoint>
  width: number
  height: number
}

/** Measured card heights by card id; cards not measured yet count as SLOT_HEIGHT. */
export type CardHeights = Readonly<Record<string, number>>

/** Top of every auto-grid row: each row is as tall as its tallest card. */
function rowTops(cards: readonly ImageCard[], heights: CardHeights): number[] {
  const rows = Math.ceil(cards.length / BOARD_COLUMNS)
  const tops: number[] = []
  let top = 0
  for (let row = 0; row < rows; row++) {
    tops.push(top)
    const members = cards.slice(row * BOARD_COLUMNS, (row + 1) * BOARD_COLUMNS)
    top += Math.max(...members.map(card => heights[card.id] ?? SLOT_HEIGHT)) + CARD_GAP
  }
  return tops
}

function clampCoordinate(value: number): number {
  return Math.min(MAX_COORDINATE, Math.max(0, Math.round(value)))
}

/**
 * Where every card sits: its own free position, or its slot in the auto grid (rows as tall as their tallest card);
 * plus the board size that holds them all.
 */
export function boardLayout(cards: readonly ImageCard[], heights: CardHeights = {}): BoardLayout {
  const tops = rowTops(cards, heights)
  const positions = new Map<string, BoardPoint>()
  cards.forEach((card, index) => {
    const auto = { x: (index % BOARD_COLUMNS) * (CARD_WIDTH + CARD_GAP), y: tops[Math.floor(index / BOARD_COLUMNS)] }
    positions.set(card.id, typeof card.x === 'number' && typeof card.y === 'number' ? { x: card.x, y: card.y } : auto)
  })
  const bottoms = cards.map(card => positions.get(card.id)!.y + (heights[card.id] ?? SLOT_HEIGHT))
  return {
    positions,
    width: Math.max(CARD_WIDTH, ...[...positions.values()].map(point => point.x + CARD_WIDTH)) + CARD_GAP,
    height: Math.max(SLOT_HEIGHT, ...bottoms) + CARD_GAP,
  }
}

/** Places one card freely (clamped to the board's positive quadrant). */
export function moveCard(cards: readonly ImageCard[], id: string, point: BoardPoint): ImageCard[] {
  return cards.map(card => card.id === id ? { ...card, x: clampCoordinate(point.x), y: clampCoordinate(point.y) } : card)
}

/** 一键整理: orders cards by lineage and puts every card back into the auto grid (free positions are cleared). */
export function tidyCards(cards: readonly ImageCard[]): ImageCard[] {
  return lineageOrder(cards).map(({ id, parent, name, data, width, height, prompt }) =>
    ({ id, parent, name, data, width, height, ...(prompt === undefined ? {} : { prompt }) }))
}
