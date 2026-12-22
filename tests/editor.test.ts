import { getSchema } from '@tiptap/core'
import type { Nodes } from 'mdast'
import { describe, expect, it } from 'vitest'
import { toEditor, toMarkdownText, type EditorNode } from '../src/app/editor/convert.js'
import { extensions } from '../src/app/editor/schema.js'
import { readMarkdown } from '../src/shared/markdown-tree.js'

const schema = getSchema(extensions)

/** Opens Markdown in the editor and saves it, failing if the editor would not accept it. */
function save(markdown: string): string {
  const node = schema.nodeFromJSON(toEditor(markdown))
  node.check()
  return toMarkdownText(node.toJSON() as EditorNode)
}

/** What Markdown means, without how it is laid out. */
function meaning(markdown: string): unknown {
  const simplify = (node: Nodes): Record<string, unknown> => {
    const { position: _position, ...rest } = node as Nodes & { spread?: boolean }
    delete rest.spread
    if (node.type === 'break') return { type: 'text', value: '\n' }
    if (!('children' in node)) return rest
    const children: Record<string, unknown>[] = []
    for (const child of node.children.map(simplify)) {
      const last = children.at(-1)
      if (last?.type === 'text' && child.type === 'text')
        last.value = `${last.value}${child.value}`.replace(/\n+/g, '\n')
      else children.push(child)
    }
    return { ...rest, children }
  }
  return simplify(readMarkdown(markdown))
}

const NOTES: Record<string, string> = {
  paragraphs: 'First paragraph.\n\nSecond paragraph.',
  headings: '# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six',
  'marks inside a line': 'Some **bold**, *italic*, ~~struck~~ and `code`.',
  'marks inside marks': '**a *b* c**, **`npm`** and [`code`](https://example.com)',
  'part of a word': 'un**believ**able and un*believ*able',
  'bold in a link': 'See [the **bold** page](https://example.com/a) now.',
  'a link with a title': '[Name](https://example.com "A title")',
  'a bare link': 'Go to https://example.com/x today.',
  'a link in the deck': 'See [Packing](#/notes/abc123).',
  'awkward link text': '[a \\[b\\] c](https://example.com/a_(b))',
  'bullet lists': '- One\n- Two\n  - Inside two\n    - Deeper\n- Three',
  'numbered lists': '1. One\n2. Two\n   1. Inside\n3. Three',
  'a list from 5': '5. Five\n6. Six',
  'tick lists': '- [ ] Buy milk\n- [x] Post letter\n  - [ ] Find stamp',
  'two paragraphs in an item': '- First line\n\n  More about it\n\n- Second',
  'code in an item': '- Run this:\n\n  ```sh\n  npm test\n  ```\n\n- Then stop',
  'a quote in an item': '- Item\n\n  > quoted\n\n- Next',
  quotes: '> A quote\n>\n> with two paragraphs',
  'a list in a quote': '> Remember:\n>\n> - One\n> - Two',
  'code blocks': '```js title="a.js"\nconst a = "<b>";\n\n  indented()\n```',
  'a fence in a fence': '````md\n```js\nx\n```\n````',
  'a backtick in code': 'Use `` a`b `` here',
  tables: '| Item | Cost |\n| --- | --: |\n| **Tea** | £2 |\n| x \\| y | `p \\| q` |',
  'an uneven table': '| A | B |\n| :-: | --- |\n| 1 | |',
  'line breaks': 'Milk\nEggs\nBread',
  'a marked line break': 'Line one\\\nLine two',
  rules: 'Above\n\n---\n\nBelow',
  'marks that are only text': '\\*stars\\*, \\[text](address), \\`tick\\`',
  'lines that only look like blocks': '\\# one\n\n\\- two\n\n2026\\. three\n\n\\> four',
  html: 'Type <b> or\n\n<div>\nhi\n</div>',
  pictures: '![A cat](https://example.com/cat.png) here',
  footnotes: 'Text[^1].\n\n[^1]: Note',
  'links by name': 'See [docs][d].\n\n[d]: https://example.com',
  highlight: 'Some ==marked **bold** words== and a == b == c.',
  'highlight beside letters': 'un==believ==able, a==b.==c and ==(d)==e',
  'highlight inside marks': '**a ==b== c**, ==~~d~~== and ==*e*==',
  'a picture of the deck': 'Before\n\n![A cat](/files/images/abc-123)\n\nAfter',
  'a picture in a line':
    'See ![](/files/images/abc) and [![x](/files/images/d)](https://example.com)',
  'a callout': '> [!note] Remember **this**\n> The text.\n>\n> - One\n> - Two',
  'a callout without a title': '> [!warning]\n> Hot.',
  'a callout with only a title': '> [!tip] Drink water',
  'a callout with nothing in it': '> [!tip]',
  'a callout that starts with a list': '> [!tip] Steps\n>\n> 1. One\n> 2. Two',
  'a folding section': '> [!fold]- More\n> Hidden.\n>\n> > [!caution]+ Inside\n> > Deeper.',
  'a callout in a list': '- Item\n\n  > [!note] Hello\n  > there',
  'a bar in a callout title': '> [!note] a | b\n>\n> x',
  'other alphabets': 'Café, naïve, “quotes” – dash… 👍🏽 日本語',
}

