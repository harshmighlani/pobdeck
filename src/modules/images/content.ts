import { CommandError } from '../../worker/commands/errors.js'

export const MAX_SENT = 2 * 1024 * 1024
export const MAX_FETCHED = 5 * 1024 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 10_000

const refuse = (message: string) => new CommandError('invalid_input', message)
const megabytes = (bytes: number) => `${bytes / 1024 / 1024} MB`

/**
 * What kind of image this is, from its first bytes, whatever anyone says it is. SVG is left out
 * because it can hold scripts.
 */
export function imageType(bytes: Uint8Array): string {
  const text = String.fromCharCode(...bytes.subarray(0, 12))
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (text.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (/^GIF8[79]a/.test(text)) return 'image/gif'
  if (/^RIFF[^]{4}WEBP/.test(text)) return 'image/webp'
  if (/^[^]{4}ftypavi[fs]/.test(text)) return 'image/avif'
  throw refuse('This is not a JPEG, PNG, WebP, GIF or AVIF image.')
}

/** Reads base64, with or without the start of a data: address. */
export function decodeImage(data: string): Uint8Array {
  let bytes: Uint8Array
  try {
    const text = atob(data.replace(/^data:[^,]{0,100},/, ''))
    bytes = Uint8Array.from(text, (character) => character.charCodeAt(0))
  } catch {
    throw refuse('The image data is not valid base64.')
  }
  if (bytes.byteLength > MAX_SENT) {
    throw refuse(`Images sent as data can be up to ${megabytes(MAX_SENT)}.`)
  }
  return bytes
}

/** Public web addresses only: no other ports, sign-in details, bare IP addresses or local names. */
export function checkAddress(address: string | URL): URL {
  const url = new URL(address)
  const { hostname } = url
  const local = /(^|\.)(localhost|local|internal|lan|home|arpa|test|onion)\.?$/.test(hostname)
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    local ||
    !hostname.includes('.') ||
    hostname.startsWith('[') ||
    /^[\d.]+$/.test(hostname)
  ) {
    throw refuse('Use a public web address that starts with https://.')
  }
  return url
}

/** Copies an image from the web. Every redirect is checked like the first address. */
export async function fetchImage(address: string): Promise<Uint8Array> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = checkAddress(address)
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(url, {
        redirect: 'manual',
        signal,
        headers: { Accept: 'image/*', 'User-Agent': 'POBdeck' },
      })
      const next = response.headers.get('Location')
      if (response.status >= 300 && response.status < 400 && next) {
        await response.body?.cancel()
        url = checkAddress(new URL(next, url))
        continue
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        throw refuse(
          `The site answered with status ${response.status}. It may need a sign-in, so send the image as data instead.`,
        )
      }
      return await readUpTo(response.body, MAX_FETCHED)
    }
  } catch (error) {
    if (error instanceof CommandError) throw error
    throw refuse('The image could not be downloaded from that address.')
  }
  throw refuse('That address redirects too many times.')
}

async function readUpTo(body: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of body) {
    size += chunk.byteLength
    // Leaving the loop cancels the download.
    if (size > limit) throw refuse(`Images can be up to ${megabytes(limit)}.`)
    chunks.push(chunk)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}
