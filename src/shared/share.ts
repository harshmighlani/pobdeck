/** What another app shares, by the names the manifest gives its parts. */
export interface Shared {
  title: string
  text: string
}
const MAX_SHARED = 10_000
const MAX_SHARED_TITLE = 200
const CUT = '(The rest was too long to share.)'
export const SHARE_PATH = 'share?'

/**
 * The address that opens what was shared. It is after the #, which a browser keeps to itself, so
 * the words are never sent back to the deck or logged until the owner saves them.
 */
export function shareAddress(form: { get(name: string): unknown }): string {
  const read = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim() : ''
  }
  const url = read('url').slice(0, 2000)
  const text = read('text')
  // The address comes after the words, and is kept whole. If they had to be cut, they say so.
  const end = text.includes(url) ? '' : url
  const room = MAX_SHARED - end.length - CUT.length - 4
  const words = text.length > room ? `${text.slice(0, room).toWellFormed()}\n\n${CUT}` : text
  const shared = new URLSearchParams({
    title: read('title').slice(0, MAX_SHARED_TITLE),
    text: [words, end].filter(Boolean).join('\n\n'),
  })
  return `/#/notes/${SHARE_PATH}${shared}`
}

export function readShared(path: string): Shared {
  const shared = new URLSearchParams(path.slice(SHARE_PATH.length))
  return {
    title: (shared.get('title') ?? '').slice(0, MAX_SHARED_TITLE),
    text: (shared.get('text') ?? '').slice(0, MAX_SHARED),
  }
}
