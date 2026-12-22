export interface DeckEnv {
  DB: D1Database
  ASSETS: Fetcher
  /** `your-team.cloudflareaccess.com`. Set as a Worker secret. */
  ACCESS_TEAM_DOMAIN?: string
  /** The Access application's audience (AUD) tag. Set as a Worker secret. */
  ACCESS_AUD?: string
}
