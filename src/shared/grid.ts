/**
 * The dashboard's layout rules. The page and the Worker share them, so an agent reads the same
 * positions that the owner sees. Widgets sit on a 12-column grid and float upwards until they
 * meet the one above.
 */
export const COLUMNS = 12
export const MIN_SIZE = 2
export const MAX_HEIGHT = 20

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Placed extends Box {
  id: string
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Removes overlaps and gaps. When two widgets start on the same row, `first` ones keep it. */
export function settle(boxes: readonly Placed[], first: ReadonlySet<string> = new Set()): Placed[] {
  const rank = (box: Placed) => (first.has(box.id) ? 0 : 1)
  const order = (a: Placed, b: Placed) =>
    a.y - b.y || rank(a) - rank(b) || a.x - b.x || (a.id < b.id ? -1 : 1)
  const placed: Placed[] = []
  for (const { id, x, y, w, h } of [...boxes].sort(order)) {
    const box = { id, x, y, w, h }
    const blocked = () => placed.some((other) => overlap(box, other))
    while (blocked()) box.y++
    while (box.y > 0) {
      box.y--
      if (blocked()) {
        box.y++
        break
      }
    }
    placed.push(box)
  }
  return placed.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Finds the highest free space, then the one furthest left. */
export function findSpace(boxes: readonly Box[], size: { w: number; h: number }): Box {
  for (let y = 0; ; y++) {
    for (let x = 0; x + size.w <= COLUMNS; x++) {
      const box = { x, y, ...size }
      if (!boxes.some((other) => overlap(box, other))) return box
    }
  }
}

/**
 * Drops one widget somewhere. Dropped on the top half of another widget it goes above, and on
 * the bottom half it goes below.
 */
export function moveTo(boxes: readonly Placed[], id: string, target: Box): Placed[] {
  const others = settle(boxes.filter((box) => box.id !== id))
  const hit = others.filter((box) => overlap(box, target))
  const below = hit.filter((box) => target.y >= box.y + box.h / 2)
  const y = below.length
    ? Math.max(...below.map((box) => box.y + box.h))
    : Math.min(target.y, ...hit.map((box) => box.y))
  return settle([...others, { ...target, id, y }], new Set([id]))
}
