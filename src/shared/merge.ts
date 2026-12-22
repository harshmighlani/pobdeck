import { splitBlocks } from './markdown-tree.js'

/** A part that two people changed in different ways. Either side is empty if they deleted it. */
export interface Clash {
  mine: string
  theirs: string
}

/** Part of a comparison: the blocks that were there, and what they became. */
export interface Change {
  from: string[]
  to: string[]
}

const join = (blocks: string[]) => blocks.filter(Boolean).join('\n\n')
const isSame = (a: string[], b: string[]) =>
  a.length === b.length && a.every((text, index) => text === b[index])

/** Beyond this, comparing every pair would be slow, so the middle counts as one change. */
const MAX_PAIRS = 4_000_000

/** Which blocks of `from` are still in `to`, in order, as pairs of positions. */
function matches(from: string[], to: string[]): [number, number][] {
  let start = 0
  while (start < from.length && start < to.length && from[start] === to[start]) start++
  let end = 0
  while (
    end < from.length - start &&
    end < to.length - start &&
    from[from.length - 1 - end] === to[to.length - 1 - end]
  )
    end++

  const pairs: [number, number][] = Array.from({ length: start }, (_, at) => [at, at])
  const rows = from.length - start - end
  const columns = to.length - start - end
  if (rows > 0 && columns > 0 && rows * columns <= MAX_PAIRS) {
    // The longest run in common from each pair of positions onwards.
    const width = columns + 1
    const longest = new Uint16Array((rows + 1) * width)
    for (let row = rows - 1; row >= 0; row--) {
      for (let column = columns - 1; column >= 0; column--) {
        const at = row * width + column
        longest[at] =
          from[start + row] === to[start + column]
            ? longest[at + width + 1]! + 1
            : Math.max(longest[at + width]!, longest[at + 1]!)
      }
    }
    for (let row = 0, column = 0; row < rows && column < columns;) {
      const at = row * width + column
      if (from[start + row] === to[start + column]) pairs.push([start + row++, start + column++])
      else if (longest[at + width]! >= longest[at + 1]!) row++
      else column++
    }
  }
  for (let at = end; at > 0; at--) pairs.push([from.length - at, to.length - at])
  return pairs
}

function changesBetween(from: string[], to: string[]): Change[] {
  const changes: Change[] = []
  const add = (before: string[], after: string[]) => {
    // As many blocks as before means that each was edited, so compare them one by one.
    if (before.length === after.length) {
      before.forEach((text, index) => changes.push({ from: [text], to: [after[index]!] }))
    } else changes.push({ from: before, to: after })
  }
  let [row, column] = [0, 0]
  for (const [nextRow, nextColumn] of [...matches(from, to), [from.length, to.length] as const]) {
    if (nextRow > row || nextColumn > column) {
      add(from.slice(row, nextRow), to.slice(column, nextColumn))
    }
    if (nextRow < from.length) changes.push({ from: [from[nextRow]!], to: [from[nextRow]!] })
    ;[row, column] = [nextRow + 1, nextColumn + 1]
  }
  return changes
}

/** The whole of both texts in order, with each block paired with what it became. */
export const compare = (before: string, after: string): Change[] =>
  changesBetween(splitBlocks(before), splitBlocks(after))

/**
 * Puts two people's changes to one text together, block by block. Where both changed the same
 * block, the result has mine, and the clash is listed so that the owner can choose.
 */
export function merge(
  base: string,
  mine: string,
  theirs: string,
): { text: string; clashes: Clash[] } {
  if (mine === base || mine === theirs) return { text: theirs, clashes: [] }
  if (theirs === base) return { text: mine, clashes: [] }

  const [old, own, other] = [splitBlocks(base), splitBlocks(mine), splitBlocks(theirs)]
  const inOwn = new Map(matches(old, own))
  const inOther = new Map(matches(old, other))
  const merged: string[] = []
  const clashes: Clash[] = []

  const settle = (was: string[], one: string[], two: string[]) => {
    if (isSame(one, was) || isSame(one, two)) return merged.push(...two)
    if (isSame(two, was)) return merged.push(...one)
    if (was.length > 1 && was.length === one.length && was.length === two.length) {
      return was.forEach((text, index) => settle([text], [one[index]!], [two[index]!]))
    }
    if (was.length === 0) {
      // Both added something here. If one is the start of the other, it is the same words.
      const [a, b] = [join(one), join(two)]
      if (a.startsWith(b)) return merged.push(...one)
      if (b.startsWith(a)) return merged.push(...two)
      return merged.push(...two, ...one)
    }
    merged.push(...one)
    clashes.push({ mine: join(one), theirs: join(two) })
  }

  let [at, ownAt, otherAt] = [0, 0, 0]
  for (let index = 0; index <= old.length; index++) {
    const isEnd = index === old.length
    const ownIndex = isEnd ? own.length : inOwn.get(index)
    const otherIndex = isEnd ? other.length : inOther.get(index)
    if (ownIndex === undefined || otherIndex === undefined) continue
    settle(old.slice(at, index), own.slice(ownAt, ownIndex), other.slice(otherAt, otherIndex))
    if (!isEnd) merged.push(old[index]!)
    ;[at, ownAt, otherAt] = [index + 1, ownIndex + 1, otherIndex + 1]
  }
  return { text: join(merged), clashes }
}

/** Settles a clash with their words, alone or before mine. `theirText` is the whole of theirs. */
export function takeTheirs(text: string, theirText: string, clash: Clash, keepMine: boolean) {
  const own = splitBlocks(clash.mine)
  const other = splitBlocks(clash.theirs)
  let found = false
  const blocks = compare(theirText, text).flatMap(({ from, to }) => {
    const isIt =
      !found &&
      !isSame(from, to) &&
      (other.length > 0
        ? other.some((block) => from.includes(block))
        : own.some((block) => to.includes(block)))
    if (!isIt) return to
    found = true
    return keepMine ? [...from, ...to] : from
  })
  return join(blocks)
}
