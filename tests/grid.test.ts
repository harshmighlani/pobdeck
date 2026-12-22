import { describe, expect, it } from 'vitest'
import { COLUMNS, findSpace, moveTo, settle, type Placed } from '../src/shared/grid.js'

const box = (id: string, x: number, y: number, w: number, h: number): Placed => ({ id, x, y, w, h })
const where = (layout: Placed[]) => Object.fromEntries(layout.map(({ id, x, y }) => [id, [x, y]]))

describe('settle', () => {
  it('closes gaps and pushes overlapping widgets down', () => {
    expect(
      where(settle([box('a', 0, 5, 4, 2), box('b', 2, 6, 4, 2), box('c', 8, 9, 4, 2)])),
    ).toEqual({ a: [0, 0], b: [2, 2], c: [8, 0] })
  })

  it('never overlaps, never leaves the grid and does nothing the second time', () => {
    // A fixed sequence, so a failure can be repeated.
    let seed = 7
    const random = (below: number) => (seed = (seed * 16807) % 2147483647) % below
    for (let round = 0; round < 200; round++) {
      const layout = settle(
        Array.from({ length: 12 }, (_, id) => {
          const w = 2 + random(COLUMNS.desktop - 1)
          return box(String(id), random(COLUMNS.desktop - w + 1), random(12), w, 2 + random(4))
        }),
      )
      const cells = layout.flatMap(({ x, y, w, h }) =>
        Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`),
      )
      expect(new Set(cells).size).toBe(cells.length)
      expect(settle(layout)).toEqual(layout)
    }
  })
})

it('finds the first gap that is big enough', () => {
  const layout = [box('a', 0, 0, 4, 2), box('b', 6, 0, 6, 2)]
  expect(findSpace(layout, { w: 2, h: 2 }, 12)).toEqual({ x: 4, y: 0, w: 2, h: 2 })
  expect(findSpace(layout, { w: 3, h: 2 }, 12)).toEqual({ x: 0, y: 2, w: 3, h: 2 })
  expect(findSpace([], { w: 6, h: 2 }, 4)).toEqual({ x: 0, y: 0, w: 4, h: 2 })
})

describe('moveTo', () => {
  const stack = [box('a', 0, 0, 4, 4), box('b', 0, 4, 4, 2), box('c', 0, 6, 4, 2)]
  const move = (id: string, y: number) => {
    const start = stack.find((item) => item.id === id)!
    return where(moveTo(stack, id, { ...start, y }))
  }

  it('goes above a widget dropped on its top half, and below on its bottom half', () => {
    expect(move('c', 1)).toEqual({ c: [0, 0], a: [0, 2], b: [0, 6] })
    expect(move('c', 3)).toEqual({ a: [0, 0], c: [0, 4], b: [0, 6] })
  })

  it('moves down past the next widget', () => {
    expect(move('a', 1)).toEqual({ b: [0, 0], a: [0, 2], c: [0, 6] })
  })

  it('moves sideways without disturbing the rest', () => {
    const target = { x: 6, y: 4, w: 4, h: 2 }
    expect(where(moveTo(stack, 'b', target))).toEqual({ a: [0, 0], c: [0, 4], b: [6, 0] })
  })
})
