import { MAX_TITLE } from './limits.js'

/** Shortens text without cutting a character such as an emoji in half. */
export function cut(text: string, length: number): string {
  if (text.length <= length) return text
  const end = /[\uD800-\uDBFF]/.test(text[length - 1]!) ? length - 1 : length
  return text.slice(0, end)
}

/** Splits a Markdown file into a title and text. A file without a heading is named after itself. */
export function readFile(name: string, content: string) {
  const text = content
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .trim()
  const heading = /^# +(.+?)(?: +#+)?(?:\n+|$)/.exec(text)
  if (!heading) return { title: cut(name.replace(/\.[^.]*$/, ''), MAX_TITLE), text }
  // A longer one stays in the text too, so that none of it is lost.
  const isLong = heading[1]!.length > MAX_TITLE
  return {
    title: cut(heading[1]!, MAX_TITLE),
    text: isLong ? text : text.slice(heading[0].length).trim(),
  }
}

/** The opposite of `readFile`. */
export const writeFile = ({ title, text }: { title: string; text: string }) =>
  `${[title && `# ${title}`, text].filter(Boolean).join('\n\n')}\n`

export const fileName = (title: string) =>
  `${cut(title.replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ').replace(/^[. ]+|[. ]+$/g, ''), 80).trim() || 'Note'}.md`
