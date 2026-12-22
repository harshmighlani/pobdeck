import type { Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { highlight, highlightFromMarkdown } from './highlight.js'

/**
 * Left out of the language. HTML stays as the text it is. The others are easy to set off by accident
 * in ordinary text: spaces at the start of a line, or a row of dashes under one.
 */
const NEVER = ['htmlFlow', 'htmlText', 'codeIndented', 'setextUnderline']
const BLOCKS = [
  'headingAtx',
  'list',
  'blockQuote',
  'thematicBreak',
  'codeFenced',
  'definition',
  'table',
]
/** Lists or quotes opened inside each other on one line. Thousands take seconds to read. */
export const TOO_NESTED = /^(?:[ \t]*(?:>|[-*+][ \t]|\d{1,9}[.)][ \t])){17}/m

/** Reads the deck's kind of Markdown. `inline` allows only formatting inside a line. */
export const readMarkdown = (text: string, inline = false): Root =>
  fromMarkdown(text, {
    extensions: [
      gfm({ singleTilde: false }),
      highlight,
      { disable: { null: inline ? [...NEVER, ...BLOCKS] : NEVER } },
    ],
    mdastExtensions: [gfmFromMarkdown(), highlightFromMarkdown],
  })

/** The text of each paragraph, heading, list and so on. */
export function splitBlocks(markdown: string): string[] {
  const nodes = TOO_NESTED.test(markdown) ? [] : readMarkdown(markdown).children
  const starts = nodes.map((node) => node.position!.start.offset!)
  const texts = nodes.length
    ? starts.map((start, index) => markdown.slice(index === 0 ? 0 : start, starts[index + 1]))
    : [markdown]
  return texts.map((text) => text.trim()).filter(Boolean)
}
