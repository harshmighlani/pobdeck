import { afterEach, expect, it, vi } from 'vitest'
import { imageType } from '../src/modules/images/content.js'
import { checkAddress } from '../src/worker/fetch.js'
import { command, configuredEnv, ok, refused, send, signToken, testEnv } from './helpers.js'

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)
const data = btoa(String.fromCharCode(...PNG))
const files = testEnv.FILES!

interface Image {
  id: string
  version: number
  type: string
  bytes: number
  address: string
}
const add = async (input: object = { data }) =>
  (await ok<{ image: Image }>('image_edit', { action: 'add', name: 'Sky', ...input })).image
const stored = async () => (await files.list()).objects.map(({ key }) => key)
const get = async (path: string, headers: Record<string, string> = {}) =>
  send(path, { headers: { 'Cf-Access-Jwt-Assertion': await signToken(), ...headers } })

afterEach(async () => {
  vi.restoreAllMocks()
  const keys = await stored()
  if (keys.length > 0) await files.delete(keys)
})

it('keeps an image and serves it only when signed in', async () => {
  const image = await add({ data: `data:image/jpeg;base64,${data}`, alt: 'Blue sky' })
  expect(image).toMatchObject({ type: 'image/png', bytes: PNG.byteLength })

  const response = await get(image.address)
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
  expect(response.headers.get('Content-Type')).toBe('image/png')
  expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
  expect(response.headers.get('Content-Security-Policy')).toContain('sandbox')
  const again = await get(image.address, { 'If-None-Match': response.headers.get('ETag')! })
  expect(again.status).toBe(304)

  expect((await send(image.address)).status).toBe(401)
  const { ACCESS_AUD: _, ...unconfigured } = configuredEnv
  expect((await send(image.address, {}, { env: unconfigured })).status).toBe(503)
  expect((await get('/files/images/nope')).status).toBe(404)
  expect((await get('/files/images/..%2Fx')).status).toBe(404)
})

it('changes the words but not the picture', async () => {
  const image = await add()
  const target = { action: 'update', id: image.id, version: 1 }
  await refused('image_edit', { ...target, data }, 400, /cannot be replaced/)
  await ok('image_edit', { ...target, alt: 'Clouds' })
  expect(await ok('images_list', {})).toMatchObject({
    total: 1,
    images: [{ name: 'Sky', alt: 'Clouds', version: 2 }],
  })
})

it('keeps the file until the image is deleted for good', async () => {
  const image = await add()
  await ok('image_edit', { action: 'delete', id: image.id, version: 1 })
  expect(await stored()).toEqual([`images/${image.id}`])
  await ok('trash_restore', { type: 'image', id: image.id })
  await ok('image_edit', { action: 'delete', id: image.id, version: 3 })
  await ok('trash_erase', { items: [{ type: 'image', id: image.id }] })
  expect(await stored()).toEqual([])
})

it('refuses what is not an image, and stores nothing', async () => {
  const input = { action: 'add', name: 'x' }
  const svg = btoa('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  await refused('image_edit', { ...input, data: svg }, 400, /not a JPEG/)
  await refused('image_edit', { ...input, data: '%%%' }, 400, /base64/)
  await refused('image_edit', input, 400, /either a url or/)
  await refused('image_edit', { action: 'add', data }, 400, /name/)
  const large = 'A'.repeat(4 * 650_000)
  await refused('image_edit', { ...input, data: large }, 400, /not a JPEG/)
  expect((await command('image_edit', { ...input, data: large + large })).status).toBe(413)
  await ok('image_edit', { ...input, data, dryRun: true })
  expect(await stored()).toEqual([])
})

it('says so if the deck has no file storage', async () => {
  const { FILES: _, ...env } = configuredEnv
  const headers = {
    'Content-Type': 'application/json',
    'Cf-Access-Jwt-Assertion': await signToken(),
  }
  const body = JSON.stringify({ action: 'add', name: 'x', data })
  const response = await send(
    '/api/commands/image_edit',
    { method: 'POST', headers, body },
    { env },
  )
  expect(await response.text()).toMatch(/no file storage/)
})

it('copies an image from the web, checking each redirect', async () => {
  const web = vi.spyOn(globalThis, 'fetch')
  const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } })
  web.mockResolvedValueOnce(redirect('/b.png')).mockResolvedValueOnce(new Response(PNG))
  await add({ url: 'https://pictures.example.com/a.png' })
  expect(web.mock.calls.map(([url]) => String(url))).toEqual([
    'https://pictures.example.com/a.png',
    'https://pictures.example.com/b.png',
  ])

  const input = { action: 'add', name: 'x', url: 'https://pictures.example.com/a.png' }
  web.mockResolvedValueOnce(redirect('https://127.0.0.1/secret'))
  await refused('image_edit', input, 400, /public web address/)
  web.mockResolvedValueOnce(new Response('no', { status: 403 }))
  await refused('image_edit', input, 400, /status 403/)
  web.mockResolvedValueOnce(new Response(new Uint8Array(6 * 1024 * 1024)))
  await refused('image_edit', input, 400, /up to 5 MB/)
  web.mockRejectedValueOnce(new TypeError('secret detail'))
  await refused('image_edit', input, 400, /could not be downloaded/)
  web.mockImplementation(async () => redirect('/again'))
  await refused('image_edit', input, 400, /too many times/)
})

it.each([
  'http://example.com/a.png',
  'https://example.com:8443/a.png',
  'https://user:pass@example.com/a.png',
  'https://localhost/a.png',
  'https://printer.local/a.png',
  'https://10.0.0.1/a.png',
  'https://0x7f.1/a.png',
  'https://[::1]/a.png',
  'https://intranet/a.png',
])('does not fetch from %s', (address) => {
  expect(() => checkAddress(address)).toThrow(/public web address/)
})

it('knows each kind of image by its content', () => {
  const type = (text: string) => imageType(Uint8Array.from(text, (c) => c.charCodeAt(0)))
  expect(type('\xff\xd8\xff\xe0')).toBe('image/jpeg')
  expect(type('GIF89a')).toBe('image/gif')
  expect(type('RIFF\0\0\0\0WEBPVP8 ')).toBe('image/webp')
  expect(type('\0\0\0\x1cftypavif')).toBe('image/avif')
  expect(() => type('')).toThrow()
})
