import { exports } from 'cloudflare:workers'
import { errors } from 'jose'
import { describe, expect, it } from 'vitest'
import { createAccessAuthenticator, readAccessConfig } from '../src/worker/access.js'
import type { DeckEnv } from '../src/worker/env.js'
import { AUDIENCE, configuredEnv, countSaved, send, signToken } from './helpers.js'

const NOTE = { method: 'POST', body: JSON.stringify({ text: 'Should never be saved' }) }
const MCP_CALL = {
  method: 'POST',
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'notes_add', arguments: { text: 'Should never be saved' } },
  }),
}
const DATA_REQUESTS = [
  ['/api/commands/notes_add', NOTE],
  ['/api/commands/deck_overview', { method: 'POST', body: '{}' }],
  ['/mcp', MCP_CALL],
  ['/mcp/read', MCP_CALL],
  ['/frames/starter-notes', {}],
] as const

const withToken = (init: RequestInit, token?: string): RequestInit => ({
  ...init,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}),
  },
})

describe('requests without a valid Access token', () => {
  const badTokens: [string, () => Promise<string | undefined>][] = [
    ['missing', async () => undefined],
    ['malformed', async () => 'not-a-token'],
    ['expired', () => signToken({ expires: '-30m' })],
    ['wrongly signed', () => signToken({ signedBy: 'untrusted' })],
    ['wrong issuer', () => signToken({ issuer: 'https://other.cloudflareaccess.com' })],
    ['wrong audience', () => signToken({ audience: 'b'.repeat(64) })],
    ['without an identity', () => signToken({ claims: {} })],
  ]

  it.each(badTokens)('are refused when the token is %s', async (_name, makeToken) => {
    const token = await makeToken()
    for (const [path, init] of DATA_REQUESTS) {
      expect((await send(path, withToken(init, token))).status).toBe(401)
    }
    expect((await send('/', withToken({}, token))).status).toBe(401)
    expect(await countSaved()).toBe(0)
  })

  it('are refused when the token is unsigned', async () => {
    const [, payload] = (await signToken()).split('.')
    const token = `${btoa('{"alg":"none"}').replaceAll('=', '')}.${payload}.`
    expect((await send('/mcp', withToken(MCP_CALL, token))).status).toBe(401)
  })

  it('are refused when the token is only in the cookie', async () => {
    const response = await send('/', {
      headers: { Cookie: `CF_Authorization=${await signToken()}` },
    })
    expect(response.status).toBe(401)
  })

  it('get a retry message when the signing keys cannot be loaded', async () => {
    for (const failure of [new TypeError('network'), new errors.JWKSTimeout()]) {
      const authenticate = createAccessAuthenticator(() => async () => {
        throw failure
      })
      const response = await send('/mcp', withToken(MCP_CALL, await signToken()), { authenticate })
      expect(response.status).toBe(503)
    }
    expect(await countSaved()).toBe(0)
  })
})

describe('a deck without valid Access settings', () => {
  const badSettings: [string, Partial<DeckEnv>][] = [
    ['both missing', { ACCESS_TEAM_DOMAIN: undefined, ACCESS_AUD: undefined }],
    ['no audience', { ACCESS_AUD: undefined }],
    ['no team domain', { ACCESS_TEAM_DOMAIN: '' }],
    ['a malformed audience', { ACCESS_AUD: 'abc' }],
    ['another site as the team domain', { ACCESS_TEAM_DOMAIN: 'evil.example.com' }],
    ['a lookalike domain', { ACCESS_TEAM_DOMAIN: 'evil.com/x.cloudflareaccess.com' }],
  ]

  it.each(badSettings)('serves only the setup guide with %s', async (_name, settings) => {
    const options = { env: { ...configuredEnv, ...settings } }
    const token = await signToken()
    for (const [path, init] of DATA_REQUESTS) {
      const response = await send(path, withToken(init, token), options)
      expect(response.status).toBe(503)
      expect(await response.json()).toMatchObject({ error: { code: 'setup_required' } })
    }
    for (const path of ['/', '/index.html', '/anything']) {
      expect(await (await send(path, withToken({}, token), options)).text()).toBe('asset:/setup')
    }
    expect(await countSaved()).toBe(0)
  })

  it('is how the production entry behaves by default', async () => {
    const worker = (exports as unknown as { default: Fetcher }).default
    const response = await worker.fetch('http://localhost/api/commands/deck_overview', {
      method: 'POST',
      body: '{}',
    })
    expect(response.status).toBe(503)
  })
})

