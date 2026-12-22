import { MAX_TITLE } from './limits.js'

/** Splits a Markdown file into a title and text. A file without a heading is named after itself. */
export function readFile(name: string, content: string) {
  const text = content
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .trim()
  const heading = /^# +(.+?)(?: +#+)?(?:\n+|$)/.exec(text)
  return heading
    ? { title: heading[1]!.slice(0, MAX_TITLE), text: text.slice(heading[0].length).trim() }
    : { title: name.replace(/\.[^.]*$/, '').slice(0, MAX_TITLE), text }
}

/** The opposite of `readFile`. */
export const writeFile = ({ title, text }: { title: string; text: string }) =>
  `${[title && `# ${title}`, text].filter(Boolean).join('\n\n')}\n`

export const fileName = (title: string) =>
  `${
    title
      .replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 80)
      .trim() || 'Note'
  }.md`
