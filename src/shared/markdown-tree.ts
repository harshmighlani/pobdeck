import type { Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'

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
      { disable: { null: inline ? [...NEVER, ...BLOCKS] : NEVER } },
    ],
    mdastExtensions: [gfmFromMarkdown()],
  })
