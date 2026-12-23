export interface DeckEnv {
  DB: D1Database
  ASSETS: Fetcher
  /** Uploaded files. Everything else works without it. */
  FILES?: R2Bucket
  /** Sends the owner's messages to their agent. Everything else works without it. */
  EMAIL?: SendEmail
  /** `your-team.cloudflareaccess.com`. Set as a Worker secret. */
  ACCESS_TEAM_DOMAIN?: string
  /** The Access application's audience (AUD) tag. Set as a Worker secret. */
  ACCESS_AUD?: string
}
