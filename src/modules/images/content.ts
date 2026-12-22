import { CommandError } from '../../worker/commands/errors.js'
import { fetchPublic } from '../../worker/fetch.js'

export const MAX_SENT = 2 * 1024 * 1024
export const MAX_FETCHED = 5 * 1024 * 1024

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

/** Copies an image from the web. */
export async function fetchImage(address: string): Promise<Uint8Array> {
  const { bytes } = await fetchPublic(address, {
    what: 'image',
    accept: 'image/*',
    maxBytes: MAX_FETCHED,
    onRefused: 'It may need a sign-in, so send the image as data instead.',
  })
  return bytes!
}
