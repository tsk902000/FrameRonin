/** Character-region detection and box editing for lattice Perfect Pixel (auto frame mode). */
export interface FrameBox {
  x: number
  y: number
  w: number
  h: number
}

export const LATTICE_MAX_FRAMES = 64
/** Detached pieces (weapons, sparks) closer than this many pixels join the same character box. */
const JOIN_GAP = 3
const MIN_BOX_SIDE = 4

function union(a: FrameBox, b: FrameBox): FrameBox {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

function near(a: FrameBox, b: FrameBox, gap: number): boolean {
  return a.x - gap < b.x + b.w && b.x - gap < a.x + a.w && a.y - gap < b.y + b.h && b.y - gap < a.y + a.h
}

/** 8-connected components of the mask as bounding boxes. */
function componentBoxes(mask: Uint8Array, w: number, h: number): FrameBox[] {
  const label = new Uint8Array(w * h)
  const boxes: FrameBox[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start]) continue
    let minX = w, minY = h, maxX = 0, maxY = 0
    const stack = [start]
    label[start] = 1
    while (stack.length) {
      const p = stack.pop()!
      const x = p % w
      const y = (p - x) / w
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const n = ny * w + nx
        if (mask[n] && !label[n]) {
          label[n] = 1
          stack.push(n)
        }
      }
    }
    boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 })
  }
  return boxes
}

/** Repeatedly merges boxes that touch or lie within `gap` pixels of each other. */
export function mergeNearbyBoxes(boxes: readonly FrameBox[], gap: number): FrameBox[] {
  let current = [...boxes]
  let changed = true
  while (changed) {
    changed = false
    const next: FrameBox[] = []
    for (const box of current) {
      const hit = next.findIndex((other) => near(box, other, gap))
      if (hit >= 0) {
        next[hit] = union(next[hit]!, box)
        changed = true
      } else next.push(box)
    }
    current = next
  }
  return current
}

/** Reading order: rows by vertical overlap, then left to right. */
export function sortReadingOrder(boxes: readonly FrameBox[]): FrameBox[] {
  const byTop = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x)
  const rows: FrameBox[][] = []
  for (const box of byTop) {
    const row = rows.find((r) => r.some((o) => Math.min(o.y + o.h, box.y + box.h) - Math.max(o.y, box.y) >= Math.min(o.h, box.h) * 0.5))
    if (row) row.push(box)
    else rows.push([box])
  }
  return rows.flatMap((row) => [...row].sort((a, b) => a.x - b.x))
}

export function detectRegions(mask: Uint8Array, w: number, h: number): FrameBox[] {
  const raw = componentBoxes(mask, w, h)
  const merged = mergeNearbyBoxes(raw, JOIN_GAP)
  const largest = Math.max(0, ...merged.map((b) => b.w * b.h))
  const kept = merged.filter((b) => b.w >= MIN_BOX_SIDE && b.h >= MIN_BOX_SIDE && b.w * b.h >= largest * 0.02)
  if (!kept.length) throw new Error('ERR_LATTICE_GRID')
  if (kept.length > LATTICE_MAX_FRAMES) throw new Error('ERR_LATTICE_REGIONS')
  return sortReadingOrder(kept)
}

/** Replaces the selected boxes with their union, placed at the position of the first selected box. */
export function mergeSelected(boxes: readonly FrameBox[], selected: readonly number[]): FrameBox[] {
  const picks = [...new Set(selected)].filter((i) => i >= 0 && i < boxes.length).sort((a, b) => a - b)
  if (picks.length < 2) return [...boxes]
  const merged = picks.slice(1).reduce((acc, i) => union(acc, boxes[i]!), boxes[picks[0]!]!)
  return boxes.flatMap((box, i) => (i === picks[0] ? [merged] : picks.includes(i) ? [] : [box]))
}

/** Splits a box at the emptiest column (axis x) or row (axis y) within its middle third. */
export function splitBox(boxes: readonly FrameBox[], index: number, axis: 'x' | 'y', mask: Uint8Array, imageWidth: number): FrameBox[] {
  const box = boxes[index]
  const size = box ? (axis === 'x' ? box.w : box.h) : 0
  if (!box || size < 2) return [...boxes]
  const lo = Math.max(1, Math.floor(size / 3))
  const hi = Math.min(size - 1, Math.ceil((size * 2) / 3))
  let best = Math.floor(size / 2)
  let bestCount = Infinity
  for (let at = lo; at <= hi; at++) {
    let count = 0
    const span = axis === 'x' ? box.h : box.w
    for (let k = 0; k < span; k++) {
      const x = axis === 'x' ? box.x + at : box.x + k
      const y = axis === 'x' ? box.y + k : box.y + at
      count += mask[y * imageWidth + x] ?? 0
    }
    if (count < bestCount || (count === bestCount && Math.abs(at - size / 2) < Math.abs(best - size / 2))) {
      best = at
      bestCount = count
    }
  }
  const parts: FrameBox[] = axis === 'x'
    ? [{ ...box, w: best }, { ...box, x: box.x + best, w: box.w - best }]
    : [{ ...box, h: best }, { ...box, y: box.y + best, h: box.h - best }]
  return [...boxes.slice(0, index), ...parts, ...boxes.slice(index + 1)]
}

export function removeSelected(boxes: readonly FrameBox[], selected: readonly number[]): FrameBox[] {
  return boxes.filter((_, i) => !selected.includes(i))
}

export function updateBox(boxes: readonly FrameBox[], index: number, patch: Partial<FrameBox>): FrameBox[] {
  return boxes.map((box, i) => (i === index ? { ...box, ...patch } : box))
}

/** Boxes must be non-empty, inside the image and must not overlap one another. */
export function boxesValid(boxes: readonly FrameBox[], w: number, h: number): boolean {
  if (!boxes.length || boxes.length > LATTICE_MAX_FRAMES) return false
  const inside = boxes.every((b) => Number.isInteger(b.x) && Number.isInteger(b.y) && b.w >= 1 && b.h >= 1 && b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h)
  if (!inside) return false
  return boxes.every((a, i) => boxes.every((b, j) => j <= i || !near(a, b, 0)))
}
