import { CommandError } from './commands/errors.js'

const MAX_REDIRECTS = 3
const TIMEOUT_MS = 10_000

const refuse = (message: string) => new CommandError('invalid_input', message)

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

/**
 * Downloads something from the web. Every redirect is checked like the first address. Errors never
 * contain the address, which can be a secret. `bytes` is null if the site says nothing has changed.
 */
export async function fetchPublic(
  address: string,
  {
    what,
    accept,
    maxBytes,
    onRefused,
    headers = {},
  }: {
    /** Such as “image”, for error messages. */
    what: string
    accept: string
    maxBytes: number
    /** Advice if the site refuses. */
    onRefused: string
    headers?: Record<string, string>
  },
): Promise<{ bytes: Uint8Array | null; headers: Headers }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = checkAddress(address)
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(url, {
        redirect: 'manual',
        signal,
        headers: { Accept: accept, 'User-Agent': 'POBdeck', ...headers },
      })
      if (response.status === 304) return { bytes: null, headers: response.headers }
      const next = response.headers.get('Location')
      if (response.status >= 300 && response.status < 400 && next) {
        await response.body?.cancel()
        url = checkAddress(new URL(next, url))
        continue
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        throw refuse(`The site answered with status ${response.status}. ${onRefused}`)
      }
      return { bytes: await readUpTo(response.body, maxBytes, what), headers: response.headers }
    }
  } catch (error) {
    if (error instanceof CommandError) throw error
    throw refuse(`The ${what} could not be downloaded from that address.`)
  }
  throw refuse('That address redirects too many times.')
}

async function readUpTo(body: ReadableStream<Uint8Array>, limit: number, what: string) {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of body) {
    size += chunk.byteLength
    // Leaving the loop cancels the download.
    if (size > limit) {
      throw refuse(`This ${what} is too large. It can be up to ${limit / 1024 / 1024} MB.`)
    }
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
