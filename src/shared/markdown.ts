/** What agents are told about any text that is shown with formatting. */
export const MARKDOWN =
  'In Markdown: headings, bold, italic, ==highlight==, lists, tick lists, links, quotes, code and tables work. HTML does not. Show one of the deck’s pictures with ![description](/files/images/its-id), using an id from images_list. A quote that starts with [!note], [!tip], [!important], [!warning] or [!caution] and a title is a coloured callout, and one that starts with [!fold]- and a title is a section that opens and closes.'

/** The words without most of their Markdown, for a title or a label. */
export const withoutMarks = (text: string) =>
  text
    .replace(
      /^ {0,3}(?:#{1,6}|>|[-*+](?: \[[ xX]\])?|\d{1,9}[.)])[ \t]+(?:\[![\w-]+\][+-]?[ \t]*)?/gm,
      '',
    )
    .replace(/!?\[([^\]\n]*)\]\([^)\s]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`)(?=\S)([^\n]*?\S)\1/g, '$2')

export const FORMATS = ['bold', 'italic', 'heading', 'list', 'ticks', 'link'] as const
export type Format = (typeof FORMATS)[number]

/** One replacement in the text, and what to select after it. */
export interface Edit {
  from: number
  to: number
  insert: string
  select: [number, number]
}

const AROUND = { bold: '**', italic: '_' }
const BEFORE = { heading: '## ', list: '- ', ticks: '- [ ] ' }
const ANY_LIST = /^[-*+] (?:\[[ xX]\] )?/
const ANY_HEADING = /^#{1,6} /

/** What a formatting button does to the selected text. Using the same one again takes it off. */
export function applyFormat(text: string, start: number, end: number, format: Format): Edit {
  if (format === 'bold' || format === 'italic') {
    // Marks do not work beside a space, so leave spaces at the ends of the selection out.
    while (start < end && /\s/.test(text[start]!)) start++
    while (end > start && /\s/.test(text[end - 1]!)) end--
    const mark = AROUND[format]
    const chosen = text.slice(start, end)
    const { length } = mark
    if (start >= length && text.slice(start - length, start) === mark && text.startsWith(mark, end))
      return {
        from: start - length,
        to: end + length,
        insert: chosen,
        select: [start - length, end - length],
      }
    return {
      from: start,
      to: end,
      insert: mark + chosen + mark,
      select: [start + length, end + length],
    }
  }
  if (format === 'link') {
    const chosen = text.slice(start, end)
    const isAddress = /^https?:\/\/\S+$/.test(chosen)
    const words = isAddress ? 'link' : chosen || 'link'
    const address = isAddress ? chosen : 'https://'
    const at = start + words.length + 3
    return {
      from: start,
      to: end,
      insert: `[${words}](${address})`,
      // Whichever part is still to be written.
      select: isAddress ? [start + 1, start + 1 + words.length] : [at, at + address.length],
    }
  }

  const from = text.lastIndexOf('\n', start - 1) + 1
  const next = text.indexOf('\n', Math.max(end - 1, start))
  const to = next === -1 ? text.length : next
  const mark = BEFORE[format]
  const lines = text.slice(from, to).split('\n')
  const used = lines.filter((line) => line.trim() !== '')
  const other = format === 'heading' ? ANY_HEADING : ANY_LIST
  const isOn = (line: string) => line.match(other)?.[0] === mark
  const remove = used.length > 0 && used.every(isOn)
  const insert = lines
    .map((line) => {
      if (line.trim() === '' && lines.length > 1) return line
      const bare = line.replace(other, '')
      return remove ? bare : mark + bare
    })
    .join('\n')
  // One line keeps the cursor after it, ready for typing.
  return {
    from,
    to,
    insert,
    select: [lines.length > 1 ? from : from + insert.length, from + insert.length],
  }
}