describe('the setup guide', () => {
  const PAGE = { Accept: 'text/html,*/*' }
  const status = async (token?: string, options = {}) =>
    (await send('/setup/status', withToken({}, token), options)).json()

  it('says what is wrong with the settings, but not what they are', async () => {
    const env = { ...configuredEnv, ACCESS_TEAM_DOMAIN: 'typo.example.com', ACCESS_AUD: undefined }
    expect(await status(undefined, { env })).toEqual({
      teamDomain: 'malformed',
      audience: 'missing',
      signIn: 'missing',
    })
    expect(await status(await signToken(), { env })).toMatchObject({ signIn: 'unchecked' })
  })

  it.each([
    ['missing', async () => undefined],
    ['invalid', async () => 'not-a-token'],
    ['expired', () => signToken({ expires: '-30m' })],
    ['invalid', () => signToken({ signedBy: 'untrusted' })],
    ['wrong_team', () => signToken({ issuer: 'https://other.cloudflareaccess.com' })],
    ['wrong_audience', () => signToken({ audience: 'b'.repeat(64) })],
    ['invalid', () => signToken({ claims: {} })],
    ['ok', () => signToken()],
  ] as [string, () => Promise<string | undefined>][])(
    'explains a sign-in that is %s',
    async (signIn, makeToken) => {
      const token = await makeToken()
      const found = await status(token)
      expect(found).toEqual({ teamDomain: 'ok', audience: 'ok', signIn })
      const headers = { ...PAGE, ...(token && { 'Cf-Access-Jwt-Assertion': token }) }
      const page = await send('/', { headers })
      expect(page.status).toBe(signIn === 'ok' ? 200 : 401)
      expect(await page.text()).toBe(signIn === 'ok' ? 'asset:/' : 'asset:/setup')
    },
  )

  it('never opens data, even to something that asks for a page', async () => {
    for (const path of ['/api/commands/deck_overview', '/mcp', '/frames/x', '/files/images/x']) {
      const response = await send(path, { headers: PAGE })
      expect(response.status).toBe(401)
      expect(await response.json()).toMatchObject({ error: { code: 'unauthorized' } })
    }
  })
})

it('accepts the team domain with or without https', () => {
  for (const domain of ['Team.cloudflareaccess.com', 'https://team.cloudflareaccess.com/']) {
    expect(
      readAccessConfig({ ...configuredEnv, ACCESS_TEAM_DOMAIN: domain, ACCESS_AUD: AUDIENCE }),
    ).toEqual({ issuer: 'https://team.cloudflareaccess.com', audience: AUDIENCE })
  }
})

it('lets the browser keep built files, but not pages or data', async () => {
  const keeps = async (path: string, token?: string) =>
    (await send(path, withToken({}, token))).headers.get('Cache-Control') ?? ''
  expect(await keeps('/assets/index-abc.js')).toContain('immutable')
  expect(await keeps('/assets/index-abc.js', await signToken())).toContain('immutable')
  expect(await keeps('/', await signToken())).not.toContain('immutable')
  expect(await keeps('/setup/status')).toBe('no-store')
})

it('serves the app with security headers to a signed-in owner', async () => {
  const response = await send('/', withToken({}, await signToken()))
  expect(await response.text()).toBe('asset:/')
  expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'self'")
  expect(response.headers.get('X-Frame-Options')).toBe('DENY')
})
