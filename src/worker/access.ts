import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { SetupStatus, SignInState } from '../shared/setup.js'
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
  | { status: 'denied'; reason: SignInState }
  | { status: 'unavailable' }

export type Authenticate = (request: Request, env: DeckEnv) => Promise<AuthResult>

export interface AccessConfig {
  issuer: string
  audience: string
}

function readSettings(env: DeckEnv) {
  const domain = env.ACCESS_TEAM_DOMAIN?.trim()
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
  const audience = env.ACCESS_AUD?.trim().toLowerCase()
  return {
    domain: domain && /^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain) ? domain : null,
    audience: audience && /^[0-9a-f]{64}$/.test(audience) ? audience : null,
  }
}

/** Returns null unless both values are present and well formed, so a typo fails closed. */
export function readAccessConfig(env: DeckEnv): AccessConfig | null {
  const { domain, audience } = readSettings(env)
  return domain && audience ? { issuer: `https://${domain}`, audience } : null
}

/** What is wrong with the setup, for the setup guide. It never includes the settings themselves. */
export function describeSetup(request: Request, env: DeckEnv, auth: AuthResult): SetupStatus {
  const { domain, audience } = readSettings(env)
  const state = (value: string | undefined, valid: string | null) =>
    valid ? 'ok' : value?.trim() ? 'malformed' : 'missing'
  const signIn: SignInState =
    auth.status === 'denied'
      ? auth.reason
      : auth.status === 'unconfigured'
        ? request.headers.has(TOKEN_HEADER)
          ? 'unchecked'
          : 'missing'
        : auth.status
  return {
    teamDomain: state(env.ACCESS_TEAM_DOMAIN, domain),
    audience: state(env.ACCESS_AUD, audience),
    signIn,
  }
}

const TOKEN_HEADER = 'Cf-Access-Jwt-Assertion'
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

    const token = request.headers.get(TOKEN_HEADER)
    if (!token) return { status: 'denied', reason: 'missing' }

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
      if (!name) return { status: 'denied', reason: 'invalid' }
      return { status: 'ok', identity: { subject: payload.sub || name, name } }
    } catch (error) {
      if (isKeyFetchFailure(error)) {
        console.error('Could not load Access signing keys', error)
        return { status: 'unavailable' }
      }
      return { status: 'denied', reason: reasonFor(error) }
    }
  }
}

/** The signature is checked first, so a token with the wrong audience is a real one. */
function reasonFor(error: unknown): SignInState {
  if (error instanceof errors.JWTExpired) return 'expired'
  if (error instanceof errors.JWKSNoMatchingKey) return 'wrong_team'
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === 'aud') return 'wrong_audience'
    if (error.claim === 'iss') return 'wrong_team'
  }
  return 'invalid'
}

function isKeyFetchFailure(error: unknown): boolean {
  if (error instanceof errors.JWKSTimeout) return true
  // jose reports a bad key response as a plain JOSEError, and a network failure as a TypeError.
  return !(error instanceof errors.JOSEError) || error.code === 'ERR_JOSE_GENERIC'
}
