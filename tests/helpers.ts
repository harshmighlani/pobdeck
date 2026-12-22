import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { expect } from 'vitest'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createAccessAuthenticator, type Authenticate } from '../src/worker/access.js'
import { createApp } from '../src/worker/app.js'
import type { DeckEnv } from '../src/worker/env.js'

export const testEnv = env as unknown as DeckEnv & {
  TEST_MIGRATIONS: Parameters<typeof import('cloudflare:test').applyD1Migrations>[1]
}

export const ORIGIN = 'https://deck.example.com'
export const ISSUER = 'https://test-team.cloudflareaccess.com'
export const AUDIENCE = 'a'.repeat(64)

const trusted = await generateKeyPair('RS256')
const untrusted = await generateKeyPair('RS256')
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(trusted.publicKey)), kid: 'test', alg: 'RS256' }],
})

interface TokenOptions {
  issuer?: string
  audience?: string
  expires?: string
  signedBy?: 'trusted' | 'untrusted'
  claims?: Record<string, unknown>
}

export function signToken(options: TokenOptions = {}): Promise<string> {
  return new SignJWT(options.claims ?? { email: 'owner@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setSubject('owner-id')
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt('-1h')
    .setExpirationTime(options.expires ?? '1h')
    .sign((options.signedBy === 'untrusted' ? untrusted : trusted).privateKey)
}

const assets = {
  fetch: async (input: RequestInfo | URL) =>
    new Response(`asset:${new URL(new Request(input).url).pathname}`),
} as unknown as Fetcher

export const configuredEnv: DeckEnv = {
  DB: testEnv.DB,
  FILES: testEnv.FILES!,
  ASSETS: assets,
  ACCESS_TEAM_DOMAIN: 'test-team.cloudflareaccess.com',
  ACCESS_AUD: AUDIENCE,
}

export async function send(
  path: string,
  init: RequestInit = {},
  options: { env?: DeckEnv; authenticate?: Authenticate } = {},
): Promise<Response> {
  const app = createApp({
    authenticate: options.authenticate ?? createAccessAuthenticator(() => keys),
    contentSecurityPolicy: "default-src 'self'",
  })
  const ctx = createExecutionContext()
  const request = new Request(new URL(path, ORIGIN), init)
  // Real HTTP requests always have a Host header. Constructed ones do not.
  request.headers.set('Host', new URL(ORIGIN).host)
  const response = await app.fetch(request, options.env ?? configuredEnv, ctx)
  await waitOnExecutionContext(ctx)
  return response
}

export async function command(
  name: string,
  input: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return send(`/api/commands/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Cf-Access-Jwt-Assertion': await signToken(),
      ...headers,
    },
    body: typeof input === 'string' ? input : JSON.stringify(input),
  })
}

/** Runs a command that should succeed and returns its result. */
export async function ok<Result>(name: string, input: object): Promise<Result> {
  const response = await command(name, input)
  if (!response.ok) throw new Error(`${name} failed: ${await response.text()}`)
  return response.json<Result>()
}

/** Counts everything saved except the starter dashboard and task columns, so a test can show that a refused request saved nothing. */
export async function countSaved(): Promise<number> {
  const total = await testEnv.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM notes) + (SELECT COUNT(*) FROM note_tags) + (SELECT COUNT(*) FROM note_orders) + (SELECT COUNT(*) FROM widgets) + (SELECT COUNT(*) FROM dashboards WHERE id <> 'home') + (SELECT COUNT(*) FROM themes) + (SELECT COUNT(*) FROM activity)
       + (SELECT COUNT(*) FROM tasks) + (SELECT COUNT(*) FROM task_categories)
       + (SELECT COUNT(*) FROM habits) + (SELECT COUNT(*) FROM habit_check_ins) + (SELECT COUNT(*) FROM tracked_items) + (SELECT COUNT(*) FROM images)
       + (SELECT COUNT(*) FROM calendar_events) + (SELECT COUNT(*) FROM calendar_feeds) + (SELECT COUNT(*) FROM calendar_sources)
       + (SELECT COUNT(*) FROM changes) AS total`,
  ).first<number>('total')
  return total!
}

/** Runs a command that should be refused, and checks that it saved nothing. */
export async function refused(name: string, input: object, status: number, message: RegExp) {
  const saved = await countSaved()
  const response = await command(name, input)
  const body = await response.text()
  expect(response.status, body).toBe(status)
  expect(body).toMatch(message)
  expect(await countSaved()).toBe(saved)
}
