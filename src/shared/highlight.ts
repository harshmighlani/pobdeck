import type { PhrasingContent } from 'mdast'
import type { Extension as FromMarkdown } from 'mdast-util-from-markdown'
import type { Handle, Options as ToMarkdown } from 'mdast-util-to-markdown'
import { splice } from 'micromark-util-chunked'
import { classifyCharacter } from 'micromark-util-classify-character'
import { resolveAll } from 'micromark-util-resolve-all'
import type { Event, Extension, State, Token, Tokenizer, Resolver } from 'micromark-util-types'

/** Marked words, written ==like this== as Obsidian does. Not part of standard Markdown. */
export interface Highlight {
  type: 'highlight'
  children: PhrasingContent[]
  position?: undefined
}
declare module 'mdast' {
  interface PhrasingContentMap {
    highlight: Highlight
  }
  interface RootContentMap {
    highlight: Highlight
  }
}
declare module 'micromark-util-types' {
  interface TokenTypeMap {
    highlight: 'highlight'
    highlightText: 'highlightText'
    highlightSequence: 'highlightSequence'
    highlightSequenceTemporary: 'highlightSequenceTemporary'
  }
}

const EQUALS = 61
/** What `classifyCharacter` gives for a space or the end of a line. */
const WHITESPACE = 1

const tokenize: Tokenizer = function (effects, ok, nok) {
  const { previous, events } = this
  let size = 0

  const more: State = (code) => {
    if (code === EQUALS) {
      if (size > 1) return nok(code)
      effects.consume(code)
      size++
      return more
    }
    if (size < 2) return nok(code)
    const token = effects.exit('highlightSequenceTemporary')
    const before = classifyCharacter(previous)
    const after = classifyCharacter(code)
    // Letters beside a mark make no difference, as in Obsidian, so part of a word can have one.
    token._open = after !== WHITESPACE
    token._close = before !== WHITESPACE
    return ok(code)
  }
  return (code) => {
    if (previous === EQUALS && events.at(-1)?.[1].type !== 'characterEscape') return nok(code)
    effects.enter('highlightSequenceTemporary')
    return more(code)
  }
}

/** Pairs each closing mark with the nearest one before it that can open. */
const resolve: Resolver = (events, context) => {
  const isEnd = (event: Event, side: 'enter' | 'exit') =>
    event[0] === side && event[1].type === 'highlightSequenceTemporary'
  for (let close = 0; close < events.length; close++) {
    const end = events[close]![1]
    if (!isEnd(events[close]!, 'enter') || !end._close) continue
    for (let open = close - 1; open >= 0; open--) {
      const start = events[open]![1]
      if (!isEnd(events[open]!, 'exit') || !start._open) continue
      start.type = 'highlightSequence'
      end.type = 'highlightSequence'
      const whole: Token = {
        type: 'highlight',
        start: { ...start.start },
        end: { ...end.end },
      }
      const text: Token = {
        type: 'highlightText',
        start: { ...start.end },
        end: { ...end.start },
      }
      const inside = context.parser.constructs.insideSpan.null
      const next: Event[] = [
        ['enter', whole, context],
        ['enter', start, context],
        ['exit', start, context],
        ['enter', text, context],
        ...(inside ? resolveAll(inside, events.slice(open + 1, close), context) : []),
        ['exit', text, context],
        ['enter', end, context],
        ['exit', end, context],
        ['exit', whole, context],
      ]
      splice(events, open - 1, close - open + 3, next)
      close = open + next.length - 2
      break
    }
  }
  for (const [, token] of events) {
    if (token.type === 'highlightSequenceTemporary') token.type = 'data'
  }
  return events
}

const construct = { name: 'highlight', tokenize, resolveAll: resolve }
export const highlight: Extension = {
  text: { [EQUALS]: construct },
  insideSpan: { null: [construct] },
  attentionMarkers: { null: [EQUALS] },
}

export const highlightFromMarkdown: FromMarkdown = {
  enter: {
    highlight(token) {
      this.enter({ type: 'highlight', children: [] }, token)
    },
  },
  exit: {
    highlight(token) {
      this.exit(token)
    },
  },
}

const handle: Handle & { peek?: () => string } = (node, _parent, state, info) => {
  const tracker = state.createTracker(info)
  const exit = state.enter('highlight' as never)
  let value = tracker.move('==')
  value += state.containerPhrasing(node, { ...tracker.current(), before: value, after: '=' })
  value += tracker.move('==')
  exit()
  return value
}
handle.peek = () => '='
export const highlightToMarkdown: ToMarkdown = {
  handlers: { highlight: handle } as never,
  unsafe: [{ character: '=', after: '=', inConstruct: 'phrasing' }],
}