describe('opening a note in the editor and saving it', () => {
  it.each(Object.entries(NOTES))('keeps %s', (_name, markdown) => {
    const saved = save(markdown)
    expect(meaning(saved)).toEqual(meaning(markdown))
    expect(save(saved)).toBe(saved)
  })

  it.each([
    'Milk\nEggs\n\nBread',
    'about ~£5, 2 * 3 = 6, snake_case_name, #tag, a < b & c, C:\\temp',
    '- [ ] 2 * 3\n- [ ] ring Sam (~5pm)',
    'See https://example.com/a, then stop.',
    '| A | B |\n| - | -: |\n| 1 | 2 |',
    'a == b, x==1 and ====',
    '> [!note] Title\n> Text',
    '![A cat](/files/images/abc)',
  ])('leaves %j exactly as it was', (markdown) => expect(save(markdown)).toBe(markdown))

  it('splits a list that mixes ticks and bullets, and loses neither', () => {
    expect(save('- bullet\n- [ ] tick')).toBe('- bullet\n\n* [ ] tick')
  })

  it('saves nothing for an empty note', () => expect(save('')).toBe(''))
})

describe('saving what was typed', () => {
  const typed = (...content: EditorNode[]) =>
    toMarkdownText({ type: 'doc', content: [{ type: 'paragraph', content }] })
  const text = (value: string, ...marks: string[]): EditorNode => ({
    type: 'text',
    text: value,
    marks: marks.map((type) => ({ type })),
  })

  it.each([
    '# not a heading',
    '- not a list',
    '1. not a list',
    '> not a quote',
    '---',
    '```',
    'a * b * c',
    '**no** ~~no~~ `no`',
    '<b>tag</b> &amp; more',
    '[x](y)',
    '[ ] x',
    '[a]: /b',
    '| a | b |',
    'C:\\new\\*file',
    '==not marked==',
    '> [!note] not a callout',
    '![x](/files/images/abc)',
  ])('keeps %j as words', (value) => {
    expect(meaning(typed(text(value)))).toEqual({
      type: 'root',
      children: [{ type: 'paragraph', children: [{ type: 'text', value }] }],
    })
  })

  it('moves spaces out of bold', () => {
    expect(typed(text('a'), text(' b ', 'bold'), text('c'))).toBe('a **b** c')
    expect(typed(text('a'), text(' ', 'bold'))).toBe('a')
  })

  it('starts a paragraph after two line breaks', () => {
    const br = { type: 'hardBreak' }
    expect(typed(text('a'), br, text('b'), br, br, text('c'), br)).toBe('a\nb\n\nc')
  })

  it('leaves out what is empty', () => {
    const item = (type: string, attrs = {}) => ({ type, attrs, content: [{ type: 'paragraph' }] })
    const content = [
      item('blockquote'),
      { type: 'bulletList', content: [item('listItem')] },
      { type: 'taskList', content: [item('taskItem', { checked: false })] },
      { type: 'heading', attrs: { level: 2 } },
    ]
    expect(toMarkdownText({ type: 'doc', content })).toBe('')
  })
})

it('keeps hundreds of random notes', () => {
  let seed = 7
  const below = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit
  const pick = <T>(from: readonly T[]) => from[below(from.length)]!
  const many = <T>(limit: number, make: (index: number) => T) =>
    Array.from({ length: 1 + below(limit) }, (_, index) => make(index))
  const WORDS =
    'tea|**bold tea**|*soft*|`npm i`|[site](https://example.com/a)|~~gone~~|**a *b***|£5 & up|2 * 3|x_y_z|https://example.com|\\# no|[**b**](https://example.com)|café|<i>|~5|[^1]|\\[no]|==marked==|a==b|![](/files/images/x1)'.split(
      '|',
    )
  const line = () => many(5, () => pick(WORDS)).join(' ')
  const list = (depth: number): string => {
    const kind = below(3)
    return many(3, (index) => {
      const mark = kind === 0 ? '- ' : kind === 1 ? `${index + 1}. ` : `- [${pick([' ', 'x'])}] `
      const indent = kind === 1 ? '   ' : '  '
      const inside = depth > 0 && below(3) === 0 ? `\n${list(depth - 1)}` : ''
      return mark + line() + inside.replaceAll('\n', `\n${indent}`)
    }).join('\n')
  }
  const BLOCKS = [
    line,
    () => `${line()}\n${line()}`,
    () => `${'#'.repeat(1 + below(4))} ${line()}`,
    () => list(2),
    () => `> ${line()}\n>\n> ${line()}`,
    () => '```js\nconst a = 1\n\n# x\n```',
    () =>
      `> [!note]${pick(['', '-', '+'])} ${line()}\n> ${line()}\n>\n> ${list(1).replaceAll('\n', '\n> ')}`,
    () => `| A | B |\n| --- | :-: |\n| ${line()} | ${line()} |`,
    () => '---',
  ]
  for (let count = 0; count < 400; count++) {
    // A paragraph between blocks keeps two lists from being read as one.
    const markdown = many(4, () => `${pick(BLOCKS)()}\n\nand`).join('\n\n')
    const saved = save(markdown)
    expect(meaning(saved), markdown).toEqual(meaning(markdown))
    expect(save(saved)).toBe(saved)
  }
})
