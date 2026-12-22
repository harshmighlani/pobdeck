export type SettingState = 'ok' | 'missing' | 'malformed'

/** How the request for the setup guide was signed in. */
export type SignInState =
  | 'ok'
  /** Access did not handle the request. */
  | 'missing'
  /** Access handled it, but a setting is missing, so it could not be checked. */
  | 'unchecked'
  | 'wrong_audience'
  | 'wrong_team'
  | 'expired'
  | 'invalid'
  /** The team's signing keys could not be loaded. */
  | 'unavailable'

export interface SetupStatus {
  teamDomain: SettingState
  audience: SettingState
  signIn: SignInState
}

/** How an agent's first request to the deck was answered. */
export const AGENT_ANSWERS = [
  /** Asked to sign in through Managed OAuth. */
  'ready',
  'no_oauth',
  'no_access',
  'blocked',
  'unknown',
] as const
export type AgentAnswer = (typeof AGENT_ANSWERS)[number]
