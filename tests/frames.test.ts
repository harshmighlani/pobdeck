import { describe, expect, it } from 'vitest'
import { embedAddress } from '../src/shared/embed.js'
import { ok, refused, send, signToken } from './helpers.js'

const add = async (type: string, settings: object) =>
  (await ok<{ widgets: { id: string }[] }>('widgets_add', { widgets: [{ type, settings }] }))
    .widgets[0]!.id
const open = async (path: string) =>
  send(`/frames/${path}`, { headers: { 'Cf-Access-Jwt-Assertion': await signToken() } })

describe('custom HTML', () => {
  it('is served in a sandboxed frame with no network and no deck origin', async () => {
    const response = await open(await add('html', { html: '<b title="x">Hi</b>' }))
    expect(response.status).toBe(200)
    const policy = response.headers.get('Content-Security-Policy')!.split('; ')
    expect(policy).toEqual(
      expect.arrayContaining([
        "default-src 'none'",
        "connect-src 'none'",
        "frame-src 'none'",
        "form-action 'none'",
        "frame-ancestors 'self'",
        'sandbox allow-scripts',
      ]),
    )
    expect(policy.join()).not.toMatch(/https?:|\*|allow-same-origin/)
    const page = await response.text()
    expect(page).toContain('sandbox="allow-scripts" srcdoc="')
    expect(page).toContain('<b title=&quot;x&quot;>Hi</b>')
  })

  it('cannot break out of the inner frame', async () => {
    const page = await (
      await open(await add('html', { html: '"></iframe><script>outer()</script>&quot;>' }))
    ).text()
    const [, inner] = page.split('srcdoc="')
    // Everything the agent wrote is inside the attribute, which ends at the only plain quote.
    expect(inner!.indexOf('outer()')).toBeLessThan(inner!.indexOf('"'))
    expect(inner!.slice(inner!.indexOf('"'))).toBe('"></iframe></html>')
    expect(inner).toContain('&amp;quot;>')
  })

  it('takes theme colours, and nothing else, from the address', async () => {
    const id = await add('html', { html: 'x' })
    const query = new URLSearchParams({
      text: '#abcdef',
      surface: 'red}</style><script>',
      dark: '1',
    })
    const page = await (await open(`${id}?${query}`)).text()
    expect(page).toContain('--deck-text:#abcdef')
    expect(page).toContain('color-scheme:dark')
    expect(page).not.toContain('red}')
  })

  it('is not served for other widgets, or once deleted', async () => {
    const text = await add('text', { text: 'x' })
    const html = await add('html', { html: 'x' })
    await ok('widget_delete', { id: html, version: 1 })
    for (const id of [text, html, 'nope']) expect((await open(id)).status).toBe(404)
  })
})

describe('embeds', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc_-1&t=5', 'https://www.youtube-nocookie.com/embed/abc_-1'],
    ['https://youtu.be/abc', 'https://www.youtube-nocookie.com/embed/abc'],
    ['https://vimeo.com/123/a1b2', 'https://player.vimeo.com/video/123?h=a1b2'],
    ['https://youtube.com.evil.example/watch?v=a', 'https://youtube.com.evil.example/watch?v=a'],
    ['https://example.com/map', 'https://example.com/map'],
  ])('shows %s as %s', (address, shown) => {
    expect(embedAddress(address)).toBe(shown)
  })

  it.each(['http://example.com', 'javascript:alert(1)', 'data:text/html,x'])(
    'refuses %s',
    async (url) => {
      await refused(
        'widgets_add',
        { widgets: [{ type: 'embed', settings: { url } }] },
        400,
        /https/,
      )
    },
  )
})
