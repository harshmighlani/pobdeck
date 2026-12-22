import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { DeckEnv } from './env.js'

export interface Identity {
  /** Stable id from Access. */
  subject: string
  /** Email for a person, or the token name for a service token. */
  name: string
}

export type AuthResult =
  | { status: 'ok'; identity: Identity }
  | { status: 'unconfigured' }
  | { status: 'denied' }
  | { status: 'unavailable' }

export type Authenticate = (request: Request, env: DeckEnv) => Promise<AuthResult>

export interface AccessConfig {
  issuer: string
  audience: string
}

/** Returns null unless both values are present and well formed, so a typo fails closed. */
export function readAccessConfig(env: DeckEnv): AccessConfig | null {
  const domain = env.ACCESS_TEAM_DOMAIN?.trim()
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
  const audience = env.ACCESS_AUD?.trim().toLowerCase()
  if (!domain || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)) return null
  if (!audience || !/^[0-9a-f]{64}$/.test(audience)) return null
  return { issuer: `https://${domain}`, audience }
}

const remoteKeys = new Map<string, JWTVerifyGetKey>()

function getRemoteKeys(issuer: string): JWTVerifyGetKey {
  let keys = remoteKeys.get(issuer)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    remoteKeys.set(issuer, keys)
  }
  return keys
}

/** `getKeys` exists so tests can sign tokens. Production always uses the team's published keys. */
export function createAccessAuthenticator(
  getKeys: (issuer: string) => JWTVerifyGetKey = getRemoteKeys,
): Authenticate {
  return async (request, env) => {
    const config = readAccessConfig(env)
    if (!config) return { status: 'unconfigured' }

    const token = request.headers.get('Cf-Access-Jwt-Assertion')
    if (!token) return { status: 'denied' }

    try {
      const { payload } = await jwtVerify(token, getKeys(config.issuer), {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat'],
      })
      const email = typeof payload.email === 'string' ? payload.email : ''
      const tokenName = typeof payload.common_name === 'string' ? payload.common_name : ''
      const name = email || tokenName
      if (!name) return { status: 'denied' }
      return { status: 'ok', identity: { subject: payload.sub || name, name } }
    } catch (error) {
      if (isKeyFetchFailure(error)) {
        console.error('Could not load Access signing keys', error)
        return { status: 'unavailable' }
      }
      return { status: 'denied' }
    }
  }
}

function isKeyFetchFailure(error: unknown): boolean {
  if (error instanceof errors.JWKSTimeout) return true
  // jose reports a bad key response as a plain JOSEError, and a network failure as a TypeError.
  return !(error instanceof errors.JOSEError) || error.code === 'ERR_JOSE_GENERIC'
}
