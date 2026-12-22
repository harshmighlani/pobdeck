import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown, MarkdownLine } from '../src/app/markdown.js'
import { applyFormat, withoutMarks, type Format } from '../src/shared/markdown.js'

const html = (text: string) =>
  renderToStaticMarkup(createElement(Markdown, { text }))
    .replace(/^<div class="deck-prose">/, '')
    .replace(/<\/div>$/, '')
const line = (text: string) => renderToStaticMarkup(createElement(MarkdownLine, { text }))

describe('formatted text', () => {
  it.each([
    [
      'bold and italic',
      'A **big** and _odd_ day',
      '<p>A <strong>big</strong> and <em>odd</em> day</p>',
    ],
    ['headings, below the widget’s own', '# One\n### Two', '<h3>One</h3><h4>Two</h4>'],
    ['lists', '- a\n- b', '<ul><li>a</li><li>b</li></ul>'],
    ['a list that starts at 3', '3. a\n4. b', '<ol start="3"><li>a</li><li>b</li></ol>'],
    ['quotes', '> so', '<blockquote><p>so</p></blockquote>'],
    ['code', '`a<b`', '<p><code>a&lt;b</code></p>'],
    ['what was struck out', '~~no~~ but ~5', '<p><del>no</del> but ~5</p>'],
  ])('shows %s', (_name, text, expected) => expect(html(text)).toBe(expected))

  it('shows tables, tick lists and links', () => {
    expect(html('| a | b |\n| --- | --: |\n| 1 | 2 |')).toContain('<td data-align="right">2</td>')
    const ticks = html('- [x] done\n- [ ] not')
    expect(ticks.match(/<input/g)).toHaveLength(2)
    expect(ticks.match(/checked=""/g)).toHaveLength(1)
    const link = '<a href="https://example.com/a" target="_blank" rel="noopener noreferrer">'
    expect(html('[x](https://example.com/a)')).toContain(`${link}x</a>`)
    expect(html('see https://example.com/a')).toContain(`${link}https://example.com/a</a>`)
    expect(html('[x][1]\n\n[1]: https://example.com/a')).toContain(`${link}x</a>`)
  })

  it.each([
    'Milk\nEggs\n\nBread',
    '    indented',
    'Total\n---',
    'a * b * c, snake_case_name, #tag and 5 > 3',
  ])('leaves the plain text %j reading as it did', (text) => {
    const shown = html(text)
    for (const word of text.split(/\s+/).filter((part) => /\w/.test(part)))
      expect(shown).toContain(word.replace('>', '&gt;'))
    expect(shown).not.toMatch(/<(h\d|pre|em|code)/)
  })

  it('keeps line breaks', () => expect(html('a\nb')).toBe('<p>a\nb</p>'))
})

describe('hostile text', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'a <b onclick="x()">b</b>',
    '<div>\n\n**x**\n\n</div>',
    '```html\n<script>alert(1)</script>\n```',
    '[<img src=x onerror=alert(1)>](https://example.com)',
  ])('never makes an element from %j', (text) => {
    expect(html(text)).not.toMatch(/<(script|img|b|div)[\s>]/)
    expect(line(text)).not.toMatch(/<(script|img|b|div)[\s>]/)
  })

  it.each([
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](java\tscript:alert(1))',
    '[x](&#106;avascript:alert(1))',
    '[x](data:text/html,<script>1</script>)',
    '[x](vbscript:x)',
    '[x](/api/commands/undo)',
    '[x][1]\n\n[1]: javascript:alert(1)',
    '<javascript:alert(1)>',
    '![x](javascript:alert(1))',
  ])('makes no link from %j', (text) => {
    expect(html(text)).not.toContain('<a')
    expect(line(text)).not.toContain('<a')
  })

  it('does not load pictures', () => {
    const shown = html('![a cat](https://example.com/cat.png?q=secret)')
    expect(shown).not.toContain('<img')
    expect(shown).toContain('>a cat</a>')
  })

  it.each([
    ['quotes', '> '.repeat(2000) + 'end'],
    ['lists', '- '.repeat(1990) + 'end'],
    ['numbers', '1. '.repeat(1300) + 'end'],
    ['stars', '*a_ '.repeat(1000)],
    ['brackets', '['.repeat(4000)],
    ['links', '[a]('.repeat(1000)],
  ])('copes with thousands of %s', (_name, text) => {
    const before = Date.now()
    expect(html(text).length).toBeGreaterThan(0)
    expect(Date.now() - before).toBeLessThan(1000)
  })
})

describe('one line of text', () => {
  it('has formatting inside the line only', () => {
    expect(line('**Pay** [it](https://example.com)')).toContain('<strong>Pay</strong> <a href=')
    for (const text of ['1. first', '# 5', '- x', '> y']) {
      expect(line(text)).toBe(`<span class="deck-prose-line">${text.replace('>', '&gt;')}</span>`)
    }
  })
})

describe('formatting buttons', () => {
  /** Links use square brackets, so the selection is between ‹ and ›. */
  const press = (marked: string, format: Format) => {
    const start = marked.indexOf('‹')
    const end = marked.indexOf('›') - 1
    const text = marked.replace(/[‹›]/g, '')
    const { from, to, insert, select } = applyFormat(text, start, end, format)
    const after = text.slice(0, from) + insert + text.slice(to)
    return `${after.slice(0, select[0])}‹${after.slice(...select)}›${after.slice(select[1])}`
  }
  it.each<[Format, string, string]>([
    ['bold', 'a ‹b› c', 'a **‹b›** c'],
    ['bold', 'a **‹b›** c', 'a ‹b› c'],
    ['bold', 'a‹ b ›c', 'a **‹b›** c'],
    ['bold', '‹›', '**‹›**'],
    ['italic', '‹b›', '_‹b›_'],
    ['list', 'x\n‹a\nb›\ny', 'x\n‹- a\n- b›\ny'],
    ['list', '‹- a\n- b›', '‹a\nb›'],
    ['list', '‹›', '- ‹›'],
    ['list', 'a\n‹›', 'a\n- ‹›'],
    ['ticks', '‹- a\n\n- b›', '‹- [ ] a\n\n- [ ] b›'],
    ['heading', 'Ti‹›tle\nx', '## Title‹›\nx'],
    ['heading', '## T‹›', 'T‹›'],
    ['link', 'see ‹this›', 'see [this](‹https://›)'],
    ['link', '‹https://a.b›', '[‹link›](https://a.b)'],
  ])('%s turns %j into %j', (format, before, after) => expect(press(before, format)).toBe(after))
})

it('titles leave the marks out', () => {
  expect(withoutMarks('## **Buy** [milk](https://a.b)\n- [ ] `eggs`')).toBe('Buy milk\neggs')
  expect(withoutMarks('2 * 3 * 4 and snake_case')).toBe('2 * 3 * 4 and snake_case')
})
