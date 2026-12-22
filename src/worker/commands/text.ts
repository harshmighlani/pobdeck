const MAX_TITLE = 80

/** Fits text on one line, for labels in lists. */
export function shorten(text: string): string {
  const characters = [...text.replace(/\s+/g, ' ').trim()]
  return characters.length > MAX_TITLE
    ? `${characters.slice(0, MAX_TITLE - 1).join('')}…`
    : characters.join('')
}

const CONTEXT = 30

/** Every piece of text in a record, except the names of its parts. */
function* texts(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (value && typeof value === 'object')
    for (const part of Object.values(value)) yield* texts(part)
}

/** The text around the first match, for telling results apart. */
export function excerpt(data: object, words: string[]): string {
  for (const text of texts(data)) {
    const at = text.toLowerCase().indexOf(words[0]!)
    if (at < 0) continue
    const start = Math.max(0, at - CONTEXT)
    return `${start > 0 ? '…' : ''}${shorten(text.slice(start))}`
  }
  return ''
}
