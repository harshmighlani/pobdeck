/** What another app shares, by the names the manifest gives its parts. */
export interface Shared {
  title: string
  text: string
}
const MAX_SHARED = 10_000
const MAX_SHARED_TITLE = 200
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
  const url = read('url')
  const text = read('text')
  const whole = text.includes(url) ? text : [text, url].filter(Boolean).join('\n\n')
  const shared = new URLSearchParams({
    title: read('title').slice(0, MAX_SHARED_TITLE),
    text: whole.slice(0, MAX_SHARED),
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
